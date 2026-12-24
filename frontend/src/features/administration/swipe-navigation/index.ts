import { html, LitElement } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  fetchSwipeCatalog,
  saveSwipeSelection,
  type SwipeCatalog,
  type SwipeDashboard,
  type SwipeSelection,
} from "../../../api/swipe-navigation";
import {
  ACCORDION_ITEM_TAG,
  ACCORDION_TAG,
  APP_NAME,
  SWIPE_NAVIGATION_PANEL_TAG,
} from "../../../core/constants";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import type { localizeAdditionalCatalog } from "../../../core/localization";
import "../../../ui/accordion";
import { administrationButtonStyles } from "../button.styles";
import { panelStyles } from "./panel.styles";

const accordion = unsafeStatic(ACCORDION_TAG);
const accordionItem = unsafeStatic(ACCORDION_ITEM_TAG);
const emptySelection: SwipeSelection = { enabled: false, view_ids: [] };

class SwipeNavigationPanel extends LitElement {
  public static properties = {
    api: { attribute: false },
    localize: { attribute: false },
    _catalog: { state: true },
    _busy: { state: true },
    _message: { state: true },
  };
  public static styles = [administrationButtonStyles, panelStyles];

  public api?: HomeAssistantApi;
  public localize!: ReturnType<typeof localizeAdditionalCatalog>;
  private _catalog?: SwipeCatalog;
  private _busy = false;
  private _message?: "saved" | "loadFailed" | "saveFailed";
  private readonly _drafts = new Map<string, SwipeSelection>();
  private _identity?: HomeAssistantApi["identity"];
  private _generation = 0;

  public override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  public override disconnectedCallback(): void {
    this._generation++;
    this._identity = undefined;
    super.disconnectedCallback();
  }

  protected override willUpdate(): void {
    if (this.api?.identity === this._identity) return;
    this._generation++;
    this._identity = this.api?.identity;
    this._catalog = undefined;
    this._busy = false;
    this._message = undefined;
    this._drafts.clear();
    void this._load();
  }

  protected override render() {
    const t = this.localize;
    const catalog = this._catalog;
    return html`
      <section aria-labelledby="swipe-heading" aria-busy=${this._busy}>
        <h2 id="swipe-heading">${t("administration.swipe")}</h2>
        <p class="guidance">${t("swipe_navigation.help")}</p>
        ${
          this._message
            ? html`<p role=${this._message === "saved" ? "status" : "alert"}>
                ${t(`swipe_navigation.${this._message}`)}
              </p>`
            : ""
        }
        ${
          !catalog
            ? this._busy
              ? html`<p role="status">${t("administration.loading")}</p>`
              : html`<button class="wzc-button" @click=${this._load}>
                  ${t("administration.retry")}
                </button>`
            : staticHtml`
            <${accordion}>
              ${repeat(
                catalog.dashboards,
                (dashboard) => dashboard.dashboard_path,
                (dashboard) => this._renderDashboard(dashboard),
              )}
            </${accordion}>
            ${catalog.dashboards.length ? "" : html`<p>${t("swipe_navigation.empty")}</p>`}
            ${Object.keys(catalog.missing_dashboards).map(
              (path) =>
                html` <p>
                  ${t("swipe_navigation.missing", { path })}
                  <button
                    class="wzc-button"
                    ?disabled=${this._busy}
                    @click=${() => this._save(path, emptySelection)}
                  >
                    ${t("swipe_navigation.clear")}
                  </button>
                </p>`,
            )}
          `
        }
      </section>
    `;
  }

  private _renderDashboard(dashboard: SwipeDashboard) {
    const t = this.localize;
    const path = dashboard.dashboard_path;
    const draft = this._drafts.get(path) ?? dashboard;
    const unavailableViews = draft.view_ids.filter(
      (id) => !dashboard.views.some((view) => view.id === id),
    );
    return staticHtml`
      <${accordionItem} .heading=${dashboard.title} .itemKey=${path}
        .summaryText=${t(draft.enabled ? "swipe_navigation.on" : "swipe_navigation.off")}>
        <fieldset ?disabled=${this._busy} aria-label=${dashboard.title}>
          <label>
            <input type="checkbox" .checked=${draft.enabled}
              ?disabled=${!dashboard.available && !draft.enabled}
              @change=${(event: Event) =>
                this._edit(dashboard, {
                  ...draft,
                  enabled: (event.target as HTMLInputElement).checked,
                })} />
            ${t("swipe_navigation.enable")}
          </label>
          <label>
            <input type="checkbox" .checked=${draft.mouse_swipe === true}
              ?disabled=${!draft.enabled || !dashboard.available}
              @change=${(event: Event) =>
                this._edit(dashboard, {
                  ...draft,
                  mouse_swipe: (event.target as HTMLInputElement).checked,
                })} />
            ${t("swipe_navigation.mouse")}
          </label>
          <label>
            ${t("swipe_navigation.transition")}
            <select
              .value=${live(draft.transition ?? "instant")}
              ?disabled=${!draft.enabled || !dashboard.available}
              @change=${(event: Event) => {
                const value = (event.target as HTMLSelectElement).value;
                this._edit(dashboard, {
                  ...draft,
                  transition:
                    value === "fade" || value === "slide" ? value : "instant",
                });
              }}
            >
              <option value="instant">${t("swipe_navigation.instant")}</option>
              <option value="fade">${t("swipe_navigation.fade")}</option>
              <option value="slide">${t("swipe_navigation.slide")}</option>
            </select>
          </label>
          ${
            dashboard.available
              ? html`${dashboard.views.map((view) => this._renderView(dashboard, draft, view))}
                ${dashboard.views.length ? "" : html`<p>${t("swipe_navigation.noViews")}</p>`}`
              : html`<p>${t("swipe_navigation.unavailable")}</p>`
          }
          ${
            unavailableViews.length
              ? html` <p>
                    ${t("swipe_navigation.unavailableViews", { count: unavailableViews.length })}
                  </p>
                  <button
                    class="wzc-button"
                    @click=${() =>
                      this._edit(dashboard, {
                        ...draft,
                        view_ids: draft.view_ids.filter(
                          (id) => !unavailableViews.includes(id),
                        ),
                        excluded_preview_view_ids:
                          draft.excluded_preview_view_ids?.filter(
                            (id) => !unavailableViews.includes(id),
                          ),
                      })}
                  >
                    ${t("swipe_navigation.clear")}
                  </button>`
              : ""
          }
          <button class="wzc-button primary"
            ?disabled=${!this._drafts.has(path)}
            @click=${() => this._save(path, draft)}>${t("administration.save")}</button>
        </fieldset>
      </${accordionItem}>
    `;
  }

