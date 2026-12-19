import {
  fetchNavbarLayouts,
  type NavbarDevice,
  type NavbarLink,
  type ResolvedNavbar,
} from "../../api/dashboard-navbar";
import {
  dashboardHost,
  navigateToDashboardView,
} from "../../core/home-assistant-dashboard";
import type { HomeAssistantMessage } from "../../core/home-assistant";
import { dashboardNavbarTokens } from "../../styles/theme-tokens";
import {
  dashboardNavbarStyles,
  navbarAttribute,
  navbarLinksClass,
} from "./dashboard-navbar.styles";

const linksAttribute = `${navbarAttribute}-links`;
const pendingAttribute = `${navbarAttribute}-pending`;
const stackedAttribute = `${navbarAttribute}-stacked`;

type DashboardLink = NavbarLink & { readonly show_title: boolean };

function dashboardView(root?: HTMLElement | null): Element | null | undefined {
  return (
    root?.shadowRoot?.querySelector("hui-view-container") ??
    root?.querySelector("hui-view-container")
  );
}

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
  private readonly _links = document.createElement("nav");
  private readonly _strip = document.createElement("div");
  private readonly _previous: HTMLButtonElement;
  private readonly _next: HTMLButtonElement;
  private readonly _resize = new ResizeObserver(() => this._updateOverflow());
  private _root?: HTMLElement;
  private _toolbar?: HTMLElement;
  private _config?: ResolvedNavbar;
  private _renderedLinks = "";

  public constructor(
    private readonly _localize: (key: "previous" | "next") => string,
  ) {
    this._stylesheet.textContent =
      dashboardNavbarTokens().cssText + dashboardNavbarStyles.cssText;
    this._links.className = navbarLinksClass;
    this._previous = this._scrollButton(-1);
    this._next = this._scrollButton(1);
    this._links.append(this._strip, this._previous, this._next);
    this._strip.addEventListener("scroll", () => this._updateOverflow(), {
      passive: true,
    });
  }

  private _scrollButton(direction: -1 | 1): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.hidden = true;
    button.addEventListener("click", () => {
      const distance = Math.max(
        this._strip.clientWidth - button.offsetWidth,
        48,
      );
      this._strip.scrollLeft += (this._isRtl() ? -1 : 1) * direction * distance;
    });
    return button;
  }

  private _isRtl(): boolean {
    return getComputedStyle(this._strip).direction === "rtl";
  }

  private _updateOverflow(): void {
    const offset = Math.max(
      0,
      this._strip.scrollLeft * (this._isRtl() ? -1 : 1),
    );
    this._previous.hidden = offset < 1;
    this._next.hidden =
      this._strip.scrollWidth - this._strip.clientWidth - offset < 1;
  }

  public apply(
    root?: HTMLElement | null,
    config?: ResolvedNavbar,
    pending = false,
  ): void {
    const shadow = root?.shadowRoot;
    const toolbar = shadow?.querySelector<HTMLElement>(
      ".header .toolbar, .top-app-bar .row",
    );
    const actions = toolbar?.querySelector(
      ":scope > .action-items, :scope > #actions",
    );
    const view = dashboardView(root);
    const nestedView = view?.querySelector("hui-view") as
      (Element & { lovelace?: { editMode?: boolean } }) | undefined;
    if (
      !root ||
      !shadow ||
      !toolbar ||
      !actions ||
      (!config && !pending) ||
      root.hasAttribute("embedded") ||
      toolbar.closest(".edit-mode") ||
      !view ||
      nestedView?.lovelace?.editMode
    ) {
      this.clear();
      return;
    }
    if (this._root !== root || this._toolbar !== toolbar) this.clear();
    this._root = root;
    this._toolbar = toolbar;
    if (!this._stylesheet.isConnected) shadow.append(this._stylesheet);
    root.toggleAttribute(pendingAttribute, pending);
    if (!config) return;
    const locationKey = location.pathname + location.search + location.hash;
    const addBottom = config.position === "bottom" && config.keep_top === true;

    if (
      !addBottom &&
      toolbar.querySelector(
        'ha-icon-button-arrow-prev[slot="navigationIcon"], #navigation ha-icon-button-arrow-prev',
      )
    ) {
      root.setAttribute(navbarAttribute, config.position);
      root.removeAttribute(linksAttribute);
      root.removeAttribute(stackedAttribute);
      this._detachLinks();
      return;
    }
    const nativeTabs = toolbar.querySelector(":scope > ha-tab-group");
    const nativeLinks =
      config.automatic && !config.catalog_available
        ? linksFromNativeTabs(nativeTabs)
        : [];
    const available = nativeLinks.length ? nativeLinks : config.automatic_links;
    const replaceTabs =
      !addBottom &&
      (config.automatic
        ? (config.appearance !== "default" || config.custom_links.length > 0) &&
          (available.length > 0 ||
            (config.catalog_available && config.custom_links.length > 0))
        : config.custom_links.length > 0);
    const customPaths = new Set(config.custom_links.map(({ path }) => path));
    const automatic =
      addBottom || replaceTabs || (!nativeTabs && available.length > 1)
        ? available.filter(({ path }) => !customPaths.has(path))
        : [];
    const links = [
      ...automatic,
      ...config.custom_links.map((link) => ({ ...link, show_title: true })),
    ];
    if (addBottom && !links.length) root.removeAttribute(navbarAttribute);
    else
      root.setAttribute(
        navbarAttribute,
        addBottom ? "bottom-added" : config.position,
      );
    root.toggleAttribute(linksAttribute, replaceTabs);
    root.toggleAttribute(
      stackedAttribute,
      config.appearance === "stacked" && links.length > 0,
    );
    if (!links.length) {
      this._detachLinks();
      return;
    }

    const selected = nativeTabs?.querySelector<HTMLElement>(
      "ha-tab-group-tab[active]",
    )?.dataset.path;
    const activePath =
      selected === undefined
        ? location.pathname
        : `/${location.pathname.split("/")[1]}/${encodeURIComponent(selected)}`;
    if (this._links.parentNode !== (addBottom ? shadow : toolbar)) {
      this._previous.setAttribute("aria-label", this._localize("previous"));
      this._next.setAttribute("aria-label", this._localize("next"));
      if (addBottom) shadow.append(this._links);
      else actions.before(this._links);
      this._resize.observe(this._strip);
    }
    const renderKey = JSON.stringify([locationKey, activePath, links]);
    if (this._config === config && this._renderedLinks === renderKey) return;
    this._config = config;
    this._renderedLinks = renderKey;
    this._strip.replaceChildren(
      ...links.map((link) => this._createLink(link, config, activePath)),
    );
    this._updateOverflow();
  }

  private _createLink(
    link: DashboardLink,
    config: ResolvedNavbar,
    activePath: string,
  ): HTMLAnchorElement {
    const anchor = document.createElement("a");
    anchor.href = link.path;
    anchor.title = link.title;
    anchor.setAttribute("aria-label", link.title);
    if (
      (anchor.pathname === location.pathname ||
        anchor.pathname === activePath) &&
      (!anchor.search || anchor.search === location.search) &&
      (!anchor.hash || anchor.hash === location.hash)
    ) {
      anchor.setAttribute("aria-current", "page");
    }
    if (link.icon) {
      const icon = document.createElement("ha-icon") as HTMLElement & {
        icon: string;
      };
      icon.icon = link.icon;
      icon.setAttribute("aria-hidden", "true");
      anchor.append(icon);
    }
    if (
      !link.icon ||
      config.appearance === "stacked" ||
      (config.appearance === "default" && link.show_title)
    ) {
      const label = document.createElement("span");
      label.textContent = link.title;
      anchor.append(label);
    }
    anchor.addEventListener("click", (event) => {
      if (
        event.button ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      if (anchor.href !== location.href) navigateToDashboardView(link.path);
    });
    return anchor;
  }

  private _detachLinks(): void {
    this._resize.disconnect();
    this._links.remove();
    this._renderedLinks = "";
  }

  public clear(): void {
    for (const attribute of [
      navbarAttribute,
      linksAttribute,
      stackedAttribute,
      pendingAttribute,
    ]) {
      this._root?.removeAttribute(attribute);
    }
    this._detachLinks();
    this._stylesheet.remove();
    this._root = undefined;
    this._toolbar = undefined;
    this._config = undefined;
  }
}

