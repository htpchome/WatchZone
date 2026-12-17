import { html, LitElement, type PropertyValues } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { styleMap } from "lit/directives/style-map.js";
import {
  ACTIVITY_LIST_INTENT_EVENT,
  DEFAULT_EVENT_HISTORY_DAYS,
  LATEST_RIBBON_TAG,
} from "../../../core/constants";
import type { ReviewItem } from "../../../api/reviews";
import type {
  LatestRibbonData,
  LatestRibbonSize,
  ReviewDisplayMode,
} from "../../../core/config";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { activityRecordedMediaRequest } from "../../../core/activity-media";
import { openRecordedMedia } from "../../../core/recorded-media";
import {
  type ActivityListIntent,
  type ActivityListItem,
} from "../../../ui/activity-list";
import "../../../ui/activity-list";
import { activeCameraReviews } from "../../activity/active-camera-reviews";
import type { CameraSelectionContext } from "../../camera-selection-context";
import { latestRibbonStyles } from "./latest-ribbon.styles";

const activityIntent = unsafeStatic(ACTIVITY_LIST_INTENT_EVENT);
const TILE_PITCH: Record<LatestRibbonSize, number> = {
  small: 96,
  medium: 112,
  large: 128,
};

export class LatestRibbon extends LitElement {
  public static styles = latestRibbonStyles;
  public static properties = {
    api: { attribute: false },
    cameraSelection: { attribute: false },
    classification: { attribute: false },
    data: { attribute: false },
    boundingBoxes: { attribute: false },
    historyDays: { attribute: false },
    hoverPreviewEnabled: { attribute: false },
    localize: { attribute: false },
    roundedCorners: { attribute: false },
    size: { attribute: false },
    targetModuleId: { attribute: false },
    _loadFailed: { state: true },
    _columns: { state: true },
  };

  public api?: HomeAssistantApi;
  public cameraSelection?: CameraSelectionContext;
  public classification: ReviewDisplayMode = "both";
  public data: LatestRibbonData = "all_cameras";
  public boundingBoxes = true;
  public historyDays = DEFAULT_EVENT_HISTORY_DAYS;
  public hoverPreviewEnabled = true;
  public localize: LocalizeFunction = englishLocalize;
  public roundedCorners = true;
  public size: LatestRibbonSize = "medium";
  public targetModuleId = "";

  private _loadFailed = false;
  private _requestedPage?: readonly ReviewItem[];
  private _columns = 3;
  private _resizeFrame?: number;
  private readonly _resize =
    typeof ResizeObserver === "undefined"
      ? undefined
      : new ResizeObserver(() => {
          if (this._resizeFrame !== undefined) return;
          this._resizeFrame = requestAnimationFrame(() => {
            this._resizeFrame = undefined;
            this._updateColumnCount();
          });
        });
  private readonly _activity = activeCameraReviews(
    this,
    () => ({
      api: this.api,
      allCameras: this.data === "all_cameras",
      cameraSelection: this.cameraSelection,
      classification: this.classification,
      historyDays: this.historyDays,
      minimumPageSize: this._columns,
      targetModuleId: this.targetModuleId,
    }),
    () => {
      this._loadFailed = true;
    },
  );

  public connectedCallback(): void {
    super.connectedCallback();
    this._resize?.observe(this);
  }

  public disconnectedCallback(): void {
    this._resize?.disconnect();
    if (this._resizeFrame !== undefined)
      cancelAnimationFrame(this._resizeFrame);
    this._resizeFrame = undefined;
    this._requestedPage = undefined;
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("size")) this._updateColumnCount();
  }

  protected updated(): void {
    const { items, hasMore, loading } = this._activity;
    if (
      !loading &&
      hasMore &&
      items.length < this._columns &&
      items !== this._requestedPage
    ) {
      this._requestedPage = items;
      queueMicrotask(() => {
        if (this.isConnected && this._activity.items === items)
          void this._activity.loadMore();
      });
    }
  }

  private _updateColumnCount(): void {
    const columns = this.clientWidth / TILE_PITCH[this.size];
    this._columns = Math.max(
      3,
      this.size === "large" ? Math.floor(columns) : Math.ceil(columns),
    );
  }

  protected render() {
    const columns = this._columns;
    const items = this._activity.items
      .slice(0, columns)
      .map((review): ActivityListItem => ({
        id: review.id,
        revision: review.revision,
        cameraLabel: this._activity.cameraLabelFor(review.id) ?? review.camera,
        sourceEntityId: this._activity.entityIdFor(review.id),
        classification: review.classification,
        clipUrl: review.clip_url,
        downloadUrl: review.download_url ?? review.clip_url,
        startTime: review.start_time,
        endTime: review.end_time,
        inProgress: review.end_time === null,
        mediaStartTime: review.media_start_time,
        mediaEndTime: review.media_end_time,
        thumbnailUrl: review.thumbnail_url,
        snapshotUrl: review.snapshot_url,
        annotatedSnapshotUrl: this.boundingBoxes
          ? review.annotated_snapshot_url
          : undefined,
        annotatedSnapshotCrop: this.boundingBoxes
          ? review.annotated_snapshot_crop
          : undefined,
        hoverPreviewUrl: this.hoverPreviewEnabled ? review.preview_url : null,
        objectLabels: [...review.labels, ...review.sub_labels],
        zones: review.zones,
        playbackSources: review.playback_sources,
        preferredTransport: review.preferred_transport,
        playable:
          review.playback_sources.length > 0 || Boolean(review.snapshot_url),
      }));
    return this._loadFailed && !items.length && !this._activity.loading
      ? html`<span role="status">${this.localize("reviews.load_failed")}</span>`
      : staticHtml`<wzc-activity-list
          style=${styleMap({ "--wzc-latest-ribbon-columns": String(columns) })}
          .items=${items}
          .listKey=${"reviews.latest"}
          .loading=${this._activity.loading}
          .locale=${this.api?.locale}
          .localize=${this.localize}
          .presentation=${"ribbon"}
          .resolveUrl=${this.api?.resolveUrl}
          .roundedCorners=${this.roundedCorners}
          @${activityIntent}=${this._handleActivity}
        ></wzc-activity-list>`;
  }

  private readonly _handleActivity = (
    event: CustomEvent<ActivityListIntent>,
  ): void => {
    event.stopPropagation();
    const intent = event.detail;
    if (intent.kind === "retry_media") {
      if (intent.url !== intent.item.annotatedSnapshotUrl)
        this._activity.retryMedia(intent.item, intent.url);
    } else if (intent.kind === "open_media") {
      const kind = intent.item.playbackSources.length ? "video" : "snapshot";
      const request = activityRecordedMediaRequest(
        intent.item,
        kind,
        "review",
        this.api,
      );
      if (request) openRecordedMedia(this, request);
    }
  };
}

if (!customElements.get(LATEST_RIBBON_TAG))
  customElements.define(LATEST_RIBBON_TAG, LatestRibbon);
