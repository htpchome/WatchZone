import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  ADMINISTRATION_TAG,
  ARCHIVE_FOLDERS_PANEL_TAG,
  CAMERA_GROUPS_PANEL_TAG,
  SWIPE_NAVIGATION_PANEL_TAG,
  DASHBOARD_NAVBAR_PANEL_TAG,
  APP_NAME,
  INTEGRATION_ID,
} from "../../core/constants";
import {
  createHomeAssistantApi,
  type HomeAssistant,
} from "../../core/home-assistant";
import {
  localizeAdditionalCatalog,
  LocalizationController,
} from "../../core/localization";
import { themeTokens } from "../../styles/theme-tokens";
import { tabStyles } from "../../ui/tab.styles";
import { administrationButtonStyles } from "./button.styles";
import english from "../../locales/administration/en.json";
import administrationOverview from "../../locales/integration-settings/en.json";
import { AdministrationController } from "./administration.controller";
import { administrationStyles } from "./administration.styles";

const cameraGroupsPanelTag = unsafeStatic(CAMERA_GROUPS_PANEL_TAG);
const archiveFoldersPanelTag = unsafeStatic(ARCHIVE_FOLDERS_PANEL_TAG);
const swipePanelTag = unsafeStatic(SWIPE_NAVIGATION_PANEL_TAG);
const navbarPanelTag = unsafeStatic(DASHBOARD_NAVBAR_PANEL_TAG);
const administrationEnglish = { ...english, ...administrationOverview };
const sections = {
  cameras: "administration.cameras",
  groups: "administration.groups",
  archive: "archive_folders.title",
  swipe: "administration.swipe",
  navbar: "administration.navbar",
  diagnostics: "administration.diagnostics",
} as const;
type Section = keyof typeof sections;

/** A separate HA panel: no card, Stage, provider, or media-session dependencies. */
export class AdministrationPanel extends LitElement {
  public static properties = {
    hass: { attribute: false },
    panel: { attribute: false },
    route: { attribute: false },
    narrow: { type: Boolean },
    _section: { state: true },
    _groupsLoaded: { state: true },
    _swipe: { state: true },
    _navbar: { state: true },
    _groupsFailed: { state: true },
    _archive: { state: true },
    _renderDiagnosticLog: { state: true },
    _search: { state: true },
    _problemsOnly: { state: true },
  };
  public static styles = [
    themeTokens,
    administrationButtonStyles,
    administrationStyles,
    tabStyles,
  ];
  public hass?: HomeAssistant;
  public panel?: { config?: { entry_id?: string } };
  public route?: { path?: string };
  public narrow = false;
  private _section: Section = "cameras";
  private _swipe: "idle" | "loading" | "ready" | "failed" = "idle";
  private _navbar: "idle" | "loading" | "ready" | "failed" = "idle";
  private _groupsLoaded = false;
  private _groupsFailed = false;
  private _archive: "idle" | "loading" | "ready" | "failed" = "idle";
  private _groupsLoading?: Promise<void>;
  private _search = "";
  private _problemsOnly = false;
  private _renderDiagnosticLog?: typeof import("./diagnostic-log").renderDiagnosticLog;
  private readonly _locale = new LocalizationController(this);
  private readonly _administration = new AdministrationController(this);

  public connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  protected willUpdate(): void {
    this._locale.setLanguage(
      this.hass?.locale?.language ?? this.hass?.language,
    );
    const entryId =
      new URLSearchParams(window.location.search).get("config_entry") ??
      this.panel?.config?.entry_id ??
      "";
    if (this.isConnected) {
      this._administration.setContext(this.hass, entryId);
      this._administration.setPreloadStatusVisible(
        this._section === "diagnostics",
      );
    }
  }

