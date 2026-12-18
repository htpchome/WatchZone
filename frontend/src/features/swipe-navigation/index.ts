import { fetchSwipeRoutes } from "../../api/swipe-navigation";
import {
  CAMERA_MINIMAL_TAG,
  CAMERA_TAG,
  CAMERA_NAVIGATION_TAG,
  RECORDED_VIDEO_VIEWER_TAG,
  RECORDING_TIMELINE_TAG,
} from "../../core/constants";
import {
  dashboardContent,
  dashboardHost,
  navigateToDashboardView,
  homeAssistantMenuOpen,
} from "./home-assistant-dashboard";

// Android Companion reserves 24 dp from each available touch edge.
const COMPANION_EDGE_WIDTH = 24;
const MINIMUM_DISTANCE = 56;
const INTENT_DISTANCE = 12;
const HORIZONTAL_RATIO = 1.5;
const CONTROL = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "label",
  "summary",
  "[contenteditable]:not([contenteditable=false])",
  "[role=slider]",
  "[role=scrollbar]",
  "[role=button]",
  "[role=tab]",
  "[draggable=true]",
  "video",
  "iframe",
  "ha-control-scrubber",
  "ha-slider",
  "ha-control-slider",
  "ha-tab-group",
  "ha-icon-button",
  "hui-map-card",
  "ha-map",
  ".leaflet-container",
  ".swiper",
  "dialog",
  "ha-dialog",
  "[role=dialog]",
  CAMERA_TAG,
  CAMERA_MINIMAL_TAG,
  CAMERA_NAVIGATION_TAG,
  RECORDING_TIMELINE_TAG,
  RECORDED_VIDEO_VIEWER_TAG,
].join(",");

type SwipeInput = "touch" | "mouse";
type Point = Pick<Touch, "clientX" | "clientY">;

interface Gesture {
  readonly input: SwipeInput;
  readonly path: string;
  readonly identifier: number;
  readonly x: number;
  readonly y: number;
  readonly tapSurface: boolean;
}

function reservesGesture(
  target: EventTarget,
  tapSurface: Element | undefined,
): boolean {
  if (!(target instanceof Element)) return false;
  if (target !== tapSurface && target.matches(CONTROL)) return true;
  const { touchAction, overflowX } = getComputedStyle(target);
  // pan-y still allows dashboard swipes. Explicit controls and carousel
  // surfaces handle their own gestures.
  return (
    touchAction === "none" ||
    (/^(auto|scroll)$/u.test(overflowX) &&
      target.scrollWidth > target.clientWidth)
  );
}

function currentPath(): string {
  return location.pathname.replace(/\/$/u, "");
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

/** Recognize one-finger horizontal swipes on opted-in dashboard content. */
function enableDashboardSwipe(): void {
  let requestedDashboard = "";
  let generation = 0;
  let routes: readonly string[] = [];
  let listeners: AbortController | undefined;
  let gesture: Gesture | undefined;

  let pendingNavigation: number | undefined;

  function cancel(): void {
    gesture = undefined;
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
    const path = currentPath();
    if (!swipeAllowed() || !routes.includes(path)) return;

    const chain = event.composedPath();
    const view = dashboardContent(chain);
    if (!view) return;
    const surfaces = chain.slice(0, chain.indexOf(view) + 1);
    const tapSurface =
      input === "touch"
        ? surfaces.find(
            (target): target is Element =>
              target instanceof Element &&
              target.matches("button[data-dashboard-swipe-tap-surface]"),
          )
        : undefined;
    if (surfaces.some((target) => reservesGesture(target, tapSurface))) return;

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
      tapSurface: tapSurface !== undefined,
    };
  }

  function move(point: Point, identifier: number, input: SwipeInput): void {
    if (gesture?.input !== input || gesture.identifier !== identifier) return;
    const vertical = Math.abs(point.clientY - gesture.y);
    if (
      vertical >= INTENT_DISTANCE &&
      vertical >= Math.abs(point.clientX - gesture.x)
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
    const destination = routes[index + (forward ? 1 : -1)];
    if (index < 0 || !destination) return;

    // A committed swipe on a tile must not also activate its play/open button.
    if (start.tapSurface) event.preventDefault();

    // Let Home Assistant's own sidebar event or a browser cancellation win.
    pendingNavigation = requestAnimationFrame(() => {
      pendingNavigation = undefined;
      if (currentPath() === start.path && swipeAllowed())
        navigateToDashboardView(destination);
    });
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

  function setRoutes(next: readonly string[], mouseSwipe = false): void {
    listeners?.abort();
    listeners = undefined;
    routes = next;
    cancel();
    if (routes.length < 2) return;
    listeners = new AbortController();
    const options = { passive: true, signal: listeners.signal } as const;
    const capture = { ...options, capture: true };
    window.addEventListener("touchstart", onTouchStart, capture);
    window.addEventListener("touchmove", onTouchMove, capture);
    window.addEventListener("touchcancel", cancel, capture);
    window.addEventListener("touchend", onTouchEnd, {
      ...options,
      passive: false,
    });
    window.addEventListener("hass-toggle-menu", cancel, capture);
    window.addEventListener("blur", cancel, options);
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
    const request = ++generation;
    const hass = dashboardHost()?.hass;
    requestedDashboard = "";
    if (!dashboard || !hass || document.hidden) return;
    requestedDashboard = dashboard;
    try {
      const { routes: next, mouse_swipe: mouseSwipe } = await fetchSwipeRoutes(
        hass,
        decodeURIComponent(dashboard),
      );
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
      );
    } catch {
      if (request === generation) requestedDashboard = "";
    }
  }

  const onLocationChanged = () => void refresh();
  const reload = () => void refresh(true);
  window.addEventListener("location-changed", onLocationChanged);
  window.addEventListener("popstate", onLocationChanged);
  window.addEventListener("pageshow", onLocationChanged);
  document.addEventListener("visibilitychange", reload);
  void refresh();
}

if (dashboardHost()) enableDashboardSwipe();
