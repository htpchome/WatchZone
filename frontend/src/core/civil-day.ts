import { homeAssistantDateKey } from "./date-time";
import type { HomeAssistantLocale } from "./home-assistant";

/** Civil midnight is found in the configured zone, including 23/25-hour days. */
export function homeAssistantDayStart(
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
