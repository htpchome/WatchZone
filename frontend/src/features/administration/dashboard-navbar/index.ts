import { html, LitElement, nothing } from "lit";
import { live } from "lit/directives/live.js";
import { guard } from "lit/directives/guard.js";

import {
  fetchNavbarCatalog,
  navbarActionTypes,
  navbarDraft,
  navbarNavigationPath,
  saveNavbar,
  type Navbar,
  type NavbarAction,
  type NavbarAssignment,
  type NavbarCatalog,
  type NavbarDevice,
  type NavbarLink,
  type NavbarPosition,
} from "../../../api/dashboard-navbar";
import { DASHBOARD_NAVBAR_PANEL_TAG } from "../../../core/constants";
import type {
  HomeAssistant,
  HomeAssistantApi,
} from "../../../core/home-assistant";
import type { localizeAdditionalCatalog } from "../../../core/localization";
import { administrationButtonStyles } from "../button.styles";
import { renderRemovalDialog } from "../removal-dialog";
import { removalDialogStyles } from "../removal-dialog.styles";
import { navbarPanelStyles } from "./panel.styles";

const newBar: Navbar = {
  id: "",
  name: "",
  devices: ["phone", "tablet"],
  all_dashboards: false,
  assignments: [],
  position: "bottom",
  keep_top: true,
  automatic: true,
  links: [],
};

const actionSelector = { ui_action: { actions: navbarActionTypes } };
const tapSchema = [
  { name: "tap_action", required: true, selector: actionSelector },
];
const optionalInteractions = ["hold_action", "double_tap_action"] as const;
type OptionalInteraction = (typeof optionalInteractions)[number];
const interactionSchemas = {
  tap_action: tapSchema,
  hold_action: [
    { name: "hold_action", required: true, selector: actionSelector },
  ],
  double_tap_action: [
    { name: "double_tap_action", required: true, selector: actionSelector },
  ],
};
const emptyAction: NavbarAction = { action: "navigate" };

