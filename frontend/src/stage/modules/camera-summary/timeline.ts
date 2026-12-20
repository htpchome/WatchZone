import { clamp } from "../../../ui/timeline/geometry";
import type { SummaryActivity } from "./activity.controller";

const HOUR = 3600;
const ZOOM_WINDOWS = [24 * HOUR, 6 * HOUR, 3 * HOUR, HOUR, 1800, 900] as const;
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
  now?: number,
): TimelineWindow {
  const dayLength = day.end - day.start;
  const length =
    zoom === 0
      ? Math.max(dayLength, 2 * ((now ?? day.start) - day.start))
      : Math.min(dayLength, ZOOM_WINDOWS[zoom]);
  const latest = now === undefined ? day.end - length : now - length / 2;
  // Today always has space to the right of Now, even just after midnight.
  const start = clamp(
    anchor - length * anchorFraction,
    Math.min(day.start, latest),
    latest,
  );
  return { start, end: start + length };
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
  now = window.end,
) {
  const markers: Marker[] = [];
  const tails: Marker[] = [];
  const end = Math.min(now, window.end);
  for (const entry of [...entries].reverse()) {
    if (entry.start_time < window.start || entry.start_time > end) continue;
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