  private _renderView(
    dashboard: SwipeDashboard,
    draft: SwipeSelection,
    view: SwipeDashboard["views"][number],
  ) {
    const t = this.localize;
    const { id, title } = view;
    const viewTitle = view.subview
      ? t("swipe_navigation.subview", { title })
      : title;
    const selected = draft.view_ids.includes(id);
    const excluded = draft.excluded_preview_view_ids ?? [];
    return html`
      <div class="view">
        <label>
          <input
            type="checkbox"
            .checked=${selected}
            @change=${(event: Event) => {
              const checked = (event.target as HTMLInputElement).checked;
              this._edit(dashboard, {
                ...draft,
                view_ids: checked
                  ? [...draft.view_ids, id]
                  : draft.view_ids.filter((item) => item !== id),
                excluded_preview_view_ids: checked
                  ? excluded
                  : excluded.filter((item) => item !== id),
              });
            }}
          />
          <span
            >${viewTitle}
            ${view.has_camera_optics ? html`<small>${APP_NAME}</small>` : ""}
          </span>
        </label>
        ${
          view.has_preview
            ? html` <label class="preview-option">
                <input
                  type="checkbox"
                  aria-label=${t("swipe_navigation.previewForView", { app: APP_NAME, title: viewTitle })}
                  .checked=${selected && !excluded.includes(id)}
                  ?disabled=${!selected}
                  @change=${(event: Event) =>
                    this._edit(dashboard, {
                      ...draft,
                      excluded_preview_view_ids: (
                        event.target as HTMLInputElement
                      ).checked
                        ? excluded.filter((item) => item !== id)
                        : [...excluded, id],
                    })}
                />
                ${t("swipe_navigation.includePreview", { app: APP_NAME })}
              </label>`
            : ""
        }
      </div>
    `;
  }

  private _edit(dashboard: SwipeDashboard, selection: SwipeSelection): void {
    const path = dashboard.dashboard_path;
    const excluded = selection.excluded_preview_view_ids ?? [];
    const savedExcluded = dashboard.excluded_preview_view_ids ?? [];
    const changed =
      excluded.length !== savedExcluded.length ||
      excluded.some((id) => !savedExcluded.includes(id)) ||
      selection.enabled !== dashboard.enabled ||
      (selection.mouse_swipe ?? false) !== (dashboard.mouse_swipe ?? false) ||
      (selection.transition ?? "instant") !==
        (dashboard.transition ?? "instant") ||
      selection.view_ids.length !== dashboard.view_ids.length ||
      selection.view_ids.some((id) => !dashboard.view_ids.includes(id));
    if (changed) this._drafts.set(path, selection);
    else this._drafts.delete(path);
    this._message = undefined;
    this.requestUpdate();
  }

  private readonly _load = async (): Promise<void> => {
    await this._request("loadFailed", async (api, generation) => {
      const catalog = await fetchSwipeCatalog(api);
      if (generation === this._generation) this._catalog = catalog;
    });
  };

  private async _save(path: string, selection: SwipeSelection): Promise<void> {
    await this._request("saveFailed", async (api, generation) => {
      await saveSwipeSelection(api, path, selection);
      if (generation !== this._generation || !this._catalog) return;
      const missing = { ...this._catalog.missing_dashboards };
      delete missing[path];
      this._catalog = {
        dashboards: this._catalog.dashboards.map((dashboard) =>
          dashboard.dashboard_path === path
            ? { ...dashboard, ...selection }
            : dashboard,
        ),
        missing_dashboards: missing,
      };
      this._drafts.delete(path);
      this._message = "saved";
    });
  }

  private async _request(
    failure: "loadFailed" | "saveFailed",
    work: (api: HomeAssistantApi, generation: number) => Promise<void>,
  ): Promise<void> {
    if (this._busy || !this.api) return;
    const generation = this._generation;
    this._busy = true;
    this._message = undefined;
    try {
      await work(this.api, generation);
    } catch {
      if (generation === this._generation) this._message = failure;
    } finally {
      if (generation === this._generation) this._busy = false;
    }
  }
}

if (!customElements.get(SWIPE_NAVIGATION_PANEL_TAG)) {
  customElements.define(SWIPE_NAVIGATION_PANEL_TAG, SwipeNavigationPanel);
}
