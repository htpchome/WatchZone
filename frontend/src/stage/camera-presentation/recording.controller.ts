import {
  html,
  type ReactiveController,
  type ReactiveControllerHost,
} from "lit";
import { OwnedMotion, reducedMotionRequested } from "../../ui/motion";
import { RECORDED_MEDIA_ERROR_EVENT } from "../../core/constants";
import { RECORDING_STAGE_PRESENTATION_TAG } from "../../core/constants";
import type { HomeAssistantApi } from "../../core/home-assistant";
import type { LocalizeFunction } from "../../core/localization";
import type { RecordingStagePlayback } from "../../core/recording-history";
import type { RecordingStage } from "../../features/media-viewer";
import { CameraPlaybackContext } from "../camera-playback-context";
import type { CameraSessionContext } from "../camera-session-context";

/** Camera owns mounting; the lazy media feature owns finite decoding and controls. */
export class CameraRecordingController implements ReactiveController {
  public element?: RecordingStage;
  private _context?: CameraSessionContext;
  private _entities: readonly string[] = [];
  private _entity?: string;
  private _state?: RecordingStagePlayback;
  private _api?: HomeAssistantApi;
  private _localize?: LocalizeFunction;
  private _controls = true;
  private _loading?: Promise<void>;
  private readonly _motion = new OwnedMotion();
  private _spinner?: HTMLElement;
  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _onError: (message?: string) => void,
  ) {
    _host.addController(this);
  }
  public renderLoading() {
    return this.active && !this.element
      ? html`<div class="recording-loading" role="status">
          <span>${this._localize?.("media_player.loading")}</span
          ><span class="recording-loading-spinner" aria-hidden="true"></span>
        </div>`
      : null;
  }
  public hostUpdated(): void {
    const spinner =
      this._host.shadowRoot?.querySelector<HTMLElement>(
        ".recording-loading-spinner",
      ) ?? undefined;
    if (spinner === this._spinner) return;
    this._motion.cancel();
    this._spinner = spinner;
    if (spinner && !reducedMotionRequested())
      this._motion.start(
        spinner,
        { transform: ["rotate(0deg)", "rotate(360deg)"] },
        { duration: 0.8, ease: "linear", repeat: Infinity },
      );
  }
  public get active(): boolean {
    return this._state !== undefined;
  }
  public configure(
    context: CameraSessionContext | undefined,
    entities: readonly string[],
    api: HomeAssistantApi | undefined,
    localize: LocalizeFunction,
    controls: boolean,
  ): void {
    this._api = api;
    this._localize = localize;
    this._controls = controls;
    if (
      context !== this._context ||
      entities.join() !== this._entities.join()
    ) {
      this._unregister();
      this._context = context;
      this._entities = entities;
      if (context && entities.length) {
        context.recordingPlayback ??= new CameraPlaybackContext();
        for (const entity of entities)
          context.recordingPlayback.register(entity, this, (state) =>
            this._receive(entity, state),
          );
      }
    }
    this._sync();
  }
  private _receive(
    entity: string,
    state: RecordingStagePlayback | undefined,
  ): void {
    if (!state && this._entity !== entity) return;
    if (state === this._state && entity === this._entity) return;
    this._entity = state ? entity : undefined;
    this._state = state;
    if (!state) {
      this.element?.removeEventListener(
        RECORDED_MEDIA_ERROR_EVENT,
        this._handleMediaError,
      );
      this.element?.remove();
      this.element = undefined;
    } else if (!this.element)
      this._loading ??= import("../../features/media-viewer")
        .then((module) => module.loadRecordingStagePresentation())
        .then(() => {
          if (this._state) {
            this.element = document.createElement(
              RECORDING_STAGE_PRESENTATION_TAG,
            ) as RecordingStage;
            this.element.addEventListener(
              RECORDED_MEDIA_ERROR_EVENT,
              this._handleMediaError,
            );
            this._sync();
            this._host.requestUpdate();
          }
        })
        .catch(() => {
          this._state = undefined;
          this._entity = undefined;
          this._onError();
          this._host.requestUpdate();
        })
        .finally(() => {
          this._loading = undefined;
        });
    this._sync();
    this._host.requestUpdate();
  }
  private readonly _handleMediaError = (event: Event): void => {
    event.stopPropagation();
    this._onError((event as CustomEvent<{ message?: string }>).detail?.message);
  };
  private _sync(): void {
    if (this.element) {
      this.element.api = this._api;
      this.element.localize = this._localize!;
      this.element.controlsEnabled = this._controls;
      this.element.state = this._state;
    }
  }
  private _unregister(): void {
    for (const entity of this._entities)
      this._context?.recordingPlayback?.clearRegistration(entity, this);
  }
  public hostDisconnected(): void {
    this._motion.cancel();
    this._spinner = undefined;
    this._unregister();
    this._entities = [];
    this._context = undefined;
    this.element?.removeEventListener(
      RECORDED_MEDIA_ERROR_EVENT,
      this._handleMediaError,
    );
    this.element?.remove();
    this.element = undefined;
    this._state = undefined;
    this._entity = undefined;
  }
}