interface BootstrapConnection {
  sendMessagePromise<T>(message: HomeAssistantMessage): Promise<T>;
}

function dashboardRoot(host: NonNullable<ReturnType<typeof dashboardHost>>) {
  const shell = host.shadowRoot?.querySelector(
    "home-assistant-main",
  )?.shadowRoot;
  const resolver = shell?.querySelector("partial-panel-resolver");
  const dashboard = dashboardRoute()?.dashboard;
  const panelContainer = resolver ?? shell;
  const panel =
    (dashboard &&
      panelContainer?.querySelector(CSS.escape(`ha-panel-${dashboard}`))) ||
    panelContainer?.querySelector("ha-panel-lovelace");
  const panelContent = panel?.shadowRoot ?? shell;
  // HA's single-page panels render their view directly inside a fixed app bar.
  const root = panelContent?.querySelector<HTMLElement>(
    "hui-root, ha-top-app-bar-fixed:has(hui-view-container)",
  );
  return { shell, resolver, panel, dashboard: panelContent, root };
}

function dashboardRoute(): { dashboard: string; view: string } | undefined {
  const [, dashboard, view = "", extra] = location.pathname.split("/");
  if (!dashboard || (extra !== undefined && extra !== "")) return undefined;
  try {
    return {
      dashboard: decodeURIComponent(dashboard),
      view: decodeURIComponent(view),
    };
  } catch {
    return undefined;
  }
}

