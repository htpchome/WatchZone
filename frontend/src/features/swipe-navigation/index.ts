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
    (!touch &&
      (surface.localName === RECORDING_TIMELINE_TAG ||
        surface.matches(TAP_CONTROL)))
  ) {
    return true;
  }
  const { touchAction, overflowX } = getComputedStyle(surface);
  const verticalPager =
    cardTouch &&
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
  if (camera)
    return () => navigation.openCamera(camera.entityId, camera.presentation);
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
  let listeners: AbortController | undefined;
  let gesture: Gesture | undefined;
  let transition: SwipeTransition = "instant";
  let viewTransition: DashboardViewTransition | undefined;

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
    const { card } = start;
    if (!previewSwipe(card, forward) && !destination) return;

    // A committed swipe must not also activate the control under the finger.
    if (start.tapSurface) event.preventDefault();

    // Let Home Assistant's own sidebar event or a browser cancellation win.
    pendingNavigation = requestAnimationFrame(() => {
      pendingNavigation = undefined;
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
        navigateToDashboardView(destination);
      }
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
      const {
        routes: next,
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
    } catch {
      if (request === generation) requestedDashboard = "";
    }
  }

  const onLocationChanged = () => {
    viewTransition?.locationChanged(currentPath());
    void refresh();
  };
  const reload = () => void refresh(true);
  const capture = { capture: true, passive: true };
  window.addEventListener("touchstart", onTouchStart, capture);
  window.addEventListener("touchmove", onTouchMove, capture);
  window.addEventListener("touchcancel", cancel, capture);
  // Entities rows and activity drawers can stop touchend before it bubbles.
  window.addEventListener("touchend", onTouchEnd, { capture: true });
  window.addEventListener("hass-toggle-menu", cancel, capture);
  window.addEventListener("blur", cancel);
  window.addEventListener("location-changed", onLocationChanged);
  window.addEventListener("popstate", () => {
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
