import {
  fetchNavbarLayouts,
  navbarNavigationPath,
  type NavbarAction,
  type NavbarDevice,
  type NavbarLink,
  type ResolvedNavbar,
} from "../../api/dashboard-navbar";
import {
  dispatchHomeAssistantAction,
  type HomeAssistantActionGesture,
} from "../../core/home-assistant-actions";
import {
  dashboardHost,
  navigateToDashboardView,
} from "../../core/home-assistant-dashboard";
import type { HomeAssistantMessage } from "../../core/home-assistant";
import { dashboardNavbarTokens } from "../../styles/theme-tokens";
import {
  dashboardNavbarStyles,
  navbarAttribute,
  navbarHoldAttribute,
  navbarDoubleTapAttribute,
  navbarLinksClass,
} from "./dashboard-navbar.styles";

const HOLD_DELAY_MS = 500;
const DOUBLE_TAP_DELAY_MS = 250;
const HOLD_DRAG_THRESHOLD = 10;

const linksAttribute = `${navbarAttribute}-links`;
const pendingAttribute = `${navbarAttribute}-pending`;
const stackedAttribute = `${navbarAttribute}-stacked`;
const footerAttribute = `${navbarAttribute}-footer`;
const footerStackedAttribute = `${navbarAttribute}-footer-stacked`;
const positionAttribute = `${navbarAttribute}-position`;

interface NavbarSelection {
  top?: ResolvedNavbar;
  bottom?: ResolvedNavbar;
}

function dashboardView(root?: HTMLElement | null): Element | null | undefined {
  return (
    root?.shadowRoot?.querySelector("hui-view-container") ??
    root?.querySelector("hui-view-container")
  );
}

// Generated dashboards have no server-side view catalog. Read only the tabs
// that Home Assistant already rendered for the signed-in user.
function linksFromNativeTabs(tabs: Element | null): NavbarLink[] {
  const dashboard = location.pathname.split("/")[1];
  if (!tabs || !dashboard) return [];
  const links: NavbarLink[] = [];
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
      show_title: tab.classList.contains("icon-and-title"),
    });
  }
  return links;
}

function activeLinkIndex(
  links: readonly NavbarLink[],
  config: ResolvedNavbar,
  nativeTabs: Element | null,
): number {
  const route = dashboardRoute();
  const pathname = location.pathname.replace(/\/$/u, "");
  let alias = route && config.view_aliases?.[route.view];
  // For generated views, the native tab can resolve an implicit route.
  if (
    !alias &&
    !config.catalog_available &&
    route &&
    /^\d*$/u.test(route.view)
  ) {
    const nativePath = nativeTabs?.querySelector<HTMLElement>(
      "ha-tab-group-tab[active]",
    )?.dataset.path;
    if (nativePath !== undefined)
      alias = `/${encodeURIComponent(route.dashboard)}/${encodeURIComponent(nativePath)}`;
  }
  let bestScore = -1;
  let active = -1;
  for (const [index, link] of links.entries()) {
    const path = navbarNavigationPath(link);
    if (!path) continue;
    const url = new URL(path, location.href);
    const linkPath = url.pathname.replace(/\/$/u, "");
    if (linkPath !== pathname && linkPath !== alias) continue;
    if (
      (url.search && url.search !== location.search) ||
      (url.hash && url.hash !== location.hash)
    )
      continue;
    const score =
      (linkPath === pathname ? 4 : 0) +
      Number(!!url.search) +
      Number(!!url.hash);
    if (score <= bestScore) continue;
    active = index;
    bestScore = score;
  }
  return active;
}

function barLinks(
  config: ResolvedNavbar,
  nativeTabs: Element | null,
  separate: boolean,
) {
  const nativeLinks =
    config.automatic && !config.catalog_available
      ? linksFromNativeTabs(nativeTabs)
      : [];
  const available = nativeLinks.length ? nativeLinks : config.automatic_links;
  const customPaths = new Set(config.custom_links.map(navbarNavigationPath));
  const links = [
    ...available.filter((link) => !customPaths.has(navbarNavigationPath(link))),
    ...config.custom_links,
  ];
  return {
    replaceTabs: !separate && links.length > 0,
    links,
  };
}

function isStacked(link: NavbarLink): boolean {
  return !!link.icon && link.show_title === true;
}

function runNavbarAction(
  item: HTMLElement,
  action: NavbarAction,
  gesture: HomeAssistantActionGesture,
): void {
  if (action.action === "url") {
    if (action.url_path)
      window.open(action.url_path, "_blank", "noopener,noreferrer");
  } else {
    dispatchHomeAssistantAction(item, action, undefined, gesture);
  }
}

