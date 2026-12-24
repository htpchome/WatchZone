import { html, nothing } from "lit";
import type { DiagnosticRecord } from "../../api/administration";
import {
  homeAssistantLocale,
  type HomeAssistant,
} from "../../core/home-assistant";
import {
  homeAssistantDateTimeFormat,
  homeAssistantHour12,
} from "../../core/date-time";
import type english from "../../locales/administration/en.json";

export function renderDiagnosticLog(
  records: readonly DiagnosticRecord[],
  problemsOnly: boolean,
  hass: HomeAssistant | undefined,
  t: (key: keyof typeof english) => string,
) {
  const visible = records
    .filter(
      (record) =>
        !problemsOnly ||
        ["WARNING", "ERROR", "CRITICAL"].includes(record.level),
    )
    .slice()
    .reverse();
  if (!visible.length)
    return html`<p>
      ${t(records.length ? "administration.noMatchingLogs" : "administration.logEmpty")}
    </p>`;
  const locale = hass ? homeAssistantLocale(hass) : undefined;
  const formatter = homeAssistantDateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: homeAssistantHour12(locale),
  });
  return html`<ol
    class="log-list"
    tabindex="0"
    aria-label=${t("administration.backendLog")}
  >
    ${visible.map(
      (record) =>
        html`<li data-level=${record.level}>
          <div class="log-heading">
            <span class="log-level">${record.level}</span
            ><time datetime=${record.last_occurred}
              >${formatter.format(new Date(record.last_occurred))}</time
            >${record.repeat_count > 1 ? html`<span>×${record.repeat_count}</span>` : nothing}
          </div>
          <p class="log-message">${record.message}</p>
          <small>${record.category} · ${record.code}</small>
        </li>`,
    )}
  </ol>`;
}
