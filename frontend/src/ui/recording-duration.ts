import type { HomeAssistantLocale } from "../core/home-assistant";
import type { LocalizeFunction } from "../core/localization";
import { homeAssistantNumberFormat } from "../core/number-format";

/** Shared localized duration for hourly recordings and history activity rows. */
export function formatRecordingDuration(
  seconds: number,
  locale: HomeAssistantLocale | undefined,
  localize: LocalizeFunction,
): string {
  const whole = Math.max(0, Math.round(seconds));
  const format = homeAssistantNumberFormat(locale, {
    maximumFractionDigits: 0,
  });
  return localize("recordings.duration", {
    minutes: format.format(Math.floor(whole / 60)),
    seconds: format.format(whole % 60),
  });
}
