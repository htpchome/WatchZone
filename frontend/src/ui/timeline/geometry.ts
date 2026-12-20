export interface TimelineBounds {
  readonly startTime: number;
  readonly endTime: number;
}

export type TimelineSpan = TimelineBounds;

export interface TimelineMotionSample {
  readonly timestamp: number;
  readonly value: number;
}

export interface TimelineGeometry extends TimelineBounds {
  readonly timestamp: number;
  readonly duration: number;
  readonly height: number;
}

/** The rail follows real elapsed time, including 23/25-hour civil days. */
export function timelineGeometry(
  bounds: TimelineBounds,
  timestamp: number,
  duration: number,
  height: number,
): TimelineGeometry {
  const startTime = Number.isFinite(bounds.startTime) ? bounds.startTime : 0;
  const endTime = Math.max(
    startTime,
    Number.isFinite(bounds.endTime) ? bounds.endTime : startTime,
  );
  return {
    startTime,
    endTime,
    timestamp: clamp(
      Number.isFinite(timestamp) ? timestamp : endTime,
      startTime,
      endTime,
    ),
    duration: Number.isFinite(duration) ? Math.max(1, duration) : 3600,
    height: Number.isFinite(height) ? Math.max(1, height) : 1,
  };
}

export function timelineY(
  timestamp: number,
  geometry: TimelineGeometry,
): number {
  return (
    geometry.height / 2 +
    ((geometry.timestamp - timestamp) / geometry.duration) * geometry.height
  );
}

export function timestampAtY(y: number, geometry: TimelineGeometry): number {
  return clamp(
    geometry.timestamp +
      ((geometry.height / 2 - y) / geometry.height) * geometry.duration,
    geometry.startTime,
    geometry.endTime,
  );
}

export function visibleTimelineBounds(
  geometry: TimelineGeometry,
): TimelineBounds {
  return {
    startTime: Math.max(
      geometry.startTime,
      geometry.timestamp - geometry.duration * 0.6,
    ),
    endTime: Math.min(
      geometry.endTime,
      geometry.timestamp + geometry.duration * 0.6,
    ),
  };
}

const MINUTE_TICK_STEPS = [60, 120, 300, 600, 900, 1800, 3600, 7200];
const TICK_STEPS = [1, 5, 10, 30, ...MINUTE_TICK_STEPS, 21600];

export function timelineTicks(
  geometry: TimelineGeometry,
  divisions = 12,
): readonly number[] {
  const bounds = visibleTimelineBounds(geometry);
  const step =
    TICK_STEPS.find((value) => value >= geometry.duration / divisions) ??
    Math.ceil(geometry.duration / (divisions * 3600)) * 3600;
  return timelineTickValues(
    bounds.startTime,
    bounds.endTime,
    step,
    0,
    divisions + 4,
  );
}

const HORIZONTAL_TICK_STEPS = [...MINUTE_TICK_STEPS, 10800, 21600, 43200];

/** Place time ticks on a civil-day grid and bound them to the visible rail. */
export function horizontalTimelineTicks(
  window: { readonly start: number; readonly end: number },
  divisions: number,
  dayStart: number,
  cutoff: number,
): readonly number[] {
  const minimum = (window.end - window.start) / divisions;
  const step =
    HORIZONTAL_TICK_STEPS.find((candidate) => candidate >= minimum) ??
    HORIZONTAL_TICK_STEPS.at(-1)!;
  return timelineTickValues(
    Math.max(dayStart, window.start),
    Math.min(cutoff, window.end),
    step,
    dayStart,
  );
}

function timelineTickValues(
  start: number,
  end: number,
  step: number,
  origin = 0,
  limit = Infinity,
): readonly number[] {
  const ticks: number[] = [];
  for (
    let timestamp = origin + Math.ceil((start - origin) / step) * step;
    timestamp <= end && ticks.length < limit;
    timestamp += step
  )
    ticks.push(timestamp);
  return ticks;
}

/** Samples are chronological; at most one strongest bar occupies each 4px row. */
export function visibleTimelineMotion(
  samples: readonly TimelineMotionSample[],
  geometry: TimelineGeometry,
): readonly TimelineMotionSample[] {
  const bounds = visibleTimelineBounds(geometry);
  let low = 0;
  let high = samples.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (samples[middle].timestamp < bounds.startTime) low = middle + 1;
    else high = middle;
  }
  const rows = new Map<number, TimelineMotionSample>();
  for (let index = low; index < samples.length; index += 1) {
    const sample = samples[index];
    if (sample.timestamp > bounds.endTime) break;
    if (!Number.isFinite(sample.value) || sample.value <= 0) continue;
    const row = Math.floor(timelineY(sample.timestamp, geometry) / 4);
    const previous = rows.get(row);
    if (!previous || previous.value < sample.value) {
      rows.set(row, {
        timestamp: sample.timestamp,
        value: clamp(sample.value, 0, 1),
      });
    }
  }
  return [...rows.values()];
}

/** Availability is chronological and nonoverlapping after provider normalization. */
export function visibleTimelineSpans(
  spans: readonly TimelineSpan[],
  geometry: TimelineGeometry,
): readonly TimelineSpan[] {
  const bounds = visibleTimelineBounds(geometry);
  let low = 0;
  let high = spans.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (spans[middle].endTime < bounds.startTime) low = middle + 1;
    else high = middle;
  }
  const visible: TimelineSpan[] = [];
  // Dense spans sharing a pixel form one visible availability bar.
  for (let index = low; index < spans.length; index += 1) {
    const span = spans[index];
    if (span.startTime > bounds.endTime) break;
    const previous = visible.at(-1);
    if (
      previous &&
      ((span.startTime - previous.endTime) * geometry.height) /
        geometry.duration <
        1
    ) {
      visible[visible.length - 1] = {
        startTime: previous.startTime,
        endTime: span.endTime,
      };
    } else visible.push(span);
  }
  return visible;
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}
