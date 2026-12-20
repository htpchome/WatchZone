import type { ReactiveController, ReactiveControllerHost } from "lit";
import {
  listReviewDaySummaries,
  type ReviewIndexItem,
} from "../../../api/reviews";
import type { HomeAssistantApi } from "../../../core/home-assistant";

const PAGE_SIZE = 100;
const CONCURRENT_CAMERAS = 4;

export interface SummaryActivity extends ReviewIndexItem {
  readonly entityId: string;
}

interface CameraWindow {
  readonly entityId: string;
  readonly items: Map<string, SummaryActivity>;
  before?: number;
  failed: boolean;
  pending: boolean;
}

interface DayWindow {
  readonly api: HomeAssistantApi;
  readonly date: string;
  readonly timezone: string;
  readonly key: string;
  readonly cameras: CameraWindow[];
  readonly queue: CameraWindow[];
}

/** Owns one day's grouped review metadata and bounds camera request concurrency. */
export class SummaryActivityController implements ReactiveController {
  private _day?: DayWindow;
  private _connected = false;
  private _inFlight = 0;
  public items: readonly SummaryActivity[] = [];

  public constructor(private readonly _host: ReactiveControllerHost) {
    _host.addController(this);
  }

  public hostDisconnected(): void {
    this._connected = false;
    this._day = undefined;
    this.items = [];
  }

  public hostConnected(): void {
    this._connected = true;
    this._host.requestUpdate();
  }

  public configure(
    api: HomeAssistantApi | undefined,
    cameraIds: readonly string[],
    date: string,
    timezone: string,
  ): void {
    if (!this._connected || !api) {
      this._day = undefined;
      this.items = [];
      return;
    }
    const key = JSON.stringify([date, timezone, cameraIds]);
    if (
      this._day?.key === key &&
      (this._day.api.identity ?? this._day.api) === (api.identity ?? api)
    )
      return;
    const cameras = [...new Set(cameraIds)].map((entityId): CameraWindow => ({
      entityId,
      items: new Map(),
      failed: false,
      pending: false,
    }));
    this._day = { api, date, timezone, key, cameras, queue: [] };
    this.items = [];
    this._enqueue(cameras);
  }

  public get loading(): boolean {
    return this._day?.cameras.some(({ pending }) => pending) ?? false;
  }

  public status(hidden: ReadonlySet<string>) {
    const cameras = this._visibleCameras(hidden);
    return {
      loading: cameras.some(({ pending }) => pending),
      failed: cameras.some(({ failed }) => failed),
      hasMore: cameras.some(({ before }) => before !== undefined),
    };
  }

  public loadMore(hidden: ReadonlySet<string>): void {
    this._enqueue(
      this._visibleCameras(hidden).filter(({ before }) => before !== undefined),
    );
  }

  public retry(hidden: ReadonlySet<string>): void {
    this._enqueue(this._visibleCameras(hidden).filter(({ failed }) => failed));
  }

  private _visibleCameras(hidden: ReadonlySet<string>): CameraWindow[] {
    return (
      this._day?.cameras.filter(({ entityId }) => !hidden.has(entityId)) ?? []
    );
  }

  private _enqueue(windows: readonly CameraWindow[]): void {
    const day = this._day;
    if (!day) return;
    for (const window of windows) {
      if (window.pending) continue;
      window.pending = true;
      window.failed = false;
      day.queue.push(window);
    }
    this._pump();
    this._host.requestUpdate();
  }

  private _pump(): void {
    const day = this._day;
    while (day?.queue.length && this._inFlight < CONCURRENT_CAMERAS) {
      const window = day.queue.shift()!;
      this._inFlight++;
      void this._load(day, window);
    }
  }

  private async _load(day: DayWindow, window: CameraWindow): Promise<void> {
    try {
      const items = await listReviewDaySummaries(
        day.api,
        window.entityId,
        day.date,
        day.timezone,
        PAGE_SIZE,
        window.before,
      );
      if (this._day !== day) return;
      let oldest = Number.POSITIVE_INFINITY;
      for (const item of items) {
        if (!Number.isFinite(item.start_time)) continue;
        window.items.set(item.id, { ...item, entityId: window.entityId });
        oldest = Math.min(oldest, item.start_time);
      }
      window.before =
        items.length === PAGE_SIZE &&
        Number.isFinite(oldest) &&
        oldest < (window.before ?? Number.POSITIVE_INFINITY)
          ? oldest
          : undefined;
      this.items = day.cameras
        .flatMap(({ items }) => [...items.values()])
        .sort(
          (a, b) =>
            b.start_time - a.start_time ||
            a.entityId.localeCompare(b.entityId) ||
            a.id.localeCompare(b.id),
        );
    } catch {
      if (this._day === day) window.failed = true;
    } finally {
      window.pending = false;
      this._inFlight--;
      this._pump();
      if (this._connected) this._host.requestUpdate();
    }
  }
}
