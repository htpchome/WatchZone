import { renderEmptyState } from "../../../ui/empty-state";
import { html, LitElement } from "lit";
import {
  RECORDING_TIMELINE_TAG,
  RECORDED_VIDEO_CLOSE_EVENT,
} from "../../../core/constants";
import {
  homeAssistantDateKey,
  formatHomeAssistantDateKey,
} from "../../../core/date-time";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import {
  RECORDING_NAVIGATION_EVENT,
  type RecordingHistoryRequest,
  type RecordingNavigationIntent,
  type RecordingStagePlayback,
} from "../../../core/recording-history";
import { RecordingDayController } from "../../../features/recording-browser";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type { CameraSessionContext } from "../../camera-session-context";
import type { CameraPlaybackContext } from "../../camera-playback-context";
import type { MediaDateContext } from "../../media-date-context";
import { ScopedToastManager as ToastManager } from "../../../ui/toast/scoped-manager";
import "../../../ui/recording-navigation";
import { recordingTimelineStyles } from "./recording-timeline.styles";

/** Independently placed time rail; Camera owns the target media presentation. */
export class RecordingTimelineModule extends LitElement {
  public static properties = {
    api: { attribute: false },
    cameraSelection: { attribute: false },
    cameraSession: { attribute: false },
    mediaDateOwner: { attribute: false },
    mediaDate: { attribute: false },
    targetModuleId: { attribute: false },
    stackedNavigation: { type: Boolean },
    localize: { attribute: false },
    roundedCorners: { attribute: false },
    shadows: { attribute: false },
  };
  public api?: HomeAssistantApi;
  public cameraSelection?: CameraSelectionContext;
  public cameraSession?: CameraSessionContext;
  public mediaDate?: MediaDateContext;
  public mediaDateOwner?: object;
  public targetModuleId = "";
  public stackedNavigation = false;
  public localize: LocalizeFunction = englishLocalize;
  public roundedCorners = true;
  public shadows = true;
  private _request?: RecordingHistoryRequest;
  private _requestScope = "";
  private _loading = false;
  private _failed = false;
  private _generation = 0;
  private _seenEntityId?: string;
  private _playback?: RecordingStagePlayback;
  private _playbackContext?: CameraPlaybackContext;
  private _session?: CameraSessionContext;
  private _unsubscribeSession?: () => void;
  private readonly _toasts = new ToastManager(this, () =>
    this._day.activeEntityIds.join("\u0000"),
  );
  private readonly _day = new RecordingDayController(
    this,
    () => ({
      api: this.api,
      cameraSelection: this.cameraSelection,
      mediaDate: this.mediaDate,
      targetModuleId: this.targetModuleId,
      dateOwner: this.mediaDateOwner,
      position: () =>
        this.cameraSession?.recordingPlayback?.position(this.targetModuleId),
      clearPosition: () =>
        this.cameraSession?.recordingPlayback?.clearPosition(
          this.targetModuleId,
        ),
    }),
    () =>
      this._toasts.error(this.localize("recordings.load_failed"), {
        key: "recording-timeline-load",
      }),
  );

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener(
      RECORDING_NAVIGATION_EVENT,
      this._navigate as EventListener,
    );
    this.dispatchEvent(
      new CustomEvent(RECORDED_VIDEO_CLOSE_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
    this.requestUpdate();
  }

  protected willUpdate(): void {
    if (!this.isConnected) return;
    if (this.cameraSession !== this._session) {
      this._unsubscribeSession?.();
      this._playbackContext?.release(this);
      this._session = this.cameraSession;
      this._unsubscribeSession = this.cameraSession?.subscribe(() =>
        this._present(this._playback),
      );
    }
    const snapshot = this._day.binding.snapshot();
    if (
      this._request &&
      this._requestScope !== `${snapshot.entityId}:${snapshot.selectedDate}`
    ) {
      this._request = undefined;
      this._present(undefined);
    }
    if (
      !this._request &&
      !this._loading &&
      !this._failed &&
      this._day.activeEntityId
    )
      void this._start();
  }

  private async _start(): Promise<void> {
    this._loading = true;
    const generation = ++this._generation;
    try {
      const { loadRecordingHistoryPresentation } =
        await import("../../../features/media-viewer");
      await loadRecordingHistoryPresentation();
      if (!this.isConnected || generation !== this._generation) return;
      const snapshot = this._day.binding.snapshot();
      if (this._seenEntityId && this._seenEntityId !== snapshot.entityId) {
        this._day.selectDate(
          homeAssistantDateKey(Date.now() / 1000, this.api?.locale),
        );
      }
      this._seenEntityId = snapshot.entityId;
      const position = this.cameraSession?.recordingPlayback?.position(
        this.targetModuleId,
      );
      const date = this._day.binding.snapshot().selectedDate;
      this._requestScope = `${snapshot.entityId}:${date}`;
      this._request = {
        binding: this._day.binding,
        initialTimestamp:
          position?.entityId === snapshot.entityId &&
          homeAssistantDateKey(position.timestamp, this.api?.locale) === date
            ? position.timestamp
            : undefined,
        onPlayback: (state) => this._present(state),
        onLive: () =>
          this.cameraSession?.recordingPlayback?.clearPosition(
            this.targetModuleId,
          ),
        onPosition: (entityId, timestamp) =>
          this.cameraSession?.recordingPlayback?.rememberPosition(
            this.targetModuleId,
            entityId,
            timestamp,
          ),
      };
    } catch {
      if (generation === this._generation) {
        this._failed = true;
        this._toasts.error(this.localize("recordings.load_failed"), {
          key: "recording-timeline-load",
        });
      }
    } finally {
      if (generation === this._generation) {
        this._loading = false;
        this.requestUpdate();
      }
    }
  }

  private _present(state: RecordingStagePlayback | undefined): void {
    this._playback = state;
    const context = this.cameraSession?.recordingPlayback;
    if (context !== this._playbackContext) this._playbackContext?.release(this);
    this._playbackContext = context;
    const entityId = this._day.binding.snapshot().entityId;
    if (state && entityId) context?.present(entityId, this, state);
    else context?.release(this);
  }

  private readonly _navigate = (
    event: CustomEvent<RecordingNavigationIntent>,
  ): void => {
    event.stopPropagation();
    const date = this._day.adjacentDate(event.detail.direction);
    if (date) this._day.selectDate(date);
  };

  public disconnectedCallback(): void {
    this._seenEntityId =
      this._day.binding.snapshot().entityId || this._seenEntityId;
    this.removeEventListener(
      RECORDING_NAVIGATION_EVENT,
      this._navigate as EventListener,
    );
    queueMicrotask(() => {
      if (this.isConnected) return;
      this._generation++;
      this._loading = false;
      this._failed = false;
      this._request = undefined;
      this._unsubscribeSession?.();
      this._unsubscribeSession = undefined;
      this._session = undefined;
      this._playback = undefined;
      this._playbackContext?.release(this);
      this._playbackContext = undefined;
    });
    super.disconnectedCallback();
  }

  protected render() {
    const date = this._day.binding.snapshot().selectedDate;
    return html`<div class="viewport">
        ${
          this.stackedNavigation
            ? null
            : html` <wzc-recording-navigation
                .dateLabel=${formatHomeAssistantDateKey(date, this.api?.locale)}
                .previousDate=${this._day.adjacentDate(-1)}
                .nextDate=${this._day.adjacentDate(1)}
                .localize=${this.localize}
                .locale=${this.api?.locale}
              ></wzc-recording-navigation>`
        }
        ${this._request && this._day.hours.length ? html`<wzc-recording-history class="history-content" .api=${this.api} .localize=${this.localize} .request=${this._request}></wzc-recording-history>` : !this._day.loading ? renderEmptyState(this.localize("recordings.empty"), this) : html`<div class="loading" role="status">${this.localize("recordings.loading")}</div>`}
      </div>
      <wzc-toast-region .notices=${this._toasts.notices}></wzc-toast-region>`;
  }
  public static styles = recordingTimelineStyles;
}

if (!customElements.get(RECORDING_TIMELINE_TAG))
  customElements.define(RECORDING_TIMELINE_TAG, RecordingTimelineModule);
