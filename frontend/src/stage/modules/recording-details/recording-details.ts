import { html, LitElement } from "lit";
import type { ReviewItem } from "../../../api/reviews";
import { RECORDING_DETAILS_TAG } from "../../../core/constants";
import { formatHomeAssistantDateKey } from "../../../core/date-time";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import {
  RECORDING_NAVIGATION_EVENT,
  type RecordingNavigationIntent,
} from "../../../core/recording-history";
import { RecordingDayController } from "../../../features/recording-browser";
import { ActivityFilterController } from "../../activity/activity-filter.controller";
import type { ActivityFilterContext } from "../../activity/activity-filter-context";
import type { CameraSessionContext } from "../../camera-session-context";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type { MediaDateContext } from "../../media-date-context";
import { ScopedToastManager as ToastManager } from "../../../ui/toast/scoped-manager";
import "../../../ui/recording-navigation";
import { recordingDetailsStyles } from "./recording-details.styles";

/** Review tracking details with its own selected-day data and viewer lifecycle. */
export class RecordingDetailsModule extends LitElement {
  public static properties = {
    api: { attribute: false },
    cameraSelection: { attribute: false },
    cameraSession: { attribute: false },
    activityFilter: { attribute: false },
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
  public activityFilter?: ActivityFilterContext;
  public mediaDate?: MediaDateContext;
  public mediaDateOwner?: object;
  public targetModuleId = "";
  public stackedNavigation = false;
  public localize: LocalizeFunction = englishLocalize;
  public roundedCorners = true;
  public shadows = true;
  private _ready = false;
  private _loading = false;
  private _generation = 0;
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
        key: "recording-details-load",
      }),
  );
  private readonly _filter = new ActivityFilterController(
    this,
    () => this.activityFilter,
    () => this.mediaDate,
    () => this.cameraSelection,
    () => this.targetModuleId,
    () => this.api?.locale,
    "reviews",
  );
  private readonly _reviewsChanged = (reviews: readonly ReviewItem[]): void => {
    if (!this.isConnected) return;
    const entityId = this._day.activeEntityId;
    if (!entityId) return;
    this.activityFilter?.publishReviews(
      entityId,
      reviews.map((review) => ({
        classification: review.classification,
        id: review.id,
        labels: [...review.labels, ...review.sub_labels],
        relatedEventIds: review.related_event_ids,
        reviewed: review.reviewed,
        zones: review.zones,
      })),
      true,
    );
  };

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener(
      RECORDING_NAVIGATION_EVENT,
      this._navigate as EventListener,
    );
    if (!this._ready && !this._loading) void this._load();
  }
  private async _load(): Promise<void> {
    this._loading = true;
    const generation = ++this._generation;
    try {
      const { loadRecordingDayListPresentation } =
        await import("../../../features/media-viewer");
      await loadRecordingDayListPresentation();
      if (this.isConnected && generation === this._generation)
        this._ready = true;
    } catch {
      if (generation === this._generation)
        this._toasts.error(this.localize("recordings.load_failed"), {
          key: "recording-details-load",
        });
    } finally {
      if (generation === this._generation) {
        this._loading = false;
        this.requestUpdate();
      }
    }
  }
  private readonly _navigate = (
    event: CustomEvent<RecordingNavigationIntent>,
  ): void => {
    event.stopPropagation();
    const date = this._day.adjacentDate(event.detail.direction);
    if (date) this._day.selectDate(date);
  };
  public disconnectedCallback(): void {
    this.removeEventListener(
      RECORDING_NAVIGATION_EVENT,
      this._navigate as EventListener,
    );
    queueMicrotask(() => {
      if (this.isConnected) return;
      this._generation++;
      this._loading = false;
    });
    super.disconnectedCallback();
  }
  protected render() {
    const snapshot = this._day.binding.snapshot();
    return html`<div class="viewport">
        ${
          this.stackedNavigation
            ? null
            : html` <wzc-recording-navigation
                .dateLabel=${formatHomeAssistantDateKey(snapshot.selectedDate, this.api?.locale)}
                .previousDate=${this._day.adjacentDate(-1)}
                .nextDate=${this._day.adjacentDate(1)}
                .localize=${this.localize}
                .locale=${this.api?.locale}
              ></wzc-recording-navigation>`
        }
        ${this._ready && snapshot.entityId ? html`<wzc-recording-history-list class="history-content" .api=${this.api} .localize=${this.localize} .descriptor=${{ entityId: snapshot.entityId, cameraLabel: snapshot.cameraLabel, selectedDate: snapshot.selectedDate, view: "details", roundedCorners: this.roundedCorners, shadows: this.shadows }} .onReviews=${this._reviewsChanged} .includeReview=${(review: ReviewItem) => this._filter.includesReview({ classification: review.classification, labels: [...review.labels, ...review.sub_labels], reviewed: review.reviewed, startTime: review.start_time, zones: review.zones })}></wzc-recording-history-list>` : html`<div class="loading" role="status">${this.localize("recordings.loading")}</div>`}
      </div>
      <wzc-toast-region .notices=${this._toasts.notices}></wzc-toast-region>`;
  }
  public static styles = recordingDetailsStyles;
}
if (!customElements.get(RECORDING_DETAILS_TAG))
  customElements.define(RECORDING_DETAILS_TAG, RecordingDetailsModule);