function completeAction(action: NavbarAction): boolean {
  switch (action.action) {
    case "navigate": {
      const path = action.navigation_path ?? "";
      return (
        path.startsWith("/") && !path.startsWith("//") && path.length <= 512
      );
    }
    case "url": {
      const path = action.url_path ?? "";
      try {
        const url = new URL(path);
        return (
          /^https?:\/\//iu.test(path) &&
          !!url.hostname &&
          !url.username &&
          !url.password &&
          !/[\s\\]/u.test(path) &&
          path.length <= 2048
        );
      } catch {
        return false;
      }
    }
    case "perform-action":
      return /^[a-z0-9_]+\.[a-z0-9_]+$/u.test(action.perform_action ?? "");
    case "assist":
    case "none":
      return true;
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function yamlAction(value: unknown): boolean {
  return (
    record(value) &&
    navbarActionTypes.some((action) => action === value.action) &&
    ["navigation_path", "url_path", "perform_action", "pipeline_id"].every(
      (key) => value[key] === undefined || typeof value[key] === "string",
    )
  );
}

function isYamlNavbar(value: unknown): value is Omit<Navbar, "id"> {
  return (
    record(value) &&
    typeof value.name === "string" &&
    (value.position === "top" || value.position === "bottom") &&
    (value.keep_top === undefined || typeof value.keep_top === "boolean") &&
    typeof value.automatic === "boolean" &&
    typeof value.all_dashboards === "boolean" &&
    Array.isArray(value.devices) &&
    value.devices.every(
      (device) => device === "phone" || device === "tablet",
    ) &&
    Array.isArray(value.assignments) &&
    value.assignments.every(
      (assignment: unknown) =>
        record(assignment) &&
        typeof assignment.dashboard === "string" &&
        (assignment.view === null || typeof assignment.view === "string"),
    ) &&
    Array.isArray(value.links) &&
    value.links.every(
      (link: unknown) =>
        record(link) &&
        typeof link.title === "string" &&
        typeof link.icon === "string" &&
        (link.path === undefined || typeof link.path === "string") &&
        (link.show_title === undefined ||
          typeof link.show_title === "boolean") &&
        (["tap_action", ...optionalInteractions] as const).every(
          (key) => link[key] === undefined || yamlAction(link[key]),
        ),
    )
  );
}

class DashboardNavbarPanel extends LitElement {
  public static properties = {
    api: { attribute: false },
    hass: { attribute: false },
    localize: { attribute: false },
    _catalog: { state: true },
    _draft: { state: true },
    _busy: { state: true },
    _message: { state: true },
    _editingLink: { state: true },
    _choosingInteraction: { state: true },
    _yamlDefault: { state: true },
    _yamlError: { state: true },
  };

  public static styles = [
    administrationButtonStyles,
    navbarPanelStyles,
    removalDialogStyles,
  ];
  public api?: HomeAssistantApi;
  public hass?: HomeAssistant;
  public localize!: ReturnType<typeof localizeAdditionalCatalog>;
  private _catalog?: NavbarCatalog;
  private _draft?: Navbar;
  private _identity?: HomeAssistantApi["identity"];
  private _generation = 0;
  private _busy = false;
  private _editingLink?: number;
  private _choosingInteraction = false;
  private _yamlDefault?: Omit<Navbar, "id">;
  private _yamlError?: string;
  private _message?:
    "saved" | "loadFailed" | "saveFailed" | "overlap" | "stale";

  public override disconnectedCallback(): void {
    this._dismissDelete();
    this._generation++;
    this._identity = undefined;
    super.disconnectedCallback();
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  protected override willUpdate(): void {
    if (this.api?.identity === this._identity) return;
    this._identity = this.api?.identity;
    this._generation++;
    this._catalog = undefined;
    this._draft = undefined;
    this._resetEditorMode();
    this._dismissDelete();
    this._message = undefined;
    this._busy = false;
    if (this.api) void this._load();
  }

  protected override render() {
    const t = this.localize;
    return html`
      <section aria-busy=${this._busy}>
        <h2>${t("administration.navbar")}</h2>
        ${
          this._message
            ? html`<p role=${this._message === "saved" ? "status" : "alert"}>
                ${t(`dashboard_navbar.${this._message}`)}
              </p>`
            : nothing
        }
        ${
          this._message === "stale" || this._message === "overlap"
            ? html`<button class="wzc-button" @click=${this._load}>
                ${t("dashboard_navbar.reload")}
              </button>`
            : nothing
        }
        ${
          this._draft && this._catalog
            ? this._renderEditor(this._draft, this._catalog)
            : this._catalog
              ? html` ${
                    this._catalog.bars.length
                      ? html`<ul class="navbar-list" role="list">
                          ${this._catalog.bars.map((bar) => this._renderBar(bar))}
                        </ul>`
                      : html`<p class="description">
                          ${t("dashboard_navbar.empty")}
                        </p>`
                  }
                  <div>
                    <button
                      class="wzc-button primary"
                      @click=${() => this._open(newBar)}
                    >
                      ${t("dashboard_navbar.add")}
                    </button>
                  </div>`
              : this._busy
                ? html`<p role="status">${t("administration.loading")}</p>`
                : html`<button class="wzc-button" @click=${this._load}>
                    ${t("administration.retry")}
                  </button>`
        }
      </section>
    `;
  }

  private _renderBar(bar: Navbar) {
    const t = this.localize;
    const scope = bar.all_dashboards
      ? t("dashboard_navbar.allDashboards")
      : bar.assignments.length === 1
        ? this._assignmentName(bar.assignments[0])
        : t("dashboard_navbar.assignmentCount", {
            count: bar.assignments.length,
          });
    return html`
      <li>
        <button
          class="navbar-row"
          type="button"
          @click=${() => this._open(bar)}
        >
          <span>
            <strong>${bar.name}</strong>
            <small>${scope}</small>
          </span>
          <span class="navbar-meta">
            ${t(`dashboard_navbar.${bar.position}`)} ·
            ${this._deviceNames(bar.devices)}
          </span>
          <span class="chevron" aria-hidden="true"></span>
        </button>
      </li>
    `;
  }

  private _deviceNames(devices: readonly NavbarDevice[]): string {
    return devices
      .map((device) => this.localize(`dashboard_navbar.${device}`))
      .join(" / ");
  }

  private _assignmentName(assignment: NavbarAssignment): string {
    const dashboard = this._catalog?.dashboards.find(
      ({ path }) => path === assignment.dashboard,
    );
    const title = dashboard
      ? this._dashboardTitle(dashboard)
      : assignment.dashboard;
    if (assignment.view === null) return title;
    const view = dashboard?.views.find(({ id }) => id === assignment.view);
    return this.localize("dashboard_navbar.viewScope", {
      dashboard: title,
      view: view?.title ?? assignment.view,
    });
  }

  private _dashboardTitle(
    dashboard: NavbarCatalog["dashboards"][number],
  ): string {
    return (
      (dashboard.built_in &&
        this.hass?.localize?.(`panel.${dashboard.title}`)) ||
      dashboard.title
    );
  }

  private _conflict(draft: Navbar, catalog: NavbarCatalog): string | undefined {
    for (const bar of catalog.bars) {
      if (bar.id === draft.id || bar.position !== draft.position) continue;
      const devices = draft.devices.filter((device) =>
        bar.devices.includes(device),
      );
      if (!devices.length) continue;
      const overlap = draft.all_dashboards
        ? bar.assignments[0]
        : draft.assignments.find(
            (assignment) =>
              bar.all_dashboards ||
              bar.assignments.some(
                (existing) =>
                  existing.dashboard === assignment.dashboard &&
                  (existing.view === null ||
                    assignment.view === null ||
                    existing.view === assignment.view),
              ),
          );
      if (!overlap && !(draft.all_dashboards && bar.all_dashboards)) continue;
      const shared =
        overlap?.view === null && !bar.all_dashboards
          ? (bar.assignments.find(
              (assignment) => assignment.dashboard === overlap.dashboard,
            ) ?? overlap)
          : overlap;
      return this.localize("dashboard_navbar.conflict", {
        name: bar.name,
        position: this.localize(`dashboard_navbar.${bar.position}`),
        devices: this._deviceNames(devices),
        scope: shared
          ? this._assignmentName(shared)
          : this.localize("dashboard_navbar.allDashboards"),
      });
    }
    return undefined;
  }

  private _renderEditor(draft: Navbar, catalog: NavbarCatalog) {
    const t = this.localize;
    const conflict = this._conflict(draft, catalog);
    const canSave =
      !conflict &&
      !this._yamlError &&
      draft.name.trim() &&
      draft.devices.length &&
      (draft.all_dashboards || draft.assignments.length) &&
      (draft.automatic || draft.links.length) &&
      draft.links.every(
        (link) =>
          completeAction(this._tapAction(link)) &&
          optionalInteractions.every(
            (key) => !link[key] || completeAction(link[key]),
          ),
      );
    return html`
      <form
        @submit=${(event: SubmitEvent) => {
          event.preventDefault();
          if (canSave) void this._save(draft);
        }}
      >
        <div class="editor-mode">
          <button
            type="button"
            class="wzc-button"
            ?disabled=${this._busy || !!this._yamlError}
            @click=${this._toggleYaml}
          >
            ${t(this._yamlDefault ? "dashboard_navbar.showVisualEditor" : "dashboard_navbar.showYamlEditor")}
          </button>
        </div>
        ${
          this._yamlDefault
            ? html`
                <ha-yaml-editor
                  .defaultValue=${this._yamlDefault}
                  .requireMapping=${true}
                  .readOnly=${this._busy}
                  .disableFullscreen=${true}
                  @value-changed=${this._onYamlChange}
                  @editor-save=${() => {
                    if (canSave) void this._save(draft);
                  }}
                ></ha-yaml-editor>
                ${this._yamlError ? html`<p class="error" role="alert">${this._yamlError}</p>` : nothing}
                ${conflict ? html`<p class="error" role="alert">${conflict}</p>` : nothing}
              `
            : html`
                <div class="name-field">
                  <label
                    >${t("dashboard_navbar.name")}
                    <input
                      ?disabled=${this._busy}
                      required
                      maxlength="80"
                      .value=${live(draft.name)}
                      @input=${(event: Event) => this._patch({ name: (event.target as HTMLInputElement).value })}
                    />
                  </label>
                </div>
                ${this._renderAssignments(draft, catalog, conflict)}
                ${this._renderAppearance(draft)} ${this._renderLinks(draft)}
              `
        }
        <div class="actions">
          <button
            class="wzc-button primary"
            type="submit"
            ?disabled=${this._busy || !canSave}
          >
            ${t("administration.save")}
          </button>
          <button
            class="wzc-button"
            type="button"
            ?disabled=${this._busy}
            @click=${this._close}
          >
            ${t("dashboard_navbar.cancel")}
          </button>
          ${
            draft.id
              ? html`<button
                  class="wzc-button delete-navbar"
                  type="button"
                  ?disabled=${this._busy}
                  @click=${(event: Event) => this._requestDelete(event.currentTarget as HTMLButtonElement)}
                >
                  ${t("dashboard_navbar.delete")}
                </button>`
              : nothing
          }
        </div>
      </form>
      ${
        draft.id
          ? renderRemovalDialog(t, {
              description: t("dashboard_navbar.confirmDelete"),
              label: t("dashboard_navbar.delete"),
              disabled: this._busy,
              closed: this._onDeleteClosed,
            })
          : nothing
      }
    `;
  }

  private _renderAssignments(
    draft: Navbar,
    catalog: NavbarCatalog,
    conflict?: string,
  ) {
    const t = this.localize;
    return html`
      <fieldset class="settings-group" ?disabled=${this._busy}>
        <legend>${t("dashboard_navbar.assignments")}</legend>
        <div class="device-options">
          ${(["phone", "tablet"] as const).map((device) =>
            this._checkbox(
              t(`dashboard_navbar.${device}`),
              draft.devices.includes(device),
              (checked) => this._setDevice(device, checked),
            ),
          )}
        </div>
        <div
          class="scope-options"
          role="group"
          aria-label=${t("dashboard_navbar.assignments")}
        >
          ${[true, false].map(
            (all) =>
              html` <label class="choice">
                <input
                  type="radio"
                  name="navbar-scope"
                  .checked=${live(draft.all_dashboards === all)}
                  @change=${() => this._patch({ all_dashboards: all })}
                />
                ${t(all ? "dashboard_navbar.allDashboards" : "dashboard_navbar.selectedDashboards")}
              </label>`,
          )}
        </div>
        ${conflict ? html`<p class="conflict" role="alert">${conflict}</p>` : nothing}
        ${
          !draft.all_dashboards
            ? [true, false].map((builtIn) => {
                const dashboards = catalog.dashboards.filter(
                  (dashboard) => (dashboard.built_in === true) === builtIn,
                );
                if (!dashboards.length) return nothing;
                const title = t(
                  builtIn
                    ? "dashboard_navbar.builtIn"
                    : "dashboard_navbar.userCreated",
                );
                return html`<div
                  class="dashboard-section"
                  role="group"
                  aria-label=${title}
                >
                  <h3>${title}</h3>
                  ${dashboards.map((dashboard) => this._renderDashboardAssignment(draft, dashboard))}
                </div>`;
              })
            : nothing
        }
        ${
          !draft.all_dashboards
            ? draft.assignments
                .filter(
                  (assignment) =>
                    !catalog.dashboards.some(
                      (dashboard) =>
                        dashboard.path === assignment.dashboard &&
                        (assignment.view === null ||
                          dashboard.views.some(
                            (view) => view.id === assignment.view,
                          )),
                    ),
                )
                .map((assignment) =>
                  this._checkbox(
                    t("dashboard_navbar.missing", {
                      target: assignment.view ?? assignment.dashboard,
                    }),
                    true,
                    (checked) => this._assign(assignment, checked),
                  ),
                )
            : nothing
        }
      </fieldset>
    `;
  }

  private _renderDashboardAssignment(
    draft: Navbar,
    dashboard: NavbarCatalog["dashboards"][number],
  ) {
    const t = this.localize;
    const whole = draft.assignments.some(
      (a) => a.dashboard === dashboard.path && a.view === null,
    );
    const count = whole
      ? dashboard.views.length || Number(dashboard.single_page === true)
      : draft.assignments.filter((a) => a.dashboard === dashboard.path).length;
    return html`<details>
      <summary>
        ${this._dashboardTitle(dashboard)}${count ? ` (${count})` : ""}
      </summary>
      <div class="dashboard-views">
        ${this._checkbox(
          t("dashboard_navbar.wholeDashboard"),
          whole,
          (checked) =>
            this._assign({ dashboard: dashboard.path, view: null }, checked),
        )}
        ${
          !whole && dashboard.views.length
            ? html`<div class="views">
                ${dashboard.views.map((view) =>
                  this._checkbox(
                    view.title,
                    draft.assignments.some(
                      (a) =>
                        a.dashboard === dashboard.path && a.view === view.id,
                    ),
                    (checked) =>
                      this._assign(
                        {
                          dashboard: dashboard.path,
                          view: view.id,
                        },
                        checked,
                      ),
                  ),
                )}
              </div>`
            : nothing
        }
      </div>
    </details>`;
  }

  private _renderAppearance(draft: Navbar) {
    const t = this.localize;
    return html`
      <fieldset class="settings-group" ?disabled=${this._busy}>
        <legend>${t("dashboard_navbar.appearance")}</legend>
        <div class="name-field">
          <label
            >${t("dashboard_navbar.position")}
            <select
              .value=${live(draft.position)}
              @change=${(event: Event) =>
                this._patch({
                  position: (event.target as HTMLSelectElement)
                    .value as NavbarPosition,
                })}
            >
              <option value="top">${t("dashboard_navbar.top")}</option>
              <option value="bottom">${t("dashboard_navbar.bottom")}</option>
            </select>
          </label>
        </div>
        ${
          draft.position === "bottom"
            ? html`<div>
                ${this._checkbox(
                  t("dashboard_navbar.keepTop"),
                  draft.keep_top === true,
                  (checked) => this._patch({ keep_top: checked }),
                )} <small>${t("dashboard_navbar.keepTopHelp")}</small>
              </div>`
            : html`<small>${t("dashboard_navbar.replaceTopHelp")}</small>`
        }
      </fieldset>
    `;
  }

  private _renderLinks(draft: Navbar) {
    const t = this.localize;
    return html`
      <fieldset class="settings-group" ?disabled=${this._busy}>
        <legend>${t("dashboard_navbar.links")}</legend>
        ${this._checkbox(
          t("dashboard_navbar.automatic"),
          draft.automatic,
          (checked) => this._patch({ automatic: checked }),
        )}
        ${draft.links.map(
          (link, index) =>
            html`<div class="link">
              <button
                class="link-heading"
                type="button"
                aria-expanded=${String(this._editingLink === index)}
                ?disabled=${this._busy}
                @click=${() => {
                  this._choosingInteraction = false;
                  this._editingLink =
                    this._editingLink === index ? undefined : index;
                }}
              >
                <span>
                  <strong
                    >${link.title || this._linkLabel(link) || t("dashboard_navbar.newLink")}</strong
                  >
                  ${this._actionDetail(link) ? html`<small>${this._actionDetail(link)}</small>` : nothing}
                </span>
                ${link.icon ? html`<ha-icon .icon=${link.icon} aria-hidden="true"></ha-icon>` : nothing}
                <span class="chevron" aria-hidden="true"></span>
              </button>
              ${
                this._editingLink === index
                  ? html`
                      <div class="link-edit">
                        ${this._renderInteractions(link, index)}
                        <div class="fields">
                          <label>
                            ${t("dashboard_navbar.link_title")}
                            <input
                              maxlength="80"
                              .value=${live(link.title)}
                              placeholder=${this._linkLabel(link)}
                              @input=${(event: Event) => this._setLink(index, { title: (event.target as HTMLInputElement).value })}
                            />
                          </label>
                          ${this._renderLinkIcon(link, index)}
                        </div>
                        ${
                          link.icon
                            ? this._checkbox(
                                t("dashboard_navbar.showIconAndTitle"),
                                link.show_title === true,
                                (checked) =>
                                  this._setLink(index, { show_title: checked }),
                              )
                            : nothing
                        }
                        <div class="actions">
                          ${
                            draft.links.length > 1
                              ? html`
                                  <button
                                    type="button"
                                    class="wzc-button"
                                    ?disabled=${index === 0}
                                    @click=${() => this._moveLink(index, -1)}
                                  >
                                    ${t("dashboard_navbar.moveUp")}
                                  </button>
                                  <button
                                    type="button"
                                    class="wzc-button"
                                    ?disabled=${index === draft.links.length - 1}
                                    @click=${() => this._moveLink(index, 1)}
                                  >
                                    ${t("dashboard_navbar.moveDown")}
                                  </button>
                                `
                              : nothing
                          }
                          <button
                            type="button"
                            class="wzc-button"
                            @click=${() => {
                              this._editingLink = undefined;
                              this._patch({
                                links: draft.links.filter(
                                  (_, i) => i !== index,
                                ),
                              });
                            }}
                          >
                            ${t("dashboard_navbar.removeLink")}
                          </button>
                        </div>
                      </div>
                    `
                  : nothing
              }
            </div>`,
        )}
        <div>
          <button
            type="button"
            class="wzc-button"
            ?disabled=${draft.links.length >= 40}
            @click=${() => {
              this._choosingInteraction = false;
              this._editingLink = draft.links.length;
              this._patch({
                links: [
                  ...draft.links,
                  { title: "", icon: "", tap_action: emptyAction },
                ],
              });
            }}
          >
            ${t("dashboard_navbar.addLink")}
          </button>
        </div>
      </fieldset>
    `;
  }

  private _tapAction(link: NavbarLink): NavbarAction {
    return (
      link.tap_action ?? { action: "navigate", navigation_path: link.path }
    );
  }

  private _renderInteractions(link: NavbarLink, index: number) {
    const t = this.localize;
    const labels = {
      tap_action: t("dashboard_navbar.tapAction"),
      hold_action: t("dashboard_navbar.holdAction"),
      double_tap_action: t("dashboard_navbar.doubleTapAction"),
    };
    const addable = optionalInteractions.filter((key) => !link[key]);
    const renderAction = (
      key: keyof typeof labels,
      action: NavbarAction,
    ) => html`
      <ha-form
        .hass=${this.hass}
        .data=${{ [key]: action }}
        .schema=${interactionSchemas[key]}
        .disabled=${this._busy}
        .computeLabel=${() => labels[key]}
        @value-changed=${(
          event: CustomEvent<{
            value: Partial<Record<keyof typeof labels, NavbarAction>>;
          }>,
        ) => {
          const next = event.detail.value[key] ?? emptyAction;
          this._setLink(
            index,
            key === "tap_action"
              ? { tap_action: next, path: undefined }
              : { [key]: next },
          );
        }}
      ></ha-form>
    `;
    return html`
      ${renderAction("tap_action", this._tapAction(link))}
      ${optionalInteractions.map((key) => {
        const action = link[key];
        return action
          ? html`
              ${renderAction(key, action)}
              <ha-button
                class="remove-interaction"
                type="button"
                appearance="plain"
                variant="brand"
                size="s"
                aria-label=${t("dashboard_navbar.removeInteraction", { interaction: labels[key] })}
                @click=${() => this._setLink(index, { [key]: undefined })}
              >
                ${t("dashboard_navbar.remove")}
              </ha-button>
            `
          : nothing;
      })}
      ${
        addable.length
          ? html`
              <div class="add-interaction">
                <ha-button
                  type="button"
                  appearance="filled"
                  variant="brand"
                  size="s"
                  aria-expanded=${String(this._choosingInteraction)}
                  @click=${() => {
                    this._choosingInteraction = !this._choosingInteraction;
                  }}
                >
                  <ha-icon icon="mdi:plus" slot="start"></ha-icon>
                  ${t("dashboard_navbar.addInteraction")}
                </ha-button>
                ${
                  this._choosingInteraction
                    ? addable.map(
                        (key: OptionalInteraction) => html`
                          <ha-button
                            type="button"
                            appearance="plain"
                            variant="neutral"
                            size="s"
                            @click=${() => {
                              this._choosingInteraction = false;
                              this._setLink(index, {
                                [key]: { action: "none" },
                              });
                            }}
                          >
                            ${labels[key]}
                          </ha-button>
                        `,
                      )
                    : nothing
                }
              </div>
            `
          : nothing
      }
    `;
  }

  private _actionDetail(link: NavbarLink): string {
    const action = this._tapAction(link);
    switch (action.action) {
      case "navigate":
        return action.navigation_path ?? "";
      case "url":
        return action.url_path ?? "";
      case "perform-action":
        return action.perform_action ?? "";
      case "assist":
      case "none":
        return "";
    }
  }

  private _linkLabel(link: NavbarLink): string {
    const path = navbarNavigationPath(link);
    if (path) return this._destinationName(path);
    if (link.tap_action?.action === "assist")
      return this.localize("dashboard_navbar.assist");
    if (link.tap_action?.action === "none")
      return this.localize("dashboard_navbar.noAction");
    return this._actionDetail(link).slice(0, 80);
  }

  private _renderLinkIcon(link: NavbarLink, index: number) {
    const t = this.localize;
    const defaultIcon = this._destinationIcon(navbarNavigationPath(link));
    const picker = customElements.get("ha-icon-picker");
    const supportsSuggestions = picker && "suggestedIcons" in picker.prototype;
    return html`<div class="link-icon">
      <ha-icon-picker
        .hass=${this.hass}
        .label=${t("dashboard_navbar.link_icon")}
        .value=${live(link.icon)}
        .suggestedIcons=${guard([defaultIcon], () => (defaultIcon ? [defaultIcon] : undefined))}
        .disabled=${this._busy}
        @value-changed=${(event: CustomEvent<{ value?: string }>) =>
          this._setLink(index, { icon: event.detail.value ?? "" })}
      ></ha-icon-picker>
      ${
        defaultIcon && defaultIcon !== link.icon && !supportsSuggestions
          ? html`<button
              class="wzc-button"
              type="button"
              ?disabled=${this._busy}
              @click=${() => this._setLink(index, { icon: defaultIcon })}
            >
              ${t("dashboard_navbar.restoreIcon")}
            </button>`
          : nothing
      }
    </div>`;
  }

  private _checkbox(
    label: string,
    checked: boolean,
    update: (checked: boolean) => void,
  ) {
    return html`<label class="choice"
      ><input
        type="checkbox"
        .checked=${live(checked)}
        @change=${(event: Event) => update((event.target as HTMLInputElement).checked)}
      />${label}</label
    >`;
  }

  private _open(bar: Navbar): void {
    this._draft = bar;
    this._resetEditorMode();
    this._message = undefined;
  }

  private readonly _close = (): void => {
    this._dismissDelete();
    this._draft = undefined;
    this._resetEditorMode();
    this._message = undefined;
  };

  private _requestDelete(button: HTMLButtonElement): void {
    const dialog = this.renderRoot.querySelector("dialog");
    if (!dialog || dialog.open) return;
    dialog.returnValue = "";
    button.focus();
    dialog.showModal();
  }

  private _dismissDelete(): void {
    const dialog = this.renderRoot.querySelector("dialog");
    if (dialog?.open) dialog.close("cancel");
  }

  private readonly _onDeleteClosed = (event: Event): void => {
    const dialog = event.currentTarget as HTMLDialogElement;
    if (dialog.isConnected && !dialog.open && dialog.returnValue === "remove")
      void this._save(null);
  };

  private _patch(change: Partial<Navbar>): void {
    if (this._draft) this._draft = { ...this._draft, ...change };
  }

  private _setDevice(device: NavbarDevice, checked: boolean): void {
    const devices = this._draft?.devices ?? [];
    this._patch({
      devices: checked
        ? [...devices, device]
        : devices.filter((item) => item !== device),
    });
  }

  private _assign(assignment: NavbarAssignment, checked: boolean): void {
    const assignments = (this._draft?.assignments ?? []).filter(
      (item) =>
        item.dashboard !== assignment.dashboard ||
        (item.view !== assignment.view &&
          !(checked && assignment.view === null)),
    );
    if (checked) assignments.push(assignment);
    this._patch({ assignments });
  }

  private _setLink(index: number, change: Partial<NavbarLink>): void {
    const links = this._draft?.links.map((link, i) => {
      if (i !== index) return link;
      const updated = { ...link, ...change };
      const previousPath = navbarNavigationPath(link);
      const nextPath = navbarNavigationPath(updated);
      if (
        nextPath !== previousPath &&
        (!link.icon || link.icon === this._destinationIcon(previousPath))
      )
        updated.icon = this._destinationIcon(nextPath);
      return updated;
    });
    if (links) this._patch({ links });
  }

  private _destinationIcon(path: string): string {
    const pathname = path.split(/[?#]/u, 1)[0].replace(/\/$/u, "");
    const dashboard = this._catalog?.dashboards.find(
      ({ path: dashboardPath }) => pathname.split("/")[1] === dashboardPath,
    );
    return (
      this._catalog?.panel_icons?.[pathname] ??
      dashboard?.views.find((view) => view.path === pathname)?.icon ??
      ""
    );
  }

  private _destinationName(path: string): string {
    if (!path) return "";
    const [pathname] = path.split(/[?#]/u, 1);
    const [, dashboardPath, viewPath] = pathname.replace(/\/$/u, "").split("/");
    const dashboard = this._catalog?.dashboards.find(
      ({ path }) => path === dashboardPath,
    );
    const title = viewPath
      ? dashboard?.views.find((view) => view.path === pathname)?.title
      : dashboard && this._dashboardTitle(dashboard);
    return (
      title ??
      pathname.split("/").filter(Boolean).pop()?.replace(/[-_]+/gu, " ") ??
      path
    ).slice(0, 80);
  }

  private _moveLink(index: number, offset: number): void {
    const links = [...(this._draft?.links ?? [])];
    const [link] = links.splice(index, 1);
    if (!link) return;
    links.splice(index + offset, 0, link);
    this._choosingInteraction = false;
    this._editingLink = index + offset;
    this._patch({ links });
  }

  private _resetEditorMode(): void {
    this._editingLink = undefined;
    this._choosingInteraction = false;
    this._yamlDefault = undefined;
    this._yamlError = undefined;
  }

  private readonly _toggleYaml = (): void => {
    if (!this._draft || this._yamlError) return;
    if (this._yamlDefault) {
      this._yamlDefault = undefined;
      return;
    }
    const draft = navbarDraft(this._draft);
    this._yamlDefault = {
      ...draft,
      links: draft.links.map(({ path, ...link }) => ({
        ...link,
        tap_action: link.tap_action ?? {
          action: "navigate",
          navigation_path: path ?? "",
        },
      })),
    };
  };

  private readonly _onYamlChange = (
    event: CustomEvent<{ value: unknown; isValid: boolean; errorMsg?: string }>,
  ): void => {
    if (!this._draft || this._busy) return;
    const { value, isValid, errorMsg } = event.detail;
    if (!isValid || !isYamlNavbar(value)) {
      this._yamlError =
        errorMsg || this.localize("dashboard_navbar.invalidYaml");
      return;
    }
    this._yamlError = undefined;
    this._draft = { ...value, id: this._draft.id };
    this._editingLink = undefined;
    this._choosingInteraction = false;
  };

  private readonly _load = async (): Promise<void> => {
    if (!this.api || this._busy) return;
    const generation = this._generation;
    this._busy = true;
    try {
      const catalog = await fetchNavbarCatalog(this.api);
      if (generation !== this._generation) return;
      this._catalog = catalog;
      this._message = undefined;
    } catch {
      if (generation === this._generation) this._message = "loadFailed";
    } finally {
      if (generation === this._generation) this._busy = false;
    }
  };

  private async _save(value: Navbar | null): Promise<void> {
    if (!this.api || !this._catalog || !this._draft || this._busy) return;
    const generation = this._generation;
    this._busy = true;
    this._message = undefined;
    try {
      const draft = value
        ? {
            ...value,
            assignments: value.all_dashboards ? [] : value.assignments,
            links: value.links.map((link) => ({
              ...link,
              title: link.title.trim() || this._linkLabel(link),
            })),
          }
        : null;
      const settings = await saveNavbar(
        this.api,
        this._catalog.revision,
        this._draft.id,
        draft,
      );
      if (generation !== this._generation) return;
      this._catalog = { ...this._catalog, ...settings };
      this._close();
      this._message = "saved";
    } catch (error) {
      if (generation !== this._generation) return;
      const code = (error as { code?: string } | undefined)?.code;
      this._message =
        code === "overlap"
          ? "overlap"
          : code === "stale_revision"
            ? "stale"
            : "saveFailed";
    } finally {
      if (generation === this._generation) this._busy = false;
    }
  }
}

if (!customElements.get(DASHBOARD_NAVBAR_PANEL_TAG)) {
  customElements.define(DASHBOARD_NAVBAR_PANEL_TAG, DashboardNavbarPanel);
}
