import { html, nothing, render } from "lit";

import {
  resolveNavbar,
  type NavbarDevice,
  type NavbarLink,
  type ResolvedNavbar,
} from "../../api/dashboard-navbar";
import {
  dashboardHost,
  navigateToDashboardView,
} from "../../core/home-assistant-dashboard";
import { dashboardNavbarTokens } from "../../styles/theme-tokens";
import {
  dashboardNavbarStyles,
  navbarAttribute,
  navbarLinksClass,
} from "./dashboard-navbar.styles";

const linksAttribute = `${navbarAttribute}-links`;
const stackedAttribute = `${navbarAttribute}-stacked`;

type DashboardLink = NavbarLink & { readonly show_title: boolean };

// Generated dashboards have no server-side view catalog. Read only the tabs
// that Home Assistant already rendered for the signed-in user.
function linksFromNativeTabs(tabs: Element | null): DashboardLink[] {
  const dashboard = location.pathname.split("/")[1];
  if (!tabs || !dashboard) return [];
  const links: DashboardLink[] = [];
  for (const tab of tabs.querySelectorAll<HTMLElement>(
    "ha-tab-group-tab[data-path]:not(.hide-tab):not([hidden]):not([disabled])",
  )) {
    const segment = tab.dataset.path;
    const title =
      tab.getAttribute("aria-label")?.trim() || tab.textContent?.trim();
    if (!segment || !title) continue;
    const icon =
      tab.querySelector<HTMLElement & { icon?: string }>("ha-icon")?.icon ?? "";
    links.push({
      title,
      icon,
      path: `/${dashboard}/${encodeURIComponent(segment)}`,
      show_title: !tab.classList.contains("icon-only"),
    });
  }
  return links;
}

// The Home Assistant header stays in its own shadow tree so its event
// handlers, menu positioning, edit controls and navigation keep their owners.
class DashboardHeader {
  private readonly _stylesheet = document.createElement("style");
  private readonly _links = document.createElement("div");
  private _root?: HTMLElement;
  private _toolbar?: HTMLElement;
  private _config?: ResolvedNavbar;
  private _location = "";

  public constructor() {
    this._stylesheet.textContent =
      dashboardNavbarTokens.cssText + dashboardNavbarStyles.cssText;
    this._links.className = navbarLinksClass;
  }

  public apply(root?: HTMLElement | null, config?: ResolvedNavbar): void {
    const shadow = root?.shadowRoot;
    const toolbar = shadow?.querySelector<HTMLElement>(".header .toolbar");
    const actions = toolbar?.querySelector(":scope > .action-items");
    if (
      !root ||
      !shadow ||
      !toolbar ||
      !actions ||
      !config ||
      root.hasAttribute("embedded") ||
      toolbar.closest(".edit-mode") ||
      !shadow.querySelector("hui-view-container")
    ) {
      this.clear();
      return;
    }
    const locationKey = location.pathname + location.search + location.hash;
    if (
      this._root === root &&
      this._toolbar === toolbar &&
      this._config === config &&
      this._location === locationKey
    )
      return;

    if (this._root !== root || this._toolbar !== toolbar) this.clear();
    this._root = root;
    this._toolbar = toolbar;
    this._config = config;
    this._location = locationKey;
    if (!this._stylesheet.isConnected) shadow.append(this._stylesheet);
    root.setAttribute(navbarAttribute, config.position);

    const nativeTabs = toolbar.querySelector(":scope > ha-tab-group");
    const available = config.catalog_available
      ? config.automatic_links
      : config.automatic
        ? linksFromNativeTabs(nativeTabs)
        : [];
    const replaceTabs = config.automatic
      ? (config.appearance !== "default" || config.custom_links.length > 0) &&
        (available.length > 0 ||
          (config.catalog_available && config.custom_links.length > 0))
      : config.custom_links.length > 0;
    const customPaths = new Set(config.custom_links.map(({ path }) => path));
    const automatic =
      replaceTabs || (!nativeTabs && available.length > 1)
        ? available.filter(({ path }) => !customPaths.has(path))
        : [];
    const links = [
      ...automatic,
      ...config.custom_links.map((link) => ({ ...link, show_title: true })),
    ];
    root.toggleAttribute(linksAttribute, replaceTabs);
    root.toggleAttribute(
      stackedAttribute,
      config.appearance === "stacked" && links.length > 0,
    );
    if (!links.length) {
      this._links.remove();
      return;
    }

    if (this._links.parentNode !== toolbar) actions.before(this._links);
    render(
      links.map((link) => {
        const target = new URL(link.path, location.origin);
        const active =
          target.pathname === location.pathname &&
          (!target.search || target.search === location.search) &&
          (!target.hash || target.hash === location.hash);
        const icon = link.icon || "mdi:link-variant";
        const useIcon = Boolean(link.icon) || config.appearance !== "default";
        const useTitle =
          config.appearance !== "icon" &&
          (config.appearance === "stacked" || !link.icon || link.show_title);
        return html`
          <a
            href=${link.path}
            title=${link.title}
            aria-label=${link.title}
            aria-current=${active ? "page" : nothing}
            @click=${(event: MouseEvent) => {
              if (
                event.button ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              if (link.path !== locationKey) navigateToDashboardView(link.path);
            }}
          >
            ${useIcon ? html`<ha-icon .icon=${icon} aria-hidden="true"></ha-icon>` : nothing}
            ${useTitle ? html`<span>${link.title}</span>` : nothing}
          </a>
        `;
      }),
      this._links,
    );
  }

