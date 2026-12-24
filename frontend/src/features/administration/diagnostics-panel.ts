import { html, nothing } from "lit";
import { INTEGRATION_ID } from "../../core/constants";
import type { DiagnosticRecord } from "../../api/administration";
import {
  homeAssistantLocale,
  type HomeAssistant,
} from "../../core/home-assistant";
import {
  homeAssistantDateTimeFormat,
  homeAssistantHour12,
} from "../../core/date-time";
import type { TranslationParameters } from "../../core/localization";
import type english from "../../locales/administration/en.json";
import type administrationOverview from "../../locales/integration-settings/en.json";
import type { AdministrationController } from "./administration.controller";

function renderDiagnosticLog(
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

export function renderDiagnostics(
  state: AdministrationController,
  hass: HomeAssistant | undefined,
  t: (
    key: keyof typeof english | keyof typeof administrationOverview,
    parameters?: TranslationParameters,
  ) => string,
  problemsOnly: boolean,
  setProblemsOnly: (enabled: boolean) => void,
) {
  const busy = state.loading || state.saving;
  const log = state.settings?.backend_log;
  return html`
    <section aria-labelledby="diagnostics-heading">
      <h2 id="diagnostics-heading">${t("administration.diagnostics")}</h2>
      <p class="guidance">${t("administration.logHelp")}</p>
      <label class="logging"
        ><input
          type="checkbox"
          .checked=${state.logging}
          ?disabled=${busy}
          @change=${(event: Event) => state.setLogging((event.target as HTMLInputElement).checked)}
        />${t("administration.enableLog")}</label
      >
      <div class="actions">
        <button
          class="wzc-button primary"
          ?disabled=${busy || state.logging === state.settings?.diagnostic_logging}
          @click=${() => state.saveLogging()}
        >
          ${t("administration.save")}
        </button>
        <button
          class="wzc-button"
          ?disabled=${busy}
          @click=${() => state.refresh(true)}
        >
          ${t("administration.refresh")}
        </button>
        ${state.diagnosticsUrl ? html`<a class="wzc-button" href=${state.diagnosticsUrl} download=${`${INTEGRATION_ID}-diagnostics.json`}>${t("administration.download")}</a>` : nothing}
      </div>
      <h3>${t("administration.webrtcCandidates")}</h3>
      <p id="webrtc-candidates-help">
        ${t("administration.webrtcCandidatesHelp")}
      </p>
      <div class="actions">
        <textarea
          class="webrtc-candidates"
          rows="3"
          spellcheck="false"
          autocapitalize="off"
          aria-label=${t("administration.webrtcCandidates")}
          aria-describedby=${state.invalidWebrtcCandidates ? "webrtc-candidates-help webrtc-candidates-error" : "webrtc-candidates-help"}
          aria-invalid=${state.invalidWebrtcCandidates ? "true" : "false"}
          .value=${state.webrtcCandidateText}
          ?disabled=${busy}
          @input=${(event: Event) => state.setWebrtcCandidateText((event.target as HTMLTextAreaElement).value)}
        ></textarea>
        <button
          class="wzc-button primary"
          ?disabled=${busy || !state.webrtcCandidatesChanged}
          @click=${() => state.saveWebrtcCandidates()}
        >
          ${t("administration.saveWebrtcCandidates")}
        </button>
      </div>
      ${state.invalidWebrtcCandidates ? html`<p id="webrtc-candidates-error" role="alert">${t("administration.invalidWebrtcCandidates")}</p>` : nothing}
      <h3>${t("administration.preloadStatus")}</h3>
      <ul>
        ${state.settings?.preload_status.map((item) => html`<li>${hass?.states[item.entity_id]?.attributes.friendly_name ?? item.entity_id}: ${t(item.state === "warm" ? "administration.warm" : item.state === "warming" ? "administration.warming" : item.state === "failed" ? "administration.preloadFailed" : "administration.pending")}</li>`)}
      </ul>
      ${!state.settings?.preload_status.length ? html`<p>${t("administration.nonePreloaded")}</p>` : nothing}
      ${
        log
          ? html`
              <h3>${t("administration.backendLog")}</h3>
              <p>
                ${t(log.enabled ? "administration.logEnabled" : "administration.logDisabled")}
              </p>
              <p>
                ${t("administration.logLimits", { count: log.records.length, limit: log.record_limit, bytes: log.estimated_bytes, byteLimit: log.estimated_byte_limit })}
              </p>
              <p>
                ${t("administration.logDropped", { evicted: log.evicted_records, limited: log.rate_limited_events })}
              </p>
              <label class="logging"
                ><input
                  type="checkbox"
                  .checked=${problemsOnly}
                  @change=${(event: Event) => setProblemsOnly((event.target as HTMLInputElement).checked)}
                />${t("administration.problemsOnly")}</label
              >
              ${renderDiagnosticLog(log.records, problemsOnly, hass, t)}
            `
          : nothing
      }
    </section>
  `;
}
