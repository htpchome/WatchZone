import { listRecordings, type RecordingHour } from "../../../api/recordings";
import {
  homeAssistantDateKey,
  resolvedHomeAssistantTimeZone,
} from "../../../core/date-time";
import type {
  HomeAssistantApi,
  HomeAssistantLocale,
} from "../../../core/home-assistant";
import type { RecordingHistorySnapshot } from "../../../core/recording-history";

/** Civil midnight is found in the configured zone, including 23/25-hour days. */
export function recordingDayStart(
  date: string,
  locale?: HomeAssistantLocale,
): number {
  const anchor = Date.parse(`${date}T00:00:00Z`) / 1000;
  let low = anchor - 36 * 3600;
  let high = anchor + 36 * 3600;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (homeAssistantDateKey(middle, locale) < date) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** At most three retained days of availability, with two bounded adjacent queries. */
export class RecordingAvailabilityWindow {
  private _snapshot?: RecordingHistorySnapshot;
  private _scope = "";
  private _generation = 0;
  private _connected = true;
  private _dates: readonly string[] = [];
  private _wanted: readonly string[] = [];
  private readonly _cache = new Map<string, readonly RecordingHour[]>();
  private readonly _failed = new Set<string>();
  private readonly _inflight = new Set<string>();
  private _boundsKey = "";
  private _retentionStart = 0;

  public constructor(
    private readonly _api: () => HomeAssistantApi | undefined,
    private readonly _changed: () => void,
  ) {}

  public configure(
    snapshot: RecordingHistorySnapshot,
    timestamp?: number,
  ): void {
    const api = this._api();
    const scope = `${snapshot.entityId}:${resolvedHomeAssistantTimeZone(api?.locale)}`;
    if (scope !== this._scope) {
      this._generation += 1;
      this._scope = scope;
      this._cache.clear();
      this._failed.clear();
      this._dates = [];
      this._boundsKey = "";
    }
    this._connected = true;
    this._snapshot = snapshot;
    if (snapshot.availableDates.length || !snapshot.loading)
      this._dates = [...new Set(snapshot.availableDates)].sort();
    if (!snapshot.loading) {
      this._cache.set(
        snapshot.selectedDate,
        snapshot.hours.filter(
          (hour) =>
            !hour.source_entity_id ||
            hour.source_entity_id === snapshot.entityId,
        ),
      );
      this._failed.delete(snapshot.selectedDate);
    }
    this.ensure(timestamp);
  }

  public ensure(timestamp?: number): void {
    const snapshot = this._snapshot;
    if (!snapshot || !this._connected) return;
    const target =
      timestamp === undefined
        ? snapshot.selectedDate
        : homeAssistantDateKey(timestamp, this._api()?.locale);
    const dates = this._dates;
    const previous = dates.filter((date) => date < target).at(-1);
    const next = dates.find((date) => date > target);
    this._wanted = [previous, target, next].filter(
      (date): date is string => date !== undefined,
    );
    if (
      dates.length &&
      !dates.includes(target) &&
      target !== snapshot.selectedDate
    )
      this._cache.set(target, []);
    for (const date of this._cache.keys())
      if (!this._wanted.includes(date)) this._cache.delete(date);
    for (const date of this._failed)
      if (!this._wanted.includes(date)) this._failed.delete(date);
    this._pump();
  }

  public hours(): readonly RecordingHour[] {
    return [
      ...new Map(
        [...this._cache.values()].flatMap((hours) =>
          hours.map((hour) => [hour.id, hour] as const),
        ),
      ).values(),
    ].sort((left, right) => left.start_time - right.start_time);
  }

  public hasDay(date: string): boolean {
    return this._cache.has(date);
  }

  public bounds(): { start: number; end: number; liveAvailable: boolean } {
    const snapshot = this._snapshot;
    const locale = this._api()?.locale;
    const now = Date.now() / 1000;
    const today = homeAssistantDateKey(now, locale);
    const dates = this._dates.length
      ? this._dates
      : [snapshot?.selectedDate ?? today];
    const first = dates[0]!;
    const key = `${this._scope}:${first}`;
    if (key !== this._boundsKey) {
      this._boundsKey = key;
      this._retentionStart = recordingDayStart(first, locale);
    }
    return { start: this._retentionStart, end: now, liveAvailable: true };
  }

  public disconnect(): void {
    this._connected = false;
    this._generation += 1;
    this._cache.clear();
    this._wanted = [];
  }

  private _pump(): void {
    const api = this._api(),
      snapshot = this._snapshot;
    if (!api || !snapshot || !this._connected) return;
    for (const date of this._wanted) {
      if (this._inflight.size >= 2) return;
      const key = `${this._scope}:${date}`;
      if (
        !this._dates.includes(date) ||
        this._cache.has(date) ||
        this._failed.has(date) ||
        this._inflight.has(key) ||
        date === snapshot.selectedDate
      )
        continue;
      const generation = this._generation;
      this._inflight.add(key);
      void listRecordings(api, snapshot.entityId, {
        selectedDate: date,
        timezone: resolvedHomeAssistantTimeZone(api.locale),
      })
        .then((window) => {
          if (
            this._connected &&
            generation === this._generation &&
            this._wanted.includes(date) &&
            !(this._snapshot?.selectedDate === date && !this._snapshot.loading)
          ) {
            this._cache.set(
              date,
              window.hours.filter(
                (hour) =>
                  !hour.source_entity_id ||
                  hour.source_entity_id === snapshot.entityId,
              ),
            );
            this._changed();
          }
        })
        .catch(() => {
          if (
            this._connected &&
            generation === this._generation &&
            this._wanted.includes(date)
          ) {
            this._failed.add(date);
            this._changed();
          }
        })
        .finally(() => {
          this._inflight.delete(key);
          this._pump();
        });
    }
  }
}
