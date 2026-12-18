// Dashboard compatibility rules derived from hass-swipe-navigation.
// Upstream revision b8c6d62d5a5cd15c7d78f04d0f936f9e40e26b01.
// Copyright (c) 2020 Ryan Meek. MIT license in THIRD_PARTY_NOTICES.md.

const directSurfaces = [
  // Home Assistant dashboard controls, including legacy tab implementations.
  "ha-tabs",
  "paper-tabs",
  "sl-tab-group",
  "ha-tab-group",
  "hui-badge-edit-mode",
  "hui-card-edit-mode",
  ".section-actions .handle",
  "hui-map-card",
  "ha-sidebar",
  "ha-slider",
  "input[type=range]",
  "ha-control-scrubber",
  "#slider",

  // Interactive surfaces used by third-party dashboard cards.
  "advanced-camera-card-timeline-core",
  "advanced-camera-card-next-previous-control",
  "#graph-wrapper svg.apexcharts-svg",
  "better-thermostat-ui-card",
  "big-slider-card",
  ".range-slider",
  ".bubble-button-slider-container",
  ".bubble-pop-up",
  ".horizontal-buttons-stack-container",
  "css-swipe-card",
  "gallery-card",
  "history-explorer-card",
  "#swiper",
  "map-card",
  ".swiper",
  "mwc-tab-bar",
  "my-slider",
  "my-slider-v2",
  "navbar-card",
  "#plotly g.draglayer",
  "#plotly .gl-container",
  "#plotly g.rangeslider-container",
  "#plotly g.slider-container",
  "#plotly rect.scrollbar-horizontal",
  "round-slider",
  "sankey-chart",
  "simple-swipe-card",
  ".slide-confirm",
  "slider-button-card",
  "swipe-card",
  "swipe-navigation-card",
  "todo-swipe-card",
  "remote-touchpad",
  "remote-dialog",
  "toucharea",
  ".circlepad",
  "vehicle-info-card",
  "vehicle-status-card",
  "xiaomi-vacuum-map-card",
].join(",");

interface ScopedSurface {
  readonly host: string;
  readonly selector: string;
  readonly requiresOverflow?: boolean;
}

const scopedSurfaces: readonly ScopedSurface[] = [
  { host: "hui-heading-card", selector: ".badges", requiresOverflow: true },
  {
    host: "hui-view-header",
    selector: ".badges.scroll",
    requiresOverflow: true,
  },
  {
    host: "hui-weather-forecast-card",
    selector: ".forecast",
    requiresOverflow: true,
  },
  {
    host: "advanced-camera-card-carousel",
    selector: ".embla__container",
    requiresOverflow: true,
  },
  { host: "clock-weather-card", selector: ".strip", requiresOverflow: true },
  { host: "floor3d-card, floor3dpro-card", selector: "canvas" },
  { host: "googlefindmy-card", selector: "#leaflet-map" },
  {
    host: "jellyha-library-card",
    selector:
      ".carousel-wrapper, .grid-wrapper, .list-wrapper, .featured-wrapper",
  },
  {
    host: "jellyha-now-playing-card",
    selector: ".progress-container, .volume-slider-track",
  },
  { host: "lunar-moon-data-info", selector: ".swiper-container" },
  { host: "lunar-moon-chart-dynamic", selector: "#dynamic-chart" },
  { host: "lunar-moon-chart-horizon", selector: "#moonPositionChart" },
  { host: "paper-buttons-row", selector: ".flex-box", requiresOverflow: true },
  { host: "slide-confirm-slider", selector: ".handle" },
  { host: "slide-toggle-card", selector: "#track" },
  { host: "statistics-graph-chart-card", selector: ".sgc-plot-wrap" },
  {
    host: "weather-forecast-card",
    selector: ".wfc-scroll-container",
    requiresOverflow: true,
  },
  {
    host: "weather-forecast-extended-card",
    selector: ".forecast.daily, .forecast.hourly, .header-pages",
  },
];

const scopedSelectors = scopedSurfaces
  .map(({ selector }) => selector)
  .join(",");

/** These controls can consume a horizontal gesture even without native scrolling. */
export function reservesDashboardSwipe(surface: Element): boolean {
  if (surface.matches(directSurfaces)) return true;
  const scrollbar = surface.matches(".ha-scrollbar");
  const scoped = surface.matches(scopedSelectors);
  if (!scrollbar && !scoped) return false;
  const overflows = surface.scrollWidth > surface.clientWidth;
  if (scrollbar && overflows) return true;
  if (!scoped) return false;
  const root = surface.getRootNode();
  return (
    root instanceof ShadowRoot &&
    scopedSurfaces.some(
      ({ host, selector, requiresOverflow }) =>
        root.host.matches(host) &&
        surface.matches(selector) &&
        (!requiresOverflow || overflows),
    )
  );
}
