import {
  fetchSwipeRoutes,
  type SwipeTransition,
} from "../../api/swipe-navigation";
import type { DashboardCard } from "../../card/camera-optics-card";
import { lastFocusedCamera } from "../../core/camera-navigation";
import {
  CAMERA_MINIMAL_TAG,
  CAMERA_TAG,
  CAMERA_NAVIGATION_TAG,
  CARD_TAG,
  RECORDED_VIDEO_VIEWER_TAG,
  RECORDING_TIMELINE_TAG,
  STAGE_NAVIGATION_READY_EVENT,
} from "../../core/constants";
import { touchDragAxis } from "../../core/touch-gesture";
import { reservesDashboardSwipe } from "./dashboard-exceptions";
import {
  dashboardContent,
  dashboardHost,
  dashboardViewContainer,
  navigateToDashboardView,
  homeAssistantMenuOpen,
} from "../../core/home-assistant-dashboard";
import type { DashboardViewTransition } from "./view-transition";

// Android Companion reserves 24 dp from each available touch edge.
const COMPANION_EDGE_WIDTH = 24;
const MINIMUM_DISTANCE = 56;
const HORIZONTAL_RATIO = 1.5;
const TAP_CONTROL = [
  "a[href]",
  "button",
  "input:is([type=button], [type=checkbox], [type=image], [type=radio], [type=reset], [type=submit])",
  "label",
  "summary",
  "[role=button]",
  "[role=checkbox]",
  "[role=radio]",
  "[role=switch]",
  "[role=tab]",
  "ha-checkbox",
  "ha-icon-button",
  "ha-switch",
].join(",");
const GESTURE_CONTROL = [
  "input:not([type=button], [type=checkbox], [type=image], [type=radio], [type=reset], [type=submit])",
  "select",
  "textarea",
  "[contenteditable]:not([contenteditable=false])",
  "[role=slider]",
  "[role=scrollbar]",
  "[draggable=true]",
  "[data-dashboard-swipe-horizontal]",
  "video",
  "iframe",
  "ha-control-slider",
  "ha-map",
  ".leaflet-container",
  "dialog",
  "ha-dialog",
  "[role=dialog]",
  CAMERA_TAG,
  CAMERA_MINIMAL_TAG,
  CAMERA_NAVIGATION_TAG,
  RECORDED_VIDEO_VIEWER_TAG,
].join(",");
const VERTICAL_PAGER =
  '.wzc-paged-carousel[data-carousel-orientation="vertical"]';

type SwipeInput = "touch" | "mouse";
type Point = Pick<Touch, "clientX" | "clientY">;

interface Gesture {
  readonly input: SwipeInput;
  readonly path: string;
  readonly identifier: number;
  readonly x: number;
  readonly y: number;
  readonly tapSurface: boolean;
  readonly card?: DashboardCard;
  readonly view: Element;
  readonly viewContainer: HTMLElement | null;
}

function reservesGesture(
  surface: Element,
  card: Element | undefined,
  input: SwipeInput,
): boolean {
  const touch = input === "touch";
  const cardTouch = touch && card !== undefined;
  const stageWrapper =
    card !== undefined &&
    surface.matches("dialog.companion-stage-dialog") &&
    surface.getRootNode() === card.shadowRoot;
  const verticalTimeline =
    cardTouch && surface.matches("[data-dashboard-swipe-vertical]");
  if (
    reservesDashboardSwipe(surface) ||
    (!stageWrapper && !verticalTimeline && surface.matches(GESTURE_CONTROL)) ||
    (!touch && surface.localName === RECORDING_TIMELINE_TAG)
  ) {
    return true;
  }
  const { touchAction, overflowX } = getComputedStyle(surface);
  const verticalPager =
    card !== undefined &&
    surface.matches(`${VERTICAL_PAGER}, ${VERTICAL_PAGER} .thumbnail-wrap`);
  return (
    (touchAction === "none" && !verticalTimeline && !verticalPager) ||
    (/^(auto|scroll)$/u.test(overflowX) &&
      surface.scrollWidth > surface.clientWidth)
  );
}

function currentPath(): string {
  return location.pathname.replace(/\/$/u, "");
}