  protected render() {
    const t = localizeAdditionalCatalog(
      administrationEnglish,
      this.hass?.locale?.language ?? this.hass?.language,
    );
    const state = this._administration;
    const busy = state.loading || state.saving;
    return html`
      <header>
        <a
          class="back"
          href=${`/config/integrations/integration/${INTEGRATION_ID}`}
          @click=${(event: MouseEvent) => {
            if (
              event.button ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            history.pushState(
              null,
              "",
              `/config/integrations/integration/${INTEGRATION_ID}`,
            );
            window.dispatchEvent(new Event("location-changed"));
          }}
          >← ${t("administration.back")}</a
        >
        <h1>${APP_NAME}</h1>
        ${state.settings ? html`<span class="version">${state.settings.version}</span>` : nothing}
      </header>
      <main>
        <nav role="tablist" aria-label=${t("administration.title")}>
          ${(Object.keys(sections) as Section[]).map(
            (section) => html`
              <button
                class="wzc-button tab"
                role="tab"
                ?disabled=${busy}
                aria-selected=${this._section === section}
                @click=${() => {
                  this._section = section;
                  if (section === "groups") this._loadGroups();
                  if (section === "archive" && this._archive === "idle")
                    void this._loadArchive();
                  if (section === "swipe" && this._swipe === "idle")
                    void this._loadSwipe();
                  if (section === "navbar" && this._navbar === "idle")
                    void this._loadNavbar();
                  if (section === "diagnostics") {
                    if (!state.settings?.backend_log) void state.refresh(true);
                    if (!this._renderDiagnosticLog)
                      void this._loadDiagnosticLog();
                  }
                }}
              >
                ${t(sections[section])}
              </button>
            `,
          )}
        </nav>
        ${state.failed ? html`<p role="alert">${t("administration.failed")}</p>` : nothing}
        ${busy ? html`<p role="status">${t(state.saving ? "administration.saving" : "administration.loading")}</p>` : nothing}
        ${state.saved ? html`<p role="status">${t("administration.saved")}</p>` : nothing}
        ${
          !state.settings
            ? html`
                ${
                  !busy
                    ? html`<p>${t("administration.unavailable")}</p>
                        <button
                          class="wzc-button"
                          @click=${() => state.refresh()}
                        >
                          ${t("administration.retry")}
                        </button>`
                    : nothing
                }
              `
            : this._section === "groups"
              ? this._renderGroups()
              : this._section === "archive"
                ? this._renderArchive(state.settings.entry_id, t)
                : this._section === "cameras"
                  ? this._renderCameras()
                  : this._section === "diagnostics"
                    ? this._renderDiagnostics()
                    : nothing
        }
        ${
          this._swipe === "ready" && state.settings
            ? staticHtml`
          <${swipePanelTag} ?hidden=${this._section !== "swipe"}
            .api=${this.hass ? createHomeAssistantApi(this.hass) : undefined}
            .localize=${t}
          ></${swipePanelTag}>`
            : nothing
        }
        ${this._section === "swipe" && this._swipe === "loading" ? html`<p role="status">${t("administration.loading")}</p>` : nothing}
        ${
          this._section === "swipe" && this._swipe === "failed"
            ? html`
                <p role="alert">${t("swipe_navigation.loadFailed")}</p>
                <button class="wzc-button" @click=${this._loadSwipe}>
                  ${t("administration.retry")}
                </button>
              `
            : nothing
        }
        ${
          this._navbar === "ready" && state.settings
            ? staticHtml`
          <${navbarPanelTag} ?hidden=${this._section !== "navbar"}
            .hass=${this.hass}
            .api=${this.hass ? createHomeAssistantApi(this.hass) : undefined}
            .localize=${t}
          ></${navbarPanelTag}>`
            : nothing
        }
        ${
          this._section === "navbar" && this._navbar === "loading"
            ? html`<p role="status">${t("administration.loading")}</p>`
            : nothing
        }
        ${
          this._section === "navbar" && this._navbar === "failed"
            ? html`<p role="alert">${t("dashboard_navbar.loadFailed")}</p>
                <button class="wzc-button" @click=${this._loadNavbar}>
                  ${t("administration.retry")}
                </button>`
            : nothing
        }
      </main>
    `;
  }

  private async _loadArchive(): Promise<void> {
    this._archive = "loading";
    try {
      await import("./archive-folders");
      this._archive = "ready";
    } catch {
      this._archive = "failed";
    }
  }

  private _renderArchive(
    entryId: string,
    t: (key: keyof typeof administrationEnglish) => string,
  ) {
    if (this._archive === "ready")
      return staticHtml`
      <${archiveFoldersPanelTag} .hass=${this.hass}
        .entryId=${entryId}></${archiveFoldersPanelTag}>`;
    if (this._archive === "failed")
      return html` <p role="alert">${t("administration.failed")}</p>
        <button class="wzc-button" @click=${this._loadArchive}>
          ${t("administration.retry")}
        </button>`;
    return html`<p role="status">${t("administration.loading")}</p>`;
  }

  private async _loadDiagnosticLog(): Promise<void> {
    try {
      const { renderDiagnosticLog } = await import("./diagnostic-log");
      this._renderDiagnosticLog = renderDiagnosticLog;
    } catch {
      this._renderDiagnosticLog = () =>
        html`<p role="alert">
          ${localizeAdditionalCatalog(administrationEnglish, this.hass?.locale?.language ?? this.hass?.language)("administration.failed")}
        </p>`;
    }
  }

  private async _loadNavbar(): Promise<void> {
    this._navbar = "loading";
    try {
      await import("./dashboard-navbar");
      this._navbar = "ready";
    } catch {
      this._navbar = "failed";
    }
  }

  private async _loadSwipe(): Promise<void> {
    this._swipe = "loading";
    try {
      await import("./swipe-navigation");
      this._swipe = "ready";
    } catch {
      this._swipe = "failed";
    }
  }

