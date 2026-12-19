import { html, LitElement, nothing } from "lit";
import { live } from "lit/directives/live.js";

import {
  fetchNavbarCatalog,
  saveNavbar,
  type Navbar,
  type NavbarAppearance,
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
import { navbarPanelStyles } from "./panel.styles";

const newBar: Navbar = {
  id: "",
  name: "",
  devices: ["phone", "tablet"],
  all_dashboards: false,
  assignments: [],
  position: "bottom",
  appearance: "default",
  automatic: true,
  links: [],
};

class DashboardNavbarPanel extends LitElement {
  public static properties = {
    api: { attribute: false },
    hass: { attribute: false },
    localize: { attribute: false },
    _catalog: { state: true },
    _draft: { state: true },
    _busy: { state: true },
    _message: { state: true },
    _confirmDelete: { state: true },
    _editingLink: { state: true },
  };

  public static styles = [administrationButtonStyles, navbarPanelStyles];
  public api?: HomeAssistantApi;
  public hass?: HomeAssistant;
  public localize!: ReturnType<typeof localizeAdditionalCatalog>;
  private _catalog?: NavbarCatalog;
  private _draft?: Navbar;
  private _identity?: HomeAssistantApi["identity"];
  private _generation = 0;
  private _busy = false;
  private _confirmDelete = false;
  private _editingLink?: number;
  private _message?:
    "saved" | "loadFailed" | "saveFailed" | "overlap" | "stale";

  public override disconnectedCallback(): void {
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
    this._editingLink = undefined;
    this._confirmDelete = false;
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
    const title = dashboard?.title ?? assignment.dashboard;
    if (assignment.view === null) return title;
    const view = dashboard?.views.find(({ id }) => id === assignment.view);
    return this.localize("dashboard_navbar.viewScope", {
      dashboard: title,
      view: view?.title ?? assignment.view,
    });
  }

  private _conflict(draft: Navbar, catalog: NavbarCatalog): string | undefined {
    for (const bar of catalog.bars) {
      if (bar.id === draft.id) continue;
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
      draft.name.trim() &&
      draft.devices.length &&
      (draft.all_dashboards || draft.assignments.length) &&
      (draft.automatic || draft.links.length) &&
      draft.links.every(
        ({ path }) =>
          path.startsWith("/") && !path.startsWith("//") && path.length <= 512,
      );
    return html`
      <form
        @submit=${(event: SubmitEvent) => {
          event.preventDefault();
          if (canSave) void this._save(draft);
        }}
      >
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
                  @click=${() => {
                    this._confirmDelete = true;
                  }}
                >
                  ${t("dashboard_navbar.delete")}
                </button>`
              : nothing
          }
        </div>
        ${
          this._confirmDelete
            ? html`<div class="actions">
                <span>${t("dashboard_navbar.confirmDelete")}</span>
                <button
                  class="wzc-button danger"
                  type="button"
                  ?disabled=${this._busy}
                  @click=${() => this._save(null)}
                >
                  ${t("dashboard_navbar.delete")}
                </button>
                <button
                  class="wzc-button"
                  type="button"
                  ?disabled=${this._busy}
                  @click=${() => {
                    this._confirmDelete = false;
                  }}
                >
                  ${t("dashboard_navbar.cancel")}
                </button>
              </div>`
            : nothing
        }
      </form>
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
            ? catalog.dashboards.map((dashboard) => {
                const whole = draft.assignments.some(
                  (a) => a.dashboard === dashboard.path && a.view === null,
                );
                const count = draft.assignments.filter(
                  (a) => a.dashboard === dashboard.path,
                ).length;
                return html`<details>
                  <summary>
                    ${dashboard.title}${count ? ` (${count})` : ""}
                  </summary>
                  <div class="views">
                    ${this._checkbox(
                      t("dashboard_navbar.wholeDashboard"),
                      whole,
                      (checked) =>
                        this._assign(
                          { dashboard: dashboard.path, view: null },
                          checked,
                        ),
                    )}
                    ${
                      !whole
                        ? dashboard.views.map((view) =>
                            this._checkbox(
                              view.title,
                              draft.assignments.some(
                                (a) =>
                                  a.dashboard === dashboard.path &&
                                  a.view === view.id,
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
                          )
                        : nothing
                    }
                  </div>
                </details>`;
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

  private _renderAppearance(draft: Navbar) {
    const t = this.localize;
    return html`
      <fieldset class="settings-group" ?disabled=${this._busy}>
        <legend>${t("dashboard_navbar.appearance")}</legend>
        <div class="fields">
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
          <label
            >${t("dashboard_navbar.layout")}
            <select
              .value=${live(draft.appearance)}
              @change=${(event: Event) =>
                this._patch({
                  appearance: (event.target as HTMLSelectElement)
                    .value as NavbarAppearance,
                })}
            >
              <option value="default">${t("dashboard_navbar.default")}</option>
              <option value="stacked">${t("dashboard_navbar.stacked")}</option>
              <option value="icon">${t("dashboard_navbar.iconOnly")}</option>
            </select>
          </label>
        </div>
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
                  this._editingLink =
                    this._editingLink === index ? undefined : index;
                }}
              >
                <span>
                  <strong
                    >${link.title || this._destinationName(link.path) || t("dashboard_navbar.newLink")}</strong
                  >
                  ${link.path ? html`<small>${link.path}</small>` : nothing}
                </span>
                ${link.icon ? html`<ha-icon .icon=${link.icon} aria-hidden="true"></ha-icon>` : nothing}
                <span class="chevron" aria-hidden="true"></span>
              </button>
              ${
                this._editingLink === index
                  ? html`
                      <div class="link-edit">
                        <ha-navigation-picker
                          .hass=${this.hass}
                          .label=${t("dashboard_navbar.link_path")}
                          .value=${live(link.path)}
                          .disabled=${this._busy}
                          .required=${true}
                          @value-changed=${(
                            event: CustomEvent<{ value?: string }>,
                          ) =>
                            this._setLink(
                              index,
                              "path",
                              event.detail.value ?? "",
                            )}
                        ></ha-navigation-picker>
                        <div class="fields">
                          <label>
                            ${t("dashboard_navbar.link_title")}
                            <input
                              maxlength="80"
                              .value=${live(link.title)}
                              placeholder=${this._destinationName(link.path)}
                              @input=${(event: Event) => this._setLink(index, "title", (event.target as HTMLInputElement).value)}
                            />
                          </label>
                          <ha-icon-picker
                            .hass=${this.hass}
                            .label=${t("dashboard_navbar.link_icon")}
                            .value=${live(link.icon)}
                            .disabled=${this._busy}
                            @value-changed=${(
                              event: CustomEvent<{ value?: string }>,
                            ) =>
                              this._setLink(
                                index,
                                "icon",
                                event.detail.value ?? "",
                              )}
                          ></ha-icon-picker>
                        </div>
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
              this._editingLink = draft.links.length;
              this._patch({
                links: [...draft.links, { title: "", path: "", icon: "" }],
              });
            }}
          >
            ${t("dashboard_navbar.addLink")}
          </button>
        </div>
      </fieldset>
    `;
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
    this._editingLink = undefined;
    this._message = undefined;
    this._confirmDelete = false;
  }

  private readonly _close = (): void => {
    this._draft = undefined;
    this._editingLink = undefined;
    this._message = undefined;
    this._confirmDelete = false;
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

  private _setLink(index: number, key: keyof NavbarLink, value: string): void {
    const links = this._draft?.links.map((link, i) =>
      i === index ? { ...link, [key]: value } : link,
    );
    if (links) this._patch({ links });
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
      : dashboard?.title;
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
    this._editingLink = index + offset;
    this._patch({ links });
  }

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
              title: link.title.trim() || this._destinationName(link.path),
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
