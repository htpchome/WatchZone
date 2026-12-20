import type { SummaryActivity } from "./activity.controller";

const HOUR = 3600;
const ZOOM_WINDOWS = [24 * HOUR, 6 * HOUR, 3 * HOUR, HOUR, 1800, 900] as const;
const TICK_INTERVALS = [
  60,
  120,
  300,
  600,
  900,
  1800,
  HOUR,
  2 * HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
];
const PIN_SPACING = 48;
const PIN_GUTTER = 36;
export const DEFAULT_ZOOM = 3;
export const MAX_ZOOM = ZOOM_WINDOWS.length - 1;

export interface TimelineWindow {
  readonly start: number;
  readonly end: number;
}

export function timelineWindow(
  day: TimelineWindow,
  zoom: number,
  anchor: number,
  anchorFraction = 0.5,
): TimelineWindow {
  const length =
    zoom === 0
      ? day.end - day.start
      : Math.min(day.end - day.start, ZOOM_WINDOWS[zoom]);
  const start = Math.max(
    day.start,
    Math.min(day.end - length, anchor - length * anchorFraction),
  );
  return { start, end: start + length };
}

export function ticksForWindow(
  window: TimelineWindow,
  width: number,
  dayStart: number,
): readonly number[] {
  const span = window.end - window.start;
  const minimum = span / Math.max(2, timelineTrackWidth(width) / 66);
  const interval =
    TICK_INTERVALS.find((candidate) => candidate >= minimum) ??
    TICK_INTERVALS.at(-1)!;
  const first =
    dayStart + Math.ceil((window.start - dayStart) / interval) * interval;
  return Array.from(
    { length: Math.max(0, Math.floor((window.end - first) / interval) + 1) },
    (_, index) => first + index * interval,
  );
}

export function timelinePosition(
  timestamp: number,
  window: TimelineWindow,
  width: number,
): number {
  return (
    PIN_GUTTER +
    ((timestamp - window.start) / (window.end - window.start)) *
      timelineTrackWidth(width)
  );
}

export function timelineTrackWidth(width: number): number {
  return Math.max(1, width - 2 * PIN_GUTTER);
}

interface Marker {
  readonly entries: SummaryActivity[];
  readonly position: number;
  readonly lane: number;
  readonly standalone: boolean;
}

export const isPersonLabel = (label: string): boolean =>
  /^person(?:$|[-_ ])/iu.test(label);

/** Keep alerts, people and custom tags individually selectable at every scale. */
export function timelineMarkers(
  entries: readonly SummaryActivity[],
  window: TimelineWindow,
  width: number,
) {
  const markers: Marker[] = [];
  const tails: Marker[] = [];
  for (const entry of [...entries].reverse()) {
    if (entry.start_time < window.start || entry.start_time > window.end)
      continue;
    const position = timelinePosition(entry.start_time, window, width);
    const standalone =
      entry.classification === "alert" ||
      entry.sub_labels.length > 0 ||
      entry.labels.some(isPersonLabel);
    const available = tails.findIndex(
      (marker) => position - marker.position >= PIN_SPACING,
    );
    const lane = available < 0 ? tails.length : available;
    if (!standalone && lane >= 2) {
      const cluster = tails.find(
        (marker) =>
          !marker.standalone && position - marker.position < PIN_SPACING,
      );
      if (cluster) {
        cluster.entries.push(entry);
        continue;
      }
    }
    const marker = { entries: [entry], position, lane, standalone };
    tails[lane] = marker;
    markers.push(marker);
  }
  return { markers, lanes: Math.max(2, tails.length) };
}