/** An off-card swipe can belong to a view with one rendered Preview stage. */
function viewPreviewCard(surface: Element): DashboardCard | undefined {
  const view =
    surface.localName === "hui-view"
      ? surface
      : dashboardViewContainer(surface)?.querySelector(":scope > hui-view");
  if (!view) return;

  let match: DashboardCard | undefined;
  const pending = [view];
  while (pending.length) {
    const element = pending.pop()!;
    if (element.localName === "hui-root") continue;
    if (element.localName === CARD_TAG) {
      const card = element as DashboardCard;
      if (
        !card.preview &&
        card.stageNavigation?.previewAvailable &&
        card.getClientRects().length &&
        getComputedStyle(card).visibility === "visible"
      ) {
        if (match) return;
        match = card;
      }
      continue;
    }
    pending.push(
      ...(element instanceof HTMLSlotElement
        ? element.assignedElements({ flatten: true })
        : (element.shadowRoot ?? element).children),
    );
  }
  return match;
}

function previewSwipe(
  card: DashboardCard | undefined,
  forward: boolean,
): (() => boolean) | undefined {
  if (!card || card.preview) return;
  const navigation = card.stageNavigation;
  if (!navigation?.previewAvailable || navigation.previewActive !== forward)
    return;
  if (!forward) return navigation.openPreview;
  const camera = lastFocusedCamera(card);
  return () => navigation.openCamera(camera?.entityId, camera?.presentation);
}

function swipeAllowed(): boolean {
  return (
    !document.hidden &&
    !document.fullscreenElement &&
    !history.state?.open &&
    !homeAssistantMenuOpen() &&
    (window.visualViewport?.scale ?? 1) <= 1 &&
    !new URLSearchParams(location.search).has("edit")
  );
}