  public clear(): void {
    for (const attribute of [
      navbarAttribute,
      linksAttribute,
      stackedAttribute,
    ]) {
      this._root?.removeAttribute(attribute);
    }
    this._links.remove();
    this._stylesheet.remove();
    this._root = undefined;
    this._toolbar = undefined;
    this._config = undefined;
  }
}

export function startDashboardNavbar(device: NavbarDevice): void {
  const host = dashboardHost();
  if (!host) return;

  const header = new DashboardHeader();
  const observers = new Map<Node, MutationObserver>();
  let connection = host.hass?.connection;
  let route = "";
  let revision = 0;
  let config: ResolvedNavbar | undefined;

  const sync = (refresh = false): void => {
    const shell = host.shadowRoot?.querySelector(
      "home-assistant-main",
    )?.shadowRoot;
    const resolver = shell?.querySelector("partial-panel-resolver");
    const panel = (resolver ?? shell)?.querySelector("ha-panel-lovelace");
    const dashboard = panel?.shadowRoot ?? shell;
    const root = dashboard?.querySelector<HTMLElement>("hui-root");
    const nodes = new Set<Node>();
    for (const node of [
      host.shadowRoot,
      shell,
      resolver,
      panel,
      dashboard,
      root?.shadowRoot,
    ]) {
      if (node) nodes.add(node);
    }
    for (const [node, observer] of observers) {
      if (nodes.has(node)) continue;
      observer.disconnect();
      observers.delete(node);
    }
    for (const node of nodes) {
      if (observers.has(node)) continue;
      const observer = new MutationObserver(() => sync());
      observer.observe(node, { childList: true, subtree: true });
      observers.set(node, observer);
    }

    const nextRoute = root ? location.pathname : "";
    const hass = host.hass;
    if (route !== nextRoute || connection !== hass?.connection || refresh) {
      if (route !== nextRoute || connection !== hass?.connection)
        config = undefined;
      route = nextRoute;
      connection = hass?.connection;
      const token = ++revision;
      const [, dashboardPath, view = "", extra] = route.split("/");
      if (hass && dashboardPath && !extra) {
        void Promise.resolve()
          .then(() =>
            resolveNavbar(
              hass,
              decodeURIComponent(dashboardPath),
              decodeURIComponent(view),
              device,
            ),
          )
          .then((result) => {
            if (token !== revision) return;
            config = result ?? undefined;
            sync();
          })
          .catch(() => {
            if (token !== revision) return;
            config = undefined;
            sync();
          });
      }
    }
    header.apply(root, config);
  };

  window.addEventListener("location-changed", () => sync());
  window.addEventListener("popstate", () => sync());
  window.addEventListener("pageshow", () => sync(true));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) sync(true);
  });
  void customElements.whenDefined("ha-panel-lovelace").then(() => sync());
  void customElements.whenDefined("hui-root").then(() => sync());
  sync();
}
