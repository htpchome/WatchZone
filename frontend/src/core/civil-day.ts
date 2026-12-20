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

/** Step a civil date without depending on the browser time zone or day length. */
export function adjacentDate(date: string, offset: number): string {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}