/** Give the card first refusal before navigating an opted-in dashboard. */
function enableDashboardSwipe(): void {
  let requestedDashboard = "";
  let generation = 0;
  let routes: readonly string[] = [];
  let previewRoutes = new Set<string>();
  let excludedPreviewRoutes = new Set<string>();
  let stageEntry: { route: string; preview: boolean } | undefined;
  let listeners: AbortController | undefined;
  let gesture: Gesture | undefined;
  let transition: SwipeTransition = "instant";
  let viewTransition: DashboardViewTransition | undefined;

  let pendingNavigation: number | undefined;
  let suppressMouseClick = false;

  function cancel(): void {
    gesture = undefined;
    suppressMouseClick = false;
    if (pendingNavigation !== undefined) {
      cancelAnimationFrame(pendingNavigation);
      pendingNavigation = undefined;
    }
  }

  function start(
    event: Event,
    point: Point,
    identifier: number,
    input: SwipeInput,
  ): void {
    cancel();
    stageEntry = undefined;
    const path = currentPath();
    if (!swipeAllowed()) return;

    const chain = event.composedPath();
    const view = dashboardContent(chain);
    if (!view) return;
    const surfaces = chain
      .slice(0, chain.indexOf(view) + 1)
      .filter((target): target is Element => target instanceof Element);
    const cardIndex = surfaces.findIndex(
      (target) => target.localName === CARD_TAG,
    );
    const card = surfaces[cardIndex] as DashboardCard | undefined;
    if (!card?.stageNavigation?.previewAvailable && !routes.includes(path))
      return;
    if (
      surfaces.some((surface, index) =>
        reservesGesture(surface, index < cardIndex ? card : undefined, input),
      )
    ) {
      return;
    }

    if (input === "touch") {
      const viewport = chain.find(
        (target): target is Element =>
          target instanceof Element &&
          target.localName === "hui-view-container",
      );
      const insets = viewport && getComputedStyle(viewport);
      const leftInset = Number.parseFloat(insets?.paddingLeft ?? "") || 0;
      const rightInset = Number.parseFloat(insets?.paddingRight ?? "") || 0;
      if (
        point.clientX <= COMPANION_EDGE_WIDTH + leftInset ||
        point.clientX >= window.innerWidth - COMPANION_EDGE_WIDTH - rightInset
      )
        return;
    }
    gesture = {
      path,
      input,
      identifier,
      x: point.clientX,
      y: point.clientY,
      card,
      view,
      viewContainer:
        transition !== "instant" ? dashboardViewContainer(view) : null,
      tapSurface:
        input === "touch" &&
        surfaces.some((surface) => surface.matches(TAP_CONTROL)),
    };
  }

  function move(point: Point, identifier: number, input: SwipeInput): void {
    if (gesture?.input !== input || gesture.identifier !== identifier) return;
    if (
      touchDragAxis(point.clientX - gesture.x, point.clientY - gesture.y) ===
      "vertical"
    ) {
      cancel();
    }
  }

  function finish(
    event: Event,
    point: Point,
    identifier: number,
    input: SwipeInput,
  ): void {
    const start = gesture;
    if (start?.input !== input || start.identifier !== identifier) return;
    cancel();
    if (
      event.defaultPrevented ||
      !swipeAllowed() ||
      currentPath() !== start.path
    )
      return;
    if (input === "mouse" && window.getSelection()?.isCollapsed === false)
      return;

    const deltaX = point.clientX - start.x;
    if (
      Math.abs(deltaX) < MINIMUM_DISTANCE ||
      Math.abs(deltaX) < Math.abs(point.clientY - start.y) * HORIZONTAL_RATIO
    )
      return;

    const index = routes.indexOf(start.path);
    const rtl =
      getComputedStyle(dashboardHost() ?? document.documentElement)
        .direction === "rtl";
    const forward = rtl ? deltaX > 0 : deltaX < 0;
    const destination =
      index < 0 ? undefined : routes[index + (forward ? 1 : -1)];
    const card = excludedPreviewRoutes.has(start.path)
      ? undefined
      : (start.card ?? (index < 0 ? undefined : viewPreviewCard(start.view)));
    if (!previewSwipe(card, forward) && !destination) return;

    // A committed swipe must not also activate the control under the finger.
    if (start.tapSurface) event.preventDefault();
    // Mouse click is dispatched separately, after pointerup.
    suppressMouseClick = input === "mouse";

    // Let Home Assistant's own sidebar event or a browser cancellation win.
    pendingNavigation = requestAnimationFrame(() => {
      pendingNavigation = undefined;
      suppressMouseClick = false;
      if (
        (start.tapSurface || !event.defaultPrevented) &&
        currentPath() === start.path &&
        swipeAllowed()
      ) {
        if (card?.isConnected && previewSwipe(card, forward)?.()) return;
        if (!destination) return;
        if (start.viewContainer && transition !== "instant")
          viewTransition?.prepare(
            start.viewContainer,
            destination,
            transition,
            deltaX < 0 ? 1 : -1,
          );
        stageEntry = previewRoutes.has(destination)
          ? {
              route: destination,
              preview: forward && !excludedPreviewRoutes.has(destination),
            }
          : undefined;
        navigateToDashboardView(destination);
      }
    });
  }

  function onStageReady(event: Event): void {
    if (!stageEntry || stageEntry.route !== currentPath()) return;
    const path = event.composedPath();
    const card = path[0] as DashboardCard;
    if (card.localName !== CARD_TAG || !dashboardContent(path)) return;
    const navigation = card.stageNavigation;
    if (!navigation?.previewAvailable) return;
    const { preview } = stageEntry;
    stageEntry = undefined;
    if (preview) navigation.openPreview();
    else if (navigation.previewActive) navigation.openCamera();
  }

  function onTouchStart(event: TouchEvent): void {
    const touch = event.touches.length === 1 ? event.touches[0] : undefined;
    if (!touch) cancel();
    else start(event, touch, touch.identifier, "touch");
  }

  function onTouchMove(event: TouchEvent): void {
    const touch = event.touches.length === 1 ? event.touches[0] : undefined;
    if (!touch) cancel();
    else move(touch, touch.identifier, "touch");
  }

  function onTouchEnd(event: TouchEvent): void {
    const touch =
      event.touches.length === 0 ? event.changedTouches[0] : undefined;
    if (!touch) cancel();
    else finish(event, touch, touch.identifier, "touch");
  }

  function onMouseDown(event: PointerEvent): void {
    if (event.pointerType !== "mouse") return;
    cancel();
    if (
      event.button === 0 &&
      event.buttons === 1 &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey
    ) {
      start(event, event, event.pointerId, "mouse");
    }
  }

  function onMouseMove(event: PointerEvent): void {
    if (gesture?.input !== "mouse" || event.pointerType !== "mouse") return;
    if (event.buttons === 1) move(event, event.pointerId, "mouse");
    else cancel();
  }

  function onMouseUp(event: PointerEvent): void {
    if (event.pointerType === "mouse" && event.button === 0) {
      finish(event, event, event.pointerId, "mouse");
    }
  }

  function onMouseClick(event: MouseEvent): void {
    if (!suppressMouseClick || event.detail === 0) return;
    suppressMouseClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function setRoutes(
    next: readonly string[],
    mouseSwipe = false,
    nextTransition: SwipeTransition = "instant",
  ): void {
    listeners?.abort();
    listeners = undefined;
    routes = next;
    cancel();
    viewTransition?.cancel();
    transition = nextTransition;
    if (routes.length < 2) return;
    if (transition !== "instant" && !viewTransition) {
      void import("./view-transition")
        .then(({ DashboardViewTransition }) => {
          viewTransition ??= new DashboardViewTransition();
        })
        .catch(() => undefined);
    }
    listeners = new AbortController();
    const options = { passive: true, signal: listeners.signal } as const;
    const capture = { ...options, capture: true };
    if (mouseSwipe) {
      window.addEventListener("pointerdown", onMouseDown, capture);
      // Pointer Events emit pointerdown only for the first mouse button.
      window.addEventListener(
        "mousedown",
        (event) => {
          if (
            gesture?.input === "mouse" &&
            (event.button !== 0 || event.buttons !== 1)
          )
            cancel();
        },
        capture,
      );
      window.addEventListener("pointermove", onMouseMove, capture);
      window.addEventListener("pointerup", onMouseUp, options);
      window.addEventListener("click", onMouseClick, {
        capture: true,
        signal: listeners.signal,
      });
      window.addEventListener(
        "pointercancel",
        (event) => {
          if (event.pointerType === "mouse") cancel();
        },
        capture,
      );
      window.addEventListener("dragstart", cancel, capture);
      window.addEventListener("contextmenu", cancel, capture);
    }
  }

  async function refresh(force = false): Promise<void> {
    cancel();
    const dashboard = currentPath().split("/")[1] ?? "";
    if (!force && requestedDashboard === dashboard) return;

    setRoutes([]);
    previewRoutes.clear();
    excludedPreviewRoutes.clear();
    const request = ++generation;
    const hass = dashboardHost()?.hass;
    requestedDashboard = "";
    if (!dashboard || !hass || document.hidden) return;
    requestedDashboard = dashboard;
    try {
      const {
        routes: next,
        preview_routes: preview = [],
        excluded_preview_routes: excluded = [],
        mouse_swipe: mouseSwipe,
        transition: nextTransition,
      } = await fetchSwipeRoutes(hass, decodeURIComponent(dashboard));
      if (request !== generation) return;
      // Accept only view routes for the dashboard that issued the request.
      const prefix = `/${dashboard}/`;
      setRoutes(
        next.filter(
          (route) =>
            route.startsWith(prefix) &&
            /^[\w.%~-]+$/u.test(route.slice(prefix.length)) &&
            new URL(route, location.origin).pathname === route,
        ),
        mouseSwipe,
        nextTransition,
      );
      previewRoutes = new Set(preview);
      excludedPreviewRoutes = new Set(excluded);
    } catch {
      if (request === generation) requestedDashboard = "";
    }
  }

  const onLocationChanged = () => {
    if (stageEntry?.route !== currentPath()) stageEntry = undefined;
    viewTransition?.locationChanged(currentPath());
    void refresh();
  };
  const reload = () => void refresh(true);
  const capture = { capture: true, passive: true };
  window.addEventListener(STAGE_NAVIGATION_READY_EVENT, onStageReady);
  window.addEventListener("touchstart", onTouchStart, capture);
  window.addEventListener("touchmove", onTouchMove, capture);
  window.addEventListener("touchcancel", cancel, capture);
  // Entities rows and activity drawers can stop touchend before it bubbles.
  window.addEventListener("touchend", onTouchEnd, { capture: true });
  window.addEventListener("hass-toggle-menu", cancel, capture);
  window.addEventListener("blur", cancel);
  window.addEventListener("location-changed", onLocationChanged);
  window.addEventListener("popstate", () => {
    stageEntry = undefined;
    viewTransition?.cancel();
    void refresh();
  });
  window.addEventListener("pagehide", () => viewTransition?.cancel());
  window.addEventListener("pageshow", onLocationChanged);
  document.addEventListener("visibilitychange", reload);
  void refresh();
}

export function startDashboardSwipe(): void {
  if (dashboardHost()) enableDashboardSwipe();
}