class NavbarLinks {
  private readonly _links = document.createElement("nav");
  private readonly _strip = document.createElement("div");
  private readonly _previous: HTMLButtonElement;
  private readonly _next: HTMLButtonElement;
  private readonly _resize = new ResizeObserver(() => this._updateOverflow());
  private _config?: ResolvedNavbar;
  private _renderedLinks = "";
  private readonly _pendingTaps = new Map<HTMLElement, number>();

  public constructor(
    private readonly _localize: (key: "previous" | "next") => string,
  ) {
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

  public render(
    links: readonly NavbarLink[],
    config: ResolvedNavbar,
    nativeTabs: Element | null,
    target: ShadowRoot | HTMLElement,
    before?: Element,
  ): void {
    if (!links.length) {
      this.clear();
      return;
    }
    if (this._links.parentNode !== target) {
      this._previous.setAttribute("aria-label", this._localize("previous"));
      this._next.setAttribute("aria-label", this._localize("next"));
      target.insertBefore(this._links, before ?? null);
      this._resize.observe(this._strip);
    }
    this._links.setAttribute(positionAttribute, config.position);
    const selected = activeLinkIndex(links, config, nativeTabs);
    const renderKey = JSON.stringify([selected, links]);
    if (this._config === config && this._renderedLinks === renderKey) return;
    this._config = config;
    this._renderedLinks = renderKey;
    this._cancelTaps();
    this._strip.replaceChildren(
      ...links.map((link, index) => this._createLink(link, index === selected)),
    );
    this._updateOverflow();
  }

  private _createLink(link: NavbarLink, active: boolean): HTMLElement {
    const path = navbarNavigationPath(link);
    const external =
      link.tap_action?.action === "url" && link.tap_action.url_path;
    const href = path || external;
    const item = href
      ? document.createElement("a")
      : document.createElement("button");
    if (item instanceof HTMLAnchorElement && href) {
      item.href = href;
      if (external) {
        item.target = "_blank";
        item.rel = "noopener noreferrer";
      }
      if (link.hold_action || link.double_tap_action) item.draggable = false;
    } else if (item instanceof HTMLButtonElement) item.type = "button";
    item.title = link.title;
    item.setAttribute("aria-label", link.title);
    item.toggleAttribute(stackedAttribute, isStacked(link));
    if (active) item.setAttribute("aria-current", "page");
    if (link.icon) {
      const icon = document.createElement("ha-icon") as HTMLElement & {
        icon: string;
      };
      icon.icon = link.icon;
      icon.setAttribute("aria-hidden", "true");
      item.append(icon);
    }
    if (!link.icon || link.show_title) {
      const label = document.createElement("span");
      label.textContent = link.title;
      item.append(label);
    }
    const isAction = (action?: NavbarAction): action is NavbarAction =>
      !!action && action.action !== "none";
    const hold = isAction(link.hold_action) ? link.hold_action : undefined;
    const doubleTap = isAction(link.double_tap_action)
      ? link.double_tap_action
      : undefined;
    const cancelTap = () => {
      window.clearTimeout(this._pendingTaps.get(item));
      this._pendingTaps.delete(item);
    };
    const tap = () => {
      if (path) {
        if (new URL(path, location.href).href !== location.href)
          navigateToDashboardView(path);
      } else if (isAction(link.tap_action)) {
        runNavbarAction(item, link.tap_action, "tap");
      }
    };
    if (hold)
      this._bindHold(item, () => {
        cancelTap();
        runNavbarAction(item, hold, "hold");
      });
    if (doubleTap) {
      item.setAttribute(navbarDoubleTapAttribute, "");
      item.addEventListener("keydown", (event) => {
        if (
          !(event instanceof KeyboardEvent) ||
          event.key !== " " ||
          !event.shiftKey
        )
          return;
        event.preventDefault();
        if (!event.repeat) {
          cancelTap();
          runNavbarAction(item, doubleTap, "double_tap");
        }
      });
      item.setAttribute(
        "aria-keyshortcuts",
        hold ? "Shift+Enter Shift+Space" : "Shift+Space",
      );
    }
    item.addEventListener("click", (event) => {
      if (
        !(event instanceof MouseEvent) ||
        event.button ||
        (href &&
          (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey))
      )
        return;
      if (external && (!doubleTap || event.detail === 0)) return;
      event.preventDefault();
      if (!doubleTap || event.detail === 0) {
        cancelTap();
        tap();
      } else if (this._pendingTaps.has(item)) {
        cancelTap();
        runNavbarAction(item, doubleTap, "double_tap");
      } else {
        this._pendingTaps.set(
          item,
          window.setTimeout(() => {
            this._pendingTaps.delete(item);
            tap();
          }, DOUBLE_TAP_DELAY_MS),
        );
      }
    });
    return item;
  }

  private _bindHold(item: HTMLElement, run: () => void): void {
    let start: PointerEvent | undefined;
    let suppressClick = false;
    item.setAttribute(navbarHoldAttribute, "");
    item.setAttribute("aria-keyshortcuts", "Shift+Enter");
    item.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      start = event;
      suppressClick = false;
    });
    item.addEventListener("pointermove", (event) => {
      if (event.pointerId !== start?.pointerId) return;
      if (
        Math.hypot(
          event.clientX - start.clientX,
          event.clientY - start.clientY,
        ) >= HOLD_DRAG_THRESHOLD
      ) {
        start = undefined;
        suppressClick = true;
      }
    });
    item.addEventListener("pointercancel", () => {
      start = undefined;
    });
    item.addEventListener("pointerleave", () => {
      start = undefined;
    });
    item.addEventListener("pointerup", (event) => {
      if (event.pointerId !== start?.pointerId) return;
      const elapsed = event.timeStamp - start.timeStamp;
      start = undefined;
      if (elapsed < HOLD_DELAY_MS) return;
      suppressClick = true;
      run();
    });
    item.addEventListener("contextmenu", (event) => {
      if (start?.pointerType === "touch" || suppressClick)
        event.preventDefault();
    });
    item.addEventListener(
      "click",
      (event) => {
        if (!suppressClick || event.detail === 0) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        suppressClick = false;
      },
      { capture: true },
    );
    item.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || !event.shiftKey) return;
      event.preventDefault();
      if (!event.repeat) run();
    });
  }

  private _cancelTaps(): void {
    for (const timer of this._pendingTaps.values()) window.clearTimeout(timer);
    this._pendingTaps.clear();
  }

  public clear(): void {
    this._cancelTaps();
    this._resize.disconnect();
    this._links.remove();
    this._config = undefined;
    this._renderedLinks = "";
  }
}

