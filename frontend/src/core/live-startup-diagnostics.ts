import type { LiveStartupTimingSnapshot } from "./live-startup-timing";

type LiveStartupTimingReader = () => LiveStartupTimingSnapshot[];

let readTimings: LiveStartupTimingReader = () => [];

/** Keeps the public diagnostics entry light until live media is first requested. */
export function getLiveStartupTimings(): LiveStartupTimingSnapshot[] {
  return readTimings();
}

export function registerLiveStartupTimingReader(
  reader: LiveStartupTimingReader,
): void {
  readTimings = reader;
}