  private _loadGroups(): void {
    if (this._groupsLoaded || this._groupsLoading) return;
    this._groupsFailed = false;
    this._groupsLoading = import("./camera-groups")
      .then((module) => module.ensureCameraGroupsPanel())
      .then(() => {
        this._groupsLoaded = true;
      })
      .catch(() => {
        this._groupsFailed = true;
      })
      .finally(() => {
        this._groupsLoading = undefined;
        if (this.isConnected) this.requestUpdate();
      });
  }

  private _renderGroups() {
    const t = localizeAdditionalCatalog(
      administrationEnglish,
      this.hass?.locale?.language ?? this.hass?.language,
    );
    if (this._groupsLoaded)
      return staticHtml`
      <${cameraGroupsPanelTag}
        .hass=${this.hass}
        .api=${this.hass ? createHomeAssistantApi(this.hass) : undefined}
        .localize=${t}
        .active=${true}
      ></${cameraGroupsPanelTag}>`;
    return html`<p role=${this._groupsFailed ? "alert" : "status"}>
        ${t(this._groupsFailed ? "camera_groups.load_failed" : "camera_groups.loading")}
      </p>
      ${this._groupsFailed ? html`<button class="wzc-button" @click=${this._loadGroups}>${t("administration.retry")}</button>` : nothing}`;
  }

  private _renderCameras() {
    const t = localizeAdditionalCatalog(
      administrationEnglish,
      this.hass?.locale?.language ?? this.hass?.language,
    );
    const state = this._administration;
    const busy = state.loading || state.saving;
    const limit = state.settings!.camera_limit;
    const available = Object.values(this.hass?.states ?? {}).filter((entity) =>
      entity.entity_id.startsWith("camera."),
    );
    const ids = [
      ...new Set([
        ...available.map((entity) => entity.entity_id),
        ...state.cameras,
      ]),
    ];
    const search = this._search.toLocaleLowerCase();
    const matching = ids.filter((id) =>
      `${id} ${this.hass?.states[id]?.attributes.friendly_name ?? ""}`
        .toLocaleLowerCase()
        .includes(search),
    );
    return html`
      <section aria-labelledby="camera-heading">
        <h2 id="camera-heading">${t("administration.cameras")}</h2>
        <p>${t("administration.preloadHelp", { limit })}</p>
        <label class="search"
          >${t("administration.search")}<input
            type="search"
            .value=${this._search}
            @input=${(event: Event) => {
              this._search = (event.target as HTMLInputElement).value;
            }}
        /></label>
        <p class="count">
          ${t("administration.selected", { count: state.cameras.length, limit })}
        </p>
        <div
          class="camera-list"
          role="group"
          aria-label=${t("administration.cameras")}
        >
          ${matching.map((id) => {
            const entity = this.hass?.states[id];
            const checked = state.cameras.includes(id);
            return html`<label class="camera-row">
              <input
                type="checkbox"
                .checked=${checked}
                ?disabled=${busy || (!checked && state.cameras.length >= limit)}
                @change=${(event: Event) => state.toggleCamera(id, (event.target as HTMLInputElement).checked)}
              />
              <span
                ><strong>${entity?.attributes.friendly_name ?? id}</strong
                ><small
                  >${id}${!entity ? ` · ${t("administration.entityUnavailable")}` : ""}</small
                ></span
              >
            </label>`;
          })}
          ${!matching.length ? html`<p>${t("administration.noCameras")}</p>` : nothing}
        </div>
        <div class="actions">
          <button
            class="wzc-button primary"
            ?disabled=${busy || !state.camerasChanged}
            @click=${() => state.saveCameras()}
          >
            ${t("administration.save")}
          </button>
        </div>
      </section>
    `;
  }

  private _renderDiagnostics() {
    const t = localizeAdditionalCatalog(
      administrationEnglish,
      this.hass?.locale?.language ?? this.hass?.language,
    );
    const state = this._administration;
    const busy = state.loading || state.saving;
    const log = state.settings?.backend_log;
    return html`
      <section aria-labelledby="diagnostics-heading">
        <h2 id="diagnostics-heading">${t("administration.diagnostics")}</h2>
        <p>${t("administration.logHelp")}</p>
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
          ${state.settings?.preload_status.map((item) => html`<li>${this.hass?.states[item.entity_id]?.attributes.friendly_name ?? item.entity_id}: ${t(item.state === "warm" ? "administration.warm" : item.state === "warming" ? "administration.warming" : item.state === "failed" ? "administration.preloadFailed" : "administration.pending")}</li>`)}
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
                    .checked=${this._problemsOnly}
                    @change=${(event: Event) => {
                      this._problemsOnly = (
                        event.target as HTMLInputElement
                      ).checked;
                    }}
                  />${t("administration.problemsOnly")}</label
                >
                ${this._renderDiagnosticLog?.(log.records, this._problemsOnly, this.hass, t)}
              `
            : nothing
        }
      </section>
    `;
  }
}

if (!customElements.get(ADMINISTRATION_TAG))
  customElements.define(ADMINISTRATION_TAG, AdministrationPanel);