// Keep the native controls in their own shadow tree and give each bar its own strip.
class DashboardHeader {
  private readonly _stylesheet = document.createElement("style");
  private readonly _main: NavbarLinks;
  private readonly _footer: NavbarLinks;
  private _root?: HTMLElement;
  private _toolbar?: HTMLElement;

  public constructor(localize: (key: "previous" | "next") => string) {
    this._stylesheet.textContent =
      dashboardNavbarTokens().cssText + dashboardNavbarStyles.cssText;
    this._main = new NavbarLinks(localize);
    this._footer = new NavbarLinks(localize);
  }

  public apply(
    root?: HTMLElement | null,
    { top, bottom }: NavbarSelection = {},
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
      (!top && !bottom && !pending) ||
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

    const separate = top || bottom?.keep_top;
    const main = top ?? (separate ? undefined : bottom);
    const footer = separate ? bottom : undefined;
    const nativeTabs = toolbar.querySelector(":scope > ha-tab-group");
    const isSubview = toolbar.querySelector(
      'ha-icon-button-arrow-prev[slot="navigationIcon"], #navigation ha-icon-button-arrow-prev',
    );
    const primary =
      main && !isSubview ? barLinks(main, nativeTabs, false) : undefined;
    const secondary = footer ? barLinks(footer, nativeTabs, true).links : [];
    const position =
      main?.position ?? (secondary.length ? "bottom-added" : undefined);
    if (position) root.setAttribute(navbarAttribute, position);
    else root.removeAttribute(navbarAttribute);
    root.toggleAttribute(pendingAttribute, pending);
    root.toggleAttribute(linksAttribute, primary?.replaceTabs === true);
    root.toggleAttribute(
      stackedAttribute,
      primary?.links.some(isStacked) === true,
    );
    root.toggleAttribute(footerAttribute, secondary.length > 0);
    root.toggleAttribute(footerStackedAttribute, secondary.some(isStacked));

    if (main && primary)
      this._main.render(primary.links, main, nativeTabs, toolbar, actions);
    else this._main.clear();
    if (footer) this._footer.render(secondary, footer, nativeTabs, shadow);
    else this._footer.clear();
  }

  public clear(): void {
    for (const attribute of [
      navbarAttribute,
      linksAttribute,
      stackedAttribute,
      pendingAttribute,
      footerAttribute,
      footerStackedAttribute,
    ])
      this._root?.removeAttribute(attribute);
    this._main.clear();
    this._footer.clear();
    this._stylesheet.remove();
    this._root = undefined;
    this._toolbar = undefined;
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
  let selection: NavbarSelection = {};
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
      selection = {};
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
    selection = {};
    for (const layout of available ?? []) {
      if (layout.views === null || layout.views.includes(route.view))
        selection[layout.position] ??= layout;
    }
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
