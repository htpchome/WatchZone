import type { ReactiveController, ReactiveControllerHost } from "lit";

import { composedParentElement } from "../../../core/composed-tree";
import { detectClientProfile } from "../../../core/client-profile";
import {
  mediaElementVolumeControllable,
  playMediaElement,
  setMediaElementMuted,
} from "../../../core/media-playback";
import { getMediaSessionManager } from "../../../core/media-session-manager";
import type { PresentedSource } from "./session.controller";

interface AudioMediaState {
  readonly fallback?: HTMLVideoElement;
  readonly selected?: PresentedSource;
  readonly webRtc?: HTMLVideoElement;
}

interface AudioCallbacks {
  readonly shareCameraAudioFocus?: boolean;
  dismissToast(key: string): void;
  getAutoplayWarning(): string;
  getMediaState(): AudioMediaState;
  showWarning(message: string, key: string): void;
}

const sharedAudioFocus = new Map<string, CameraAudioController>();

const AUTOPLAY_WARNING_KEY = "camera-audio-autoplay";
type ForcedMuteReason =
  | "camera-inactive"
  | "document-frozen"
  | "document-hidden"
  | "page-hidden"
  | "presentation-detached"
  | "recorded-media";

/** Owns configured audio defaults, user intent, and temporary forced mute. */
export class CameraAudioController implements ReactiveController {
  private _activeVideo?: HTMLVideoElement;
  private _autoplayBlocked = false;
  private _desiredMuted = true;
  private _entityId?: string;
  private readonly _forcedMuteReasons = new Set<ForcedMuteReason>();
  private _muted = true;
  private _startUnmutedPcTablet = false;
  private _startUnmutedPhone = false;
  private _talkAudioActive = false;
  private _talkUnmuteOverride = false;
  private _presentationActive = false;
  private _unsubscribeForcedMute?: () => void;
  private _volume = 1;
  private _syncingMedia = false;
  private _connected = false;

  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _callbacks: AudioCallbacks,
  ) {
    _host.addController(this);
  }

  public get muted(): boolean {
    return this._muted;
  }

  public get volume(): number {
    return this._activeVideo?.volume ?? this._volume;
  }

  public get volumeControllable(): boolean {
    return mediaElementVolumeControllable(this._activeVideo);
  }

  public hostConnected(): void {
    this._connected = true;
    document.addEventListener("visibilitychange", this._handleVisibilityChange);
    document.addEventListener("freeze", this._handleFreeze);
    document.addEventListener("resume", this._handleResume);
    window.addEventListener("pagehide", this._handlePageHide);
    window.addEventListener("pageshow", this._handlePageShow);
    this._forcedMuteReasons.clear();
    this._setForcedMute(
      "document-hidden",
      document.visibilityState !== "visible",
      false,
    );
    this._unsubscribeForcedMute = getMediaSessionManager().subscribeForcedMute(
      (active) => {
        this._setForcedMute("recorded-media", active, !active);
      },
    );
    this._syncPreference();
  }

  public hostDisconnected(): void {
    this._connected = false;
    this._releaseAudioFocus();
    document.removeEventListener(
      "visibilitychange",
      this._handleVisibilityChange,
    );
    document.removeEventListener("freeze", this._handleFreeze);
    document.removeEventListener("resume", this._handleResume);
    window.removeEventListener("pagehide", this._handlePageHide);
    window.removeEventListener("pageshow", this._handlePageShow);
    this._unsubscribeForcedMute?.();
    this._unsubscribeForcedMute = undefined;
    this._talkAudioActive = false;
    this._talkUnmuteOverride = false;
    this.handleActiveVideoChanged(undefined);
  }

  public configure(
    entityId: string | undefined,
    startUnmutedPcTablet: boolean,
    startUnmutedPhone: boolean,
    reset: boolean,
    presentationActive = true,
  ): void {
    const sourceChanged = this._entityId !== entityId;
    const presentationActivated =
      !this._presentationActive && presentationActive;
    if (sourceChanged) {
      this._talkAudioActive = false;
      this._talkUnmuteOverride = false;
    }
    if (sourceChanged || !presentationActive) this._releaseAudioFocus();
    this._entityId = entityId;
    this._startUnmutedPcTablet = startUnmutedPcTablet;
    this._startUnmutedPhone = startUnmutedPhone;
    this._presentationActive = presentationActive;
    this._setForcedMute("camera-inactive", !presentationActive, false);
    if (sourceChanged || reset || presentationActivated) this._syncPreference();
  }

  public handleActiveVideoChanged(video: HTMLVideoElement | undefined): void {
    if (this._activeVideo === video) return;
    this._activeVideo?.removeEventListener(
      "volumechange",
      this._handleVolumeChange,
    );
    if (this._activeVideo && this._ownsActiveVideo(this._activeVideo))
      setMediaElementMuted(this._activeVideo, true);
    if (video) {
      this._forcedMuteReasons.delete("presentation-detached");
      this._autoplayBlocked = false;
    } else if (this._activeVideo) {
      this._forcedMuteReasons.add("presentation-detached");
    }
    this._activeVideo = video;
    video?.addEventListener("volumechange", this._handleVolumeChange);
    this._host.requestUpdate();
    this._syncEffectiveMute(Boolean(video));
  }

  public syncMediaState(): void {
    const state = this._callbacks.getMediaState();
    const selectedVideo =
      state.selected === "webrtc"
        ? state.webRtc
        : state.selected === "fallback"
          ? state.fallback
          : undefined;
    if (this._connected && !this._activeVideo && selectedVideo) {
      this.handleActiveVideoChanged(selectedVideo);
      return;
    }
    this._syncingMedia = true;
    try {
      const { fallback, selected, webRtc } = state;
      if (webRtc) {
        setMediaElementMuted(
          webRtc,
          selected && selected !== "webrtc" ? true : this._muted,
        );
        webRtc.volume = this._volume;
      }
      if (fallback) {
        setMediaElementMuted(
          fallback,
          selected === "webrtc" ? true : this._muted,
        );
        fallback.volume = this._volume;
      }
    } finally {
      this._syncingMedia = false;
    }
  }

  public toggleUserMute(): void {
    this.setUserMuted(!this._muted);
  }

  public setUserMuted(muted: boolean): void {
    this._callbacks.dismissToast(AUTOPLAY_WARNING_KEY);
    if (this._talkAudioActive) this._talkUnmuteOverride = false;
    this._desiredMuted = muted;
    this._autoplayBlocked = false;
    if (this._entityId) {
      getMediaSessionManager().setCameraMuted(
        this._entityId,
        this._desiredMuted,
      );
    }
    this._syncEffectiveMute(!this._desiredMuted, !this._desiredMuted);
  }

  public setUserVolume(volume: number): void {
    if (!Number.isFinite(volume) || !this.volumeControllable) return;
    const next = Math.max(0, Math.min(1, volume));
    if (next > 0) {
      this._volume = next;
      if (this._entityId)
        getMediaSessionManager().setCameraVolume(this._entityId, next);
    }
    this.setUserMuted(next === 0);
    this._host.requestUpdate();
  }

  private readonly _handleVolumeChange = (): void => {
    const video = this._activeVideo;
    if (!video || this._syncingMedia) return;
    if (video.volume === 0) {
      this._host.requestUpdate();
      return;
    }
    if (video.volume > 0 && video.volume !== this._volume) {
      this._volume = video.volume;
      if (this._entityId)
        getMediaSessionManager().setCameraVolume(this._entityId, video.volume);
      this._host.requestUpdate();
    }
  };

  public setTalkAudioActive(active: boolean): void {
    if (this._talkAudioActive === active) return;
    this._talkAudioActive = active;
    this._talkUnmuteOverride = active;
    if (active) {
      this._callbacks.dismissToast(AUTOPLAY_WARNING_KEY);
      this._autoplayBlocked = false;
    }
    this._syncEffectiveMute(active, active);
  }

  private _syncPreference(): void {
    this._volume = this._entityId
      ? getMediaSessionManager().getCameraVolume(this._entityId)
      : 1;
    this._autoplayBlocked = false;
    this._callbacks.dismissToast(AUTOPLAY_WARNING_KEY);
    if (!this._entityId) {
      this._desiredMuted = true;
    } else {
      const startsUnmuted = detectClientProfile().isPhone
        ? this._startUnmutedPhone
        : this._startUnmutedPcTablet;
      this._desiredMuted = getMediaSessionManager().getCameraMuted(
        this._entityId,
        !startsUnmuted,
      );
    }
    this._syncEffectiveMute(false);
  }

  private get _forcedMuted(): boolean {
    // Explicit talk owns live receive audio during recorded viewing. Document
    // and presentation safety reasons continue to mute that same retained peer.
    return (
      this._forcedMuteReasons.size >
      (this._talkAudioActive && this._forcedMuteReasons.has("recorded-media")
        ? 1
        : 0)
    );
  }

  private _releaseAudioFocus(): void {
    if (this._entityId && sharedAudioFocus.get(this._entityId) === this)
      sharedAudioFocus.delete(this._entityId);
  }

  private _ownsActiveVideo(video: HTMLVideoElement): boolean {
    if (!this._callbacks.shareCameraAudioFocus || !video.isConnected)
      return true;
    for (
      let element = composedParentElement(video);
      element;
      element = composedParentElement(element)
    ) {
      if (element === this._host) return true;
    }
    return false;
  }

  private _syncEffectiveMute(
    attemptPlayback: boolean,
    claimFocus = false,
  ): void {
    let muted =
      (this._talkUnmuteOverride ? false : this._desiredMuted) ||
      this._autoplayBlocked ||
      this._forcedMuted;
    const camera =
      this._callbacks.shareCameraAudioFocus &&
      this._connected &&
      this._presentationActive
        ? this._entityId
        : undefined;
    if (camera && !muted) {
      const owner = sharedAudioFocus.get(camera);
      if (claimFocus || (!owner && this._activeVideo)) {
        sharedAudioFocus.set(camera, this);
        if (owner && owner !== this) owner._syncEffectiveMute(false);
      } else if (owner && owner !== this) {
        muted = true;
      }
    }
    const changed = muted !== this._muted;
    this._muted = muted;
    this.syncMediaState();
    if (changed) this._host.requestUpdate();
    if (!muted && attemptPlayback && this._activeVideo) {
      const video = this._activeVideo;
      void playMediaElement(video).catch((error: unknown) => {
        if (
          (error instanceof DOMException && error.name === "AbortError") ||
          this._activeVideo !== video ||
          this._desiredMuted ||
          this._forcedMuted
        )
          return;
        this._autoplayBlocked = true;
        this._callbacks.showWarning(
          this._callbacks.getAutoplayWarning(),
          AUTOPLAY_WARNING_KEY,
        );
        this._syncEffectiveMute(false);
        // Audible autoplay rejection must not leave video paused. Preserve the
        // user's unmuted intent, apply the temporary forced mute above, then
        // retry the same retained element under the browser's muted-autoplay
        // policy.
        void playMediaElement(video).catch(() => undefined);
      });
    }
  }

  private readonly _handleVisibilityChange = (): void => {
    this._setForcedMute(
      "document-hidden",
      document.visibilityState !== "visible",
      document.visibilityState === "visible",
    );
  };

  private readonly _handleFreeze = (): void => {
    this._setForcedMute("document-frozen", true, false);
  };

  private readonly _handleResume = (): void => {
    this._setForcedMute("document-frozen", false, true);
  };

  private readonly _handlePageHide = (): void => {
    this._setForcedMute("page-hidden", true, false);
  };

  private readonly _handlePageShow = (): void => {
    this._setForcedMute("page-hidden", false, true);
  };

  private _setForcedMute(
    reason: ForcedMuteReason,
    active: boolean,
    attemptPlayback: boolean,
  ): void {
    if (active) this._forcedMuteReasons.add(reason);
    else this._forcedMuteReasons.delete(reason);
    this._syncEffectiveMute(attemptPlayback);
  }
}
