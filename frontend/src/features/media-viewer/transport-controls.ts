import { html, LitElement } from "lit";

import {
  RECORDED_VOLUME_LONG_PRESS_MS,
  RECORDED_VIDEO_TRANSPORT_EVENT,
  RECORDED_VIDEO_TRANSPORT_TAG,
} from "../../core/constants";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { RESPONSIVE_WIDTHS } from "../../core/responsive-widths";
import { releaseTouchFocus } from "../../ui/controls/control-interaction";
import { renderIcon } from "../../ui/icons";
import { PressInteractionController } from "../../ui/press";
import { recordedVideoTransportStyles } from "./transport-controls.styles";

export type RecordedVideoTransportAction =
  | "fullscreen"
  | "picture_in_picture"
  | "seek"
  | "toggle_mute"
  | "toggle_play"
  | "volume";

export interface RecordedVideoTransportEventDetail {
  readonly action: RecordedVideoTransportAction;
  readonly value?: number;
}

/** Recorded-media transport surface driven by its owning video player. */
export class RecordedVideoTransport extends LitElement {
  public static properties = {
    currentTime: { attribute: false, type: Number },
    duration: { attribute: false, type: Number },
    fullscreenActive: { attribute: false, type: Boolean },
    fullscreenSupported: { attribute: false, type: Boolean },
    localize: { attribute: false },
    muted: { attribute: false, type: Boolean },
    paused: { attribute: false, type: Boolean },
    pictureInPictureActive: { attribute: false, type: Boolean },
    pictureInPictureSupported: { attribute: false, type: Boolean },
    viewportEdge: {
      attribute: "viewport-edge",
      reflect: true,
      type: Boolean,
    },
    volume: { attribute: false, type: Number },
    _volumeExpanded: { state: true },
  };

  public currentTime = 0;
  public duration = 0;
  public fullscreenActive = false;
  public fullscreenSupported = false;
  public localize: LocalizeFunction = englishLocalize;
  public muted = true;
  public paused = true;
  public pictureInPictureActive = false;
  public pictureInPictureSupported = false;
  public viewportEdge = false;
  public volume = 1;
  private _longPressOpened = false;
  private _pendingSeek?: number;
  private _pressPointerType?: string;
  private _suppressVolumeClick = false;
  private _volumeExpanded = false;
  private _volumePressTimer?: ReturnType<typeof setTimeout>;
  private readonly _volumePress = new PressInteractionController(this, {
    actionFor: () => "volume",
    start: () => this._beginVolumePress(),
    end: (_action, cancelled) => this._finishVolumePress(cancelled),
  });

