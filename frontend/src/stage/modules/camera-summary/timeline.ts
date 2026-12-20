import type { SummaryActivity } from "./activity.controller";

const MIN_MARKER_SECONDS = 18 * 60;

export function adjacentDate(date: string, offset: number): string {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

export function timelineMarkers(
  entries: readonly SummaryActivity[],
  start: number,
  end: number,
  now: number,
) {
  const lanes: number[] = [];
  const span = end - start;
  return [...entries].reverse().map((entry) => {
    const timestamp = Math.min(end, Math.max(start, entry.start_time));
    const duration = Math.max(
      0,
      Math.min(end, entry.end_time ?? now) - timestamp,
    );
    const width = Math.min(span, Math.max(duration, MIN_MARKER_SECONDS));
    const position = Math.min(timestamp, end - width);
    let lane = lanes.findIndex((available) => available <= position);
    if (lane === -1) lane = lanes.length;
    lanes[lane] = position + width + 180;
    return {
      entry,
      lane,
      offset: ((position - start) / span) * 100,
      width: (width / span) * 100,
    };
  });
}
