import type { ReviewIndexItem } from "../../api/reviews";

export type ActivityClassificationFilter = "all" | "alert" | "detection";
export type ActivityReviewStatusFilter = "all" | "reviewed" | "unreviewed";

export interface ActivityReviewFacet {
  readonly classification: "alert" | "detection";
  readonly id: string;
  readonly labels: readonly string[];
  readonly relatedEventIds: readonly string[];
  readonly reviewed: boolean;
  readonly zones: readonly string[];
}

export interface ActivityEventFacet {
  readonly id: string;
  readonly labels: readonly string[];
  readonly zones: readonly string[];
}

export interface ActivityFilterState {
  /** The active presentation can temporarily have no filterable content. */
  readonly available?: boolean;
  readonly classification: ActivityClassificationFilter;
  readonly events: readonly ActivityEventFacet[];
  readonly labels: readonly string[];
  readonly reviews: readonly ActivityReviewFacet[];
  readonly reviewStatus: ActivityReviewStatusFilter;
  readonly zones: readonly string[];
}

type ActivityFilterListener = (state: ActivityFilterState) => void;

const EMPTY_STATE: ActivityFilterState = {
  classification: "all",
  events: [],
  labels: [],
  reviews: [],
  reviewStatus: "all",
  zones: [],
};

/** Owns camera-scoped activity filters and the facets that populate them. */
export class ActivityFilterContext {
  private _activeEntityId?: string;
  private readonly _listeners = new Map<string, Set<ActivityFilterListener>>();
  private readonly _states = new Map<string, ActivityFilterState>();

  public stateFor(entityId: string): ActivityFilterState {
    return this._states.get(entityId) ?? EMPTY_STATE;
  }

  public setClassification(
    entityId: string,
    classification: ActivityClassificationFilter,
  ): void {
    this._update(entityId, { classification });
  }

  public setReviewStatus(
    entityId: string,
    reviewStatus: ActivityReviewStatusFilter,
  ): void {
    this._update(entityId, { reviewStatus });
  }

  public toggleLabel(entityId: string, label: string): void {
    const current = this.stateFor(entityId).labels;
    this._update(entityId, {
      labels: current.includes(label)
        ? current.filter((item) => item !== label)
        : [...current, label],
    });
  }

  public clearLabels(entityId: string): void {
    this._update(entityId, { labels: [] });
  }

  public toggleZone(entityId: string, zone: string): void {
    const current = this.stateFor(entityId).zones;
    this._update(entityId, {
      zones: current.includes(zone)
        ? current.filter((item) => item !== zone)
        : [...current, zone],
    });
  }

  public clearZones(entityId: string): void {
    this._update(entityId, { zones: [] });
  }

  public resetFilters(entityId: string): void {
    this._update(entityId, {
      classification: "all",
      labels: [],
      reviewStatus: "all",
      zones: [],
    });
  }

  public publishReviews(
    entityId: string,
    reviews: readonly ActivityReviewFacet[],
    available = true,
  ): void {
    this._activate(entityId);
    this._update(entityId, { reviews, available });
  }

  public mergeReviews(
    entityId: string,
    reviews: readonly ActivityReviewFacet[],
  ): void {
    const merged = new Map(
      this.stateFor(entityId).reviews.map((review) => [review.id, review]),
    );
    for (const review of reviews) merged.set(review.id, review);
    this.publishReviews(entityId, [...merged.values()]);
  }

  public publishEvents(
    entityId: string,
    events: readonly ActivityEventFacet[],
  ): void {
    this._activate(entityId);
    this._update(entityId, { events, available: true });
  }

  public subscribe(
    entityId: string,
    listener: ActivityFilterListener,
  ): () => void {
    const listeners = this._listeners.get(entityId) ?? new Set();
    listeners.add(listener);
    this._listeners.set(entityId, listeners);
    listener(this.stateFor(entityId));
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this._listeners.delete(entityId);
    };
  }

  private _update(
    entityId: string,
    update: Partial<ActivityFilterState>,
  ): void {
    const previous = this.stateFor(entityId);
    const next = { ...previous, ...update };
    if (sameState(previous, next)) return;
    this._states.set(entityId, next);
    for (const listener of this._listeners.get(entityId) ?? []) listener(next);
  }

  private _activate(entityId: string): void {
    const previous = this._activeEntityId;
    if (previous && previous !== entityId) {
      this._update(previous, { events: [], reviews: [] });
    }
    this._activeEntityId = entityId;
  }
}

function sameState(
  previous: ActivityFilterState,
  next: ActivityFilterState,
): boolean {
  return (Object.keys(next) as (keyof ActivityFilterState)[]).every(
    (key) => previous[key] === next[key],
  );
}

export function hasActivityFilters(state: ActivityFilterState): boolean {
  return (
    state.classification !== "all" ||
    state.reviewStatus !== "all" ||
    state.labels.length > 0 ||
    state.zones.length > 0
  );
}

export function reviewMatchesActivityFilters(
  review: Pick<
    ActivityReviewFacet,
    "classification" | "labels" | "reviewed" | "zones"
  >,
  state: ActivityFilterState,
): boolean {
  return (
    (state.classification === "all" ||
      review.classification === state.classification) &&
    (state.reviewStatus === "all" ||
      review.reviewed === (state.reviewStatus === "reviewed")) &&
    includesActivityValues(review.labels, state.labels) &&
    includesActivityValues(review.zones, state.zones)
  );
}

export function includesActivityValues(
  candidates: readonly string[],
  selected: readonly string[],
): boolean {
  return (
    selected.length === 0 || selected.some((item) => candidates.includes(item))
  );
}

export function activityReviewFacet(
  review: ReviewIndexItem,
): ActivityReviewFacet {
  return {
    classification: review.classification,
    id: review.id,
    labels: [...review.labels, ...review.sub_labels],
    relatedEventIds: review.related_event_ids,
    reviewed: review.reviewed,
    zones: review.zones,
  };
}

export function activityFilterSelectionChanged(
  previous: ActivityFilterState,
  next: ActivityFilterState,
): boolean {
  return (
    previous.classification !== next.classification ||
    previous.labels !== next.labels ||
    previous.reviewStatus !== next.reviewStatus ||
    previous.zones !== next.zones
  );
}
