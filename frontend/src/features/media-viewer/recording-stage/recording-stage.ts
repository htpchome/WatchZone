import { captureCanvasFrame } from "../../../ui/media-overlay/frame-capture";
import { LitElement } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import {
  RECORDING_STAGE_PRESENTATION_TAG,
  RECORDED_VIDEO_PLAYER_TAG,
} from "../../../core/constants";
import {
  RECORDED_MEDIA_PROGRESS_EVENT,
  type RecordedMediaProgress,
} from "../../../core/recorded-media";
import type { RecordingStagePlayback } from "../../../core/recording-history";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { muteLiveForRecordedPlayback } from "../live-audio-mute";
import type { RecordedVideoPlayer } from "../recorded-video-player";
import "../recorded-video-player";
import { RecordingPreviewDecoder } from "./preview";
import { recordingStageStyles } from "./recording-stage.styles";
const playerTag = unsafeStatic(RECORDED_VIDEO_PLAYER_TAG);
const progressEvent = unsafeStatic(RECORDED_MEDIA_PROGRESS_EVENT);

/** Finite media and drag previews share one camera-owned display allocation. */
export class RecordingStage extends LitElement {
  static properties = {
    api: { attribute: false },
    localize: { attribute: false },
    state: { attribute: false },
    controlsEnabled: { attribute: false },
  };
  public api?: HomeAssistantApi;
  public localize: LocalizeFunction = englishLocalize;
  public state?: RecordingStagePlayback;
  public controlsEnabled = true;
  private _releaseMute?: () => void;
  private _previewVisible = false;
  private _previewLoading = false;
  private readonly _canvas = document.createElement("canvas");
  private _committed?: RecordingStagePlayback;
  private _requestId?: string;
  private readonly _captureFrame = (): Promise<Blob> => this.captureFrame();
  private readonly _preview = new RecordingPreviewDecoder(
    () => this.api,
    () => this._canvas,
    (result) => {
      this._previewLoading = result.loading;
      if (result.timestamp !== undefined) this._previewVisible = true;
      if (result.failed) this.state?.onPreviewError?.();
      this.requestUpdate();
    },
  );
  private get _player(): RecordedVideoPlayer | undefined {
    return (
      this.renderRoot?.querySelector<RecordedVideoPlayer>(
        RECORDED_VIDEO_PLAYER_TAG,
      ) ?? undefined
    );
  }
  public connectedCallback(): void {
    super.connectedCallback();
    this._releaseMute ??= muteLiveForRecordedPlayback(this);
  }
  public disconnectedCallback(): void {
    this._preview.disconnect();
    this._releaseMute?.();
    this._releaseMute = undefined;
    super.disconnectedCallback();
  }
  public get activeVideo(): HTMLVideoElement | undefined {
    return this._player?.activeVideo;
  }
  public get muted(): boolean {
    return this._player?.muted ?? true;
  }
  public setMuted(muted: boolean): void {
    this._player?.setMuted(muted);
  }
  public captureFrame(): Promise<Blob> {
    return this._previewVisible
      ? captureCanvasFrame(this._canvas)
      : (this._player?.captureFrame() ??
          Promise.reject(new Error("The recording frame is not ready yet.")));
  }
  public performControl(
    action: "mute" | "fullscreen" | "picture_in_picture" | "snapshot",
  ): void {
    this._player?.performControl(action);
  }
  public zoomDisplay(direction: "in" | "out"): void {
    this._player?.zoomDisplay(direction);
  }
  public setBasePresentationScale(scale: number): void {
    this._player?.setBasePresentationScale(scale);
  }
  public beginStageResizeReturn(): void {
    this._player?.beginStageResizeReturn();
  }
  public updateStageResizeReturn(progress: number): void {
    this._player?.updateStageResizeReturn(progress);
  }
  public endStageResizeReturn(): void {
    this._player?.endStageResizeReturn();
  }
  protected render() {
    const gap =
      this.state &&
      !this.state.request &&
      !this.state.scrubbing &&
      !this.state.pending;
    return staticHtml`
    <${playerTag} .api=${this.api} .localize=${this.localize} .request=${this.state?.request} .controlsMode=${"overlay"} .controlsEnabled=${this.controlsEnabled && !gap} .snapshotCapture=${this._captureFrame} .hideRecordingTools=${true} .frameOverlay=${this._previewVisible ? this._canvas : undefined} .externalLoading=${this.state?.pending || this._previewLoading} @${progressEvent}=${this._handleProgress}></${playerTag}>
    ${gap ? staticHtml`<div class="gap" role="status">${this.localize("recording_history.no_recording")}</div>` : null}

  `;
  }
  protected willUpdate(): void {
    const id = this.state?.request?.id;
    if (id !== this._requestId) {
      const video = this.activeVideo;
      if (
        !this._previewVisible &&
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0
      ) {
        this._canvas.width = video.videoWidth;
        this._canvas.height = video.videoHeight;
        const drawing = this._canvas.getContext("2d");
        if (drawing) {
          drawing.drawImage(video, 0, 0);
          this._previewVisible = true;
        }
      }
      this._requestId = id;
    }
  }
  protected updated(): void {
    const state = this.state;
    if (!state || state === this._committed) return;
    this._committed = state;
    if (state.scrubbing) {
      this._player?.pause();
      if (state.preview)
        void this._preview.show(state.preview, state.timestamp);
    } else {
      this._preview.cancel();
      this._previewLoading = false;
      if (!state.request) {
        this._player?.pause();
        return;
      }
      const player = this._player;
      void player?.updateComplete.then(() => {
        if (this.state !== state || !this.isConnected) return;
        player.seekToTimestamp(state.timestamp);
        player.play();
      });
    }
  }
  private readonly _handleProgress = (
    event: CustomEvent<RecordedMediaProgress>,
  ): void => {
    if (
      !this.state?.scrubbing &&
      event.detail.ready &&
      Math.abs(event.detail.timestamp - this.state!.timestamp) < 1
    ) {
      this._previewVisible = false;
      this.requestUpdate();
    }
  };
  static styles = recordingStageStyles;
}
if (!customElements.get(RECORDING_STAGE_PRESENTATION_TAG))
  customElements.define(RECORDING_STAGE_PRESENTATION_TAG, RecordingStage);