export function startDashboardNavbar(device: NavbarDevice): void {
  const observers = new Map<Node, MutationObserver>();
  const layouts = new Map<string, readonly ResolvedNavbar[]>();
  const loading = new Set<string>();
  let host = dashboardHost();
  let dashboardShown = Boolean(host && dashboardView(dashboardRoot(host).root));
  let bootstrap: BootstrapConnection | undefined;
  let pathname = location.pathname;
  let viewRoot: HTMLElement | null | undefined;
  let committed = dashboardShown;
  let selection: ResolvedNavbar | undefined;
  let firstPaint = 0;
  let startupTimeout = 0;
  const header = new DashboardHeader((key) => {
    const hass = host?.hass as
      { localize?: (key: string) => string } | undefined;
    return (
      hass?.localize?.(`ui.common.${key}`) ||
      (key === "previous" ? "Previous" : "Next")
    );
  });

  const load = (dashboard: string): void => {
    const hass = host?.hass;
    const send =
      bootstrap?.sendMessagePromise.bind(bootstrap) ?? hass?.callWS.bind(hass);
    if (!send || layouts.has(dashboard) || loading.has(dashboard)) return;
    loading.add(dashboard);
    void fetchNavbarLayouts(send, dashboard, device)
      .then((result) => layouts.set(dashboard, result))
      .catch(() => layouts.set(dashboard, []))
      .finally(() => {
        loading.delete(dashboard);
        sync();
      });
  };

  const sync = (): void => {
    host ??= dashboardHost();
    const route = dashboardRoute();
    const tree = host ? dashboardRoot(host) : undefined;
    const root = tree?.root;
    const nodes = new Set<Node>();
    for (const node of [
      host ? host.shadowRoot : document.documentElement,
      tree?.shell,
      tree?.resolver,
      tree?.panel,
      tree?.dashboard,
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
      const observer = new MutationObserver(sync);
      observer.observe(node, { childList: true, subtree: true });
      observers.set(node, observer);
    }

    if (pathname !== location.pathname || root !== viewRoot) {
      const sameLocation = pathname === location.pathname;
      const firstRoot = !viewRoot && sameLocation;
      pathname = location.pathname;
      viewRoot = root;
      committed = firstRoot && dashboardShown;
      selection = undefined;
      window.clearTimeout(startupTimeout);
      startupTimeout = 0;
      cancelAnimationFrame(firstPaint);
      firstPaint = 0;
    }
    if (route) load(route.dashboard);
    const view = dashboardView(root);
    if (!view || !route) {
      header.clear();
      return;
    }
    if (committed) {
      header.apply(root, selection);
      return;
    }

    const available = layouts.get(route.dashboard);
    selection = available?.find(
      ({ views }) => views === null || views.includes(route.view),
    );
    const pending =
      !dashboardShown &&
      available === undefined &&
      loading.has(route.dashboard);
    header.apply(root, selection, pending);
    if (pending) {
      // Hold only the first, still-unpainted dashboard, with a bounded wait.
      // A late reply must never move a navbar on a dashboard already on screen.
      startupTimeout ||= window.setTimeout(() => {
        committed = dashboardShown = true;
        header.apply(root);
      }, 500);
      return;
    }
    window.clearTimeout(startupTimeout);
    startupTimeout = 0;
    firstPaint ||= requestAnimationFrame(() => {
      firstPaint = 0;
      committed = dashboardShown = true;
    });
  };

  const connection = (
    window as Window & {
      hassConnection?: Promise<{ conn: BootstrapConnection }>;
    }
  ).hassConnection;
  void connection
    ?.then(({ conn }) => {
      bootstrap = conn;
      sync();
    })
    .catch(() => undefined);

  window.addEventListener("location-changed", sync);
  window.addEventListener("popstate", sync);
  void customElements.whenDefined("home-assistant-main").then(sync);
  void customElements.whenDefined("ha-panel-lovelace").then(sync);
  void customElements.whenDefined("hui-root").then(sync);
  void customElements.whenDefined("ha-top-app-bar-fixed").then(sync);
  sync();
}
