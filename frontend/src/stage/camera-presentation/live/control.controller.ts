import type { ReactiveController, ReactiveControllerHost } from "lit";

import {
  dispatchCameraNativeFullscreenChange,
  isMediaFullscreenActive,
  mediaFullscreenSupported,
  toggleMediaFullscreen,
} from "../../../core/fullscreen";
import {
  isPictureInPictureActive,
  pictureInPictureMethod,
  suppressNativePictureInPicture,
  togglePictureInPicture,
} from "../../../core/picture-in-picture";
import {
  airPlaySupported,
  promptRemotePlayback,
  remotePlaybackSupported,
  showAirPlayPicker,
} from "../../../core/remote-playback";
import { captureVideoFrame, downloadSnapshot } from "./frame-capture";

export interface CameraLiveMediaControlState {
  readonly airPlaySupported: boolean;
  readonly castSupported: boolean;
  readonly fullscreenActive: boolean;
  readonly fullscreenSupported: boolean;
  readonly pictureInPictureActive: boolean;
  readonly pictureInPictureSupported: boolean;
  readonly snapshotAvailable: boolean;
  readonly snapshotPending: boolean;
}

interface CameraLiveControlOptions {
  readonly getFullscreenTarget: () => HTMLElement | undefined;
  readonly getSnapshotKey: () => string | undefined;
  readonly onFullscreenExit: () => void;
  readonly onStateChange: () => void;
}

const VIDEO_CONTROL_STATE_EVENTS = [
  "enterpictureinpicture",
  "leavepictureinpicture",
  "webkitpresentationmodechanged",
  "webkitbeginfullscreen",
  "webkitendfullscreen",
  "loadeddata",
  "emptied",
] as const;

/** Owns browser media actions for one live presentation without rendering UI. */
export class CameraLiveControlController implements ReactiveController {
  private _activeVideo?: HTMLVideoElement;
  private _fullscreenActive = false;
  private _pictureInPictureActive = false;
  private _snapshotPending = false;

  public constructor(
    private readonly _host: ReactiveControllerHost & EventTarget,
    private readonly _options: CameraLiveControlOptions,
  ) {
    _host.addController(this);
  }

  public get state(): CameraLiveMediaControlState {
    return {
      airPlaySupported: airPlaySupported(this._activeVideo),
      castSupported: remotePlaybackSupported(this._activeVideo),
      fullscreenActive: this._fullscreenActive,
      fullscreenSupported: mediaFullscreenSupported(
        this._options.getFullscreenTarget(),
        this._activeVideo,
      ),
      pictureInPictureActive: this._pictureInPictureActive,
      pictureInPictureSupported: Boolean(
        pictureInPictureMethod(this._activeVideo),
      ),
      snapshotAvailable: Boolean(
        this._activeVideo &&
        this._activeVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        this._activeVideo.videoWidth > 0 &&
        this._activeVideo.videoHeight > 0,
      ),
      snapshotPending: this._snapshotPending,
    };
  }

  public hostConnected(): void {
    document.addEventListener(
      "fullscreenchange",
      this._handleDocumentFullscreenChange,
    );
    document.addEventListener(
      "webkitfullscreenchange",
      this._handleDocumentFullscreenChange,
    );
  }

  public hostDisconnected(): void {
    document.removeEventListener(
      "fullscreenchange",
      this._handleDocumentFullscreenChange,
    );
    document.removeEventListener(
      "webkitfullscreenchange",
      this._handleDocumentFullscreenChange,
    );
    this.setActiveVideo(undefined);
  }

  public setActiveVideo(video: HTMLVideoElement | undefined): void {
    if (this._activeVideo === video) return;
    for (const eventName of VIDEO_CONTROL_STATE_EVENTS) {
      this._activeVideo?.removeEventListener(
        eventName,
        this._handleVideoControlState,
      );
      video?.addEventListener(eventName, this._handleVideoControlState);
    }
    this._activeVideo = video;
    suppressNativePictureInPicture(video);
    this._syncControlState(undefined, false);
    this._notifyStateChange();
  }

  public async takeSnapshot(): Promise<void> {
    const video = this._activeVideo;
    if (!video || this._snapshotPending) {
      throw new Error("The live frame is not ready yet.");
    }
    this._snapshotPending = true;
    this._notifyStateChange();
    try {
      downloadSnapshot(
        await captureVideoFrame(video),
        this._options.getSnapshotKey(),
      );
    } finally {
      this._snapshotPending = false;
      this._notifyStateChange();
    }
  }

  public promptCast(): Promise<void> {
    return promptRemotePlayback(this._activeVideo);
  }

  public showAirPlayPicker(): void {
    showAirPlayPicker(this._activeVideo);
  }

  public async toggleFullscreen(): Promise<void> {
    await toggleMediaFullscreen(
      this._options.getFullscreenTarget(),
      this._activeVideo,
    );
    this._syncControlState();
  }

  public async togglePictureInPicture(): Promise<void> {
    const video = this._activeVideo;
    if (!video) throw new Error("Picture-in-Picture is not supported.");
    await togglePictureInPicture(video);
    this._syncControlState();
  }

  private readonly _handleVideoControlState = (event: Event): void => {
    if (event.type === "loadeddata" || event.type === "emptied") {
      this._notifyStateChange();
      return;
    }
    if (event.type === "webkitbeginfullscreen") {
      this._syncControlState(true);
      return;
    }
    if (event.type === "webkitendfullscreen") {
      this._syncControlState(false);
      return;
    }
    this._syncControlState();
  };

  private readonly _handleDocumentFullscreenChange = (): void => {
    this._syncControlState();
  };

  private _syncControlState(forcedFullscreen?: boolean, notify = true): void {
    const pictureInPictureActive = isPictureInPictureActive(this._activeVideo);
    const fullscreenActive =
      forcedFullscreen ?? isMediaFullscreenActive(this._activeVideo);
    const fullscreenChanged = this._fullscreenActive !== fullscreenActive;
    if (
      this._pictureInPictureActive === pictureInPictureActive &&
      !fullscreenChanged
    ) {
      return;
    }
    this._pictureInPictureActive = pictureInPictureActive;
    this._fullscreenActive = fullscreenActive;
    if (fullscreenChanged) {
      if (!fullscreenActive) this._options.onFullscreenExit();
      dispatchCameraNativeFullscreenChange(this._host, fullscreenActive);
    }
    if (notify) this._notifyStateChange();
  }

  private _notifyStateChange(): void {
    this._host.requestUpdate();
    this._options.onStateChange();
  }
}