  protected render() {
    const duration = finiteMediaValue(this.duration);
    const currentTime = Math.min(
      finiteMediaValue(this._pendingSeek ?? this.currentTime),
      duration,
    );
    const timeLabel = `${formatMediaTime(currentTime)}/${formatMediaTime(duration)}`;
    const timelineProgress = duration > 0 ? (currentTime / duration) * 100 : 0;
    const displayedVolume = this.muted
      ? 0
      : Math.max(0, Math.min(1, this.volume));
    const volumeProgress = displayedVolume * 100;
    return html`<div
      class="transport"
      role="toolbar"
      aria-label=${this.localize("media_player.controls")}
      @click=${stopPropagation}
      @keydown=${stopPropagation}
      @pointerdown=${this._beginPointerInteraction}
      @pointerup=${this._endPointerInteraction}
      @pointercancel=${this._endPointerInteraction}
    >
      <button
        class="transport-button"
        type="button"
        data-control="toggle_play"
        title=${this.localize(
          this.paused ? "media_player.play" : "media_player.pause",
        )}
        aria-label=${this.localize(
          this.paused ? "media_player.play" : "media_player.pause",
        )}
        @pointerup=${releaseTouchFocus}
        @click=${() => this._dispatch("toggle_play")}
      >
        ${renderIcon(this.paused ? "play" : "pause")}
      </button>
      <input
        class="timeline"
        type="range"
        min="0"
        max=${String(duration)}
        step="0.01"
        .value=${String(currentTime)}
        style=${rangeProgressStyle(timelineProgress)}
        aria-label=${this.localize("media_player.seek")}
        aria-valuetext=${timeLabel}
        @input=${this._previewSeek}
        @change=${this._commitSeek}
      />
      <output class="time" aria-hidden="true">${timeLabel}</output>
      <div
        class=${`audio-control${this.muted ? " muted" : ""}${
          this._volumeExpanded ? " volume-expanded" : ""
        }`}
      >
        <button
          class="transport-button volume-toggle"
          type="button"
          data-control="toggle_mute"
          title=${this.localize(
            this.muted ? "media_player.unmute" : "media_player.mute",
          )}
          aria-label=${this.localize(
            this.muted ? "media_player.unmute" : "media_player.mute",
          )}
          aria-expanded=${this._volumeExpanded ? "true" : "false"}
          @pointerdown=${this._handleVolumePointerDown}
          @pointerup=${this._volumePress.handlePointerUp}
          @pointercancel=${this._volumePress.handlePointerCancel}
          @click=${this._handleVolumeClick}
        >
          ${renderIcon(
            this.muted || this.volume === 0 ? "volumeOff" : "volumeOn",
          )}
        </button>
        <div class="volume-popover">
          <input
            class="volume"
            type="range"
            min="0"
            max="1"
            step="0.01"
            .value=${String(displayedVolume)}
            style=${rangeProgressStyle(volumeProgress)}
            aria-label=${this.localize("media_player.volume")}
            @input=${this._changeVolume}
          />
        </div>
      </div>
      <button
        class="transport-button"
        type="button"
        data-control="fullscreen"
        title=${this.localize(
          this.fullscreenActive
            ? "media_player.exit_fullscreen"
            : "media_player.enter_fullscreen",
        )}
        aria-label=${this.localize(
          this.fullscreenActive
            ? "media_player.exit_fullscreen"
            : "media_player.enter_fullscreen",
        )}
        ?disabled=${!this.fullscreenSupported}
        @pointerup=${releaseTouchFocus}
        @click=${() => this._dispatch("fullscreen")}
      >
        ${renderIcon(this.fullscreenActive ? "fullscreenExit" : "fullscreen")}
      </button>
      <button
        class="transport-button"
        type="button"
        data-control="picture_in_picture"
        title=${this.localize(
          this.pictureInPictureActive
            ? "media_player.exit_pip"
            : "media_player.enter_pip",
        )}
        aria-label=${this.localize(
          this.pictureInPictureActive
            ? "media_player.exit_pip"
            : "media_player.enter_pip",
        )}
        ?disabled=${!this.pictureInPictureSupported}
        @pointerup=${releaseTouchFocus}
        @click=${() => this._dispatch("picture_in_picture")}
      >
        ${renderIcon("pipPopOut")}
      </button>
    </div>`;
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("muted") && this.muted) this._closeVolumePopover(false);
  }

  public disconnectedCallback(): void {
    this._cancelVolumePress();
    this._closeVolumePopover(false);
    super.disconnectedCallback();
  }

  private readonly _previewSeek = (event: Event): void => {
    this._pendingSeek = Number((event.currentTarget as HTMLInputElement).value);
    this.requestUpdate();
  };

  private readonly _commitSeek = (event: Event): void => {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    this._pendingSeek = undefined;
    this._dispatch("seek", value);
    this.requestUpdate();
  };

  private readonly _changeVolume = (event: Event): void => {
    this._dispatch(
      "volume",
      Number((event.currentTarget as HTMLInputElement).value),
    );
  };

  private readonly _handleVolumePointerDown = (event: PointerEvent): void => {
    this._pressPointerType = event.pointerType;
    this._volumePress.handlePointerDown(event);
  };

  private _beginVolumePress(): void {
    const pointerType = this._pressPointerType;
    this._cancelVolumePress();
    this._longPressOpened = false;
    if (pointerType !== "touch" || this.muted || !this._usesVolumePopover()) {
      return;
    }
    this._volumePressTimer = setTimeout(() => {
      this._volumePressTimer = undefined;
      this._longPressOpened = true;
      this._openVolumePopover();
    }, RECORDED_VOLUME_LONG_PRESS_MS);
  }

  private _finishVolumePress(cancelled: boolean): void {
    const longPressOpened = this._longPressOpened;
    this._cancelVolumePress();
    if (cancelled) return;
    if (longPressOpened) this._suppressVolumeClick = true;
  }

  private readonly _handleVolumeClick = (event: MouseEvent): void => {
    event.stopPropagation();
    if (this._suppressVolumeClick) {
      this._suppressVolumeClick = false;
      return;
    }
    if (this.muted && this._usesVolumePopover()) this._openVolumePopover();
    else this._closeVolumePopover();
    this._dispatch("toggle_mute");
  };

  private _cancelVolumePress(): void {
    if (this._volumePressTimer !== undefined) {
      clearTimeout(this._volumePressTimer);
    }
    this._volumePressTimer = undefined;
    this._pressPointerType = undefined;
    this._longPressOpened = false;
  }

  private _openVolumePopover(): void {
    if (this._volumeExpanded) return;
    this._volumeExpanded = true;
    document.addEventListener(
      "pointerdown",
      this._handleOutsidePointerDown,
      true,
    );
  }

  private _usesVolumePopover(): boolean {
    return this.getBoundingClientRect().width <= RESPONSIVE_WIDTHS.narrow;
  }

  private _closeVolumePopover(requestUpdate = true): void {
    if (!this._volumeExpanded) return;
    this._volumeExpanded = false;
    document.removeEventListener(
      "pointerdown",
      this._handleOutsidePointerDown,
      true,
    );
    if (requestUpdate) this.requestUpdate();
  }

  private readonly _handleOutsidePointerDown = (event: PointerEvent): void => {
    const audioControl = this.renderRoot.querySelector(".audio-control");
    if (audioControl && event.composedPath().includes(audioControl)) return;
    this._closeVolumePopover();
  };

  private readonly _beginPointerInteraction = (event: PointerEvent): void => {
    event.stopPropagation();
  };

  private readonly _endPointerInteraction = (event: PointerEvent): void => {
    event.stopPropagation();
    releaseTouchFocus(event);
  };

  private _dispatch(
    action: RecordedVideoTransportAction,
    value?: number,
  ): void {
    this.dispatchEvent(
      new CustomEvent<RecordedVideoTransportEventDetail>(
        RECORDED_VIDEO_TRANSPORT_EVENT,
        {
          bubbles: true,
          composed: true,
          detail: { action, value },
        },
      ),
    );
  }

  static styles = recordedVideoTransportStyles;
}

function finiteMediaValue(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function formatMediaTime(value: number): string {
  const wholeSeconds = Math.floor(finiteMediaValue(value));
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor((wholeSeconds % 3600) / 60);
  const seconds = wholeSeconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function rangeProgressStyle(percent: number): string {
  return `--wzc-recorded-range-progress: ${Math.max(0, Math.min(100, percent))}%`;
}

function stopPropagation(event: Event): void {
  event.stopPropagation();
}

if (!customElements.get(RECORDED_VIDEO_TRANSPORT_TAG)) {
  customElements.define(RECORDED_VIDEO_TRANSPORT_TAG, RecordedVideoTransport);
}

declare global {
  interface HTMLElementTagNameMap {
    [RECORDED_VIDEO_TRANSPORT_TAG]: RecordedVideoTransport;
  }
}
