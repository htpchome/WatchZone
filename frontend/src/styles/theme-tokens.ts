import { css } from "lit";
import { cameraOverlayGeometryTokens } from "./camera-overlay-geometry.styles";

export const HA_DIALOG_SURFACE_BACKGROUND_PROPERTY =
  "--ha-dialog-surface-background";
export const HA_DIALOG_SURFACE_BACKDROP_FILTER_PROPERTY =
  "--ha-dialog-surface-backdrop-filter";
export const HA_DIALOG_SCRIM_BACKGROUND_PROPERTY = "--mdc-dialog-scrim-color";
export const HA_DIALOG_SCRIM_BACKDROP_FILTER_PROPERTY =
  "--ha-dialog-scrim-backdrop-filter";

/** Public HA badge hooks; native shadow contents remain Home Assistant-owned. */
export function nativeBadgeAppearance(
  size: "small" | "medium" | "large" = "medium",
  theme = false,
  fontSize = "1em",
): Record<string, string> {
  const scale = size === "small" ? 0.5 : size === "large" ? 1 : 0.75;
  return {
    "font-size": scale === 1 ? fontSize : `calc(${fontSize} * ${scale})`,
    ...(theme
      ? {}
      : {
          color: "var(--wzc-media-overlay-color)",
          "--label-badge-background-color":
            "var(--wzc-media-overlay-background)",
          "--label-badge-text-color": "var(--wzc-media-overlay-color)",
          "--ha-label-badge-label-color": "var(--wzc-media-overlay-color)",
          "--ha-label-badge-color": "var(--wzc-media-overlay-border-color)",
          ...Object.fromEntries(
            ["red", "blue", "green", "yellow", "grey"].map((color) => [
              `--label-badge-${color}`,
              "var(--wzc-media-overlay-border-color)",
            ]),
          ),
        }),
  };
}

/** Home Assistant's native dashboard header and view geometry. */
const dashboardGeometryTokens = css`
  :host {
    --wzc-ha-header-height: var(--header-height, 56px);
    --wzc-safe-area-inset-top: var(
      --safe-area-inset-top,
      env(safe-area-inset-top, 0px)
    );
    --wzc-safe-area-inset-bottom: var(
      --safe-area-inset-bottom,
      env(safe-area-inset-bottom, 0px)
    );
  }
`;

export const dashboardNavbarTokens = () => css`
  ${dashboardGeometryTokens}
  :host {
    --wzc-navbar-safe-top: max(
      var(--wzc-safe-area-inset-top),
      env(safe-area-inset-top, 0px)
    );
    --wzc-navbar-safe-bottom: max(
      var(--wzc-safe-area-inset-bottom),
      env(safe-area-inset-bottom, 0px)
    );
    --wzc-navbar-view-top: var(--view-container-padding-top, 0px);
    --wzc-navbar-view-bottom: var(--view-container-padding-bottom, 0px);
    --wzc-navbar-indicator: var(
      --app-header-selection-bar-color,
      var(--primary-color, currentColor)
    );
    --wzc-navbar-background: var(--app-header-background-color, Canvas);
    --wzc-navbar-text: var(--app-header-text-color, CanvasText);
    --wzc-navbar-header-width: var(--ha-top-app-bar-width, 100%);
    --wzc-navbar-sub-row-height: var(--sub-row-height, 0px);
    --wzc-navbar-safe-left: var(
      --safe-area-inset-left,
      env(safe-area-inset-left, 0px)
    );
    --wzc-navbar-safe-right: var(
      --safe-area-inset-right,
      env(safe-area-inset-right, 0px)
    );
    --wzc-navbar-label-size: var(--ha-font-size-m, 14px);
    --wzc-navbar-stacked-label-size: var(--ha-font-size-s, 12px);
    --wzc-navbar-label-weight: var(--ha-font-weight-medium, 500);
  }
`;

/**
 * The only Home Assistant theme boundary in CameraOptics.
 *
 * Components consume semantic --wzc-* tokens exclusively. Keeping HA token
 * aliases here makes theme changes and future design-system migrations local.
 */
export const themeTokens = /* @__PURE__ */ css`
  :host,
  ha-card {
    --wzc-card-native-background: var(
      --ha-card-background,
      var(--card-background-color, white)
    );
    --wzc-card-native-border-color: var(
      --ha-card-border-color,
      var(--divider-color, #e0e0e0)
    );
    --wzc-card-native-border-width: var(--ha-card-border-width, 1px);
    --wzc-card-native-radius: var(
      --ha-card-border-radius,
      var(--ha-border-radius-lg, 12px)
    );
    --wzc-card-theme-shadow: var(--ha-card-box-shadow, none);
    --wzc-card-fallback-shadow: var(
      --ha-card-box-shadow,
      var(--wzc-shadow-medium)
    );
  }
  ${dashboardGeometryTokens}
  :host {
    --wzc-color-primary: var(--primary-color, CanvasText);
    --wzc-color-primary-dark: var(
      --dark-primary-color,
      var(--wzc-color-primary)
    );
    --wzc-color-accent: var(--accent-color, var(--wzc-color-primary));

    --wzc-color-background: var(
      --ha-card-background,
      var(--card-background-color, var(--primary-background-color, Canvas))
    );
    --wzc-color-surface: var(
      --primary-background-color,
      var(--wzc-color-background)
    );
    --wzc-color-surface-secondary: var(
      --secondary-background-color,
      var(--wzc-color-surface)
    );
    --wzc-dialog-background: var(
      --ha-dialog-surface-background,
      var(
        --card-background-color,
        var(--ha-color-surface-default, var(--wzc-color-surface))
      )
    );
    --wzc-dialog-backdrop-filter: var(
      --ha-dialog-surface-backdrop-filter,
      none
    );
    --wzc-dialog-radius: var(--wzc-radius-card);
    --wzc-dialog-shadow: var(
      --dialog-box-shadow,
      var(--wa-shadow-l, var(--wzc-shadow-medium))
    );
    --wzc-dialog-scrim-background: var(
      --mdc-dialog-scrim-color,
      rgba(0, 0, 0, 0.32)
    );
    --wzc-dialog-scrim-backdrop-filter: var(
      --ha-dialog-scrim-backdrop-filter,
      var(--dialog-backdrop-filter, none)
    );
    --wzc-editor-dialog-background: var(
      --ha-color-surface-default,
      var(--secondary-background-color, var(--wzc-color-surface))
    );
    --wzc-editor-dialog-backdrop-filter: none;
    --wzc-task-dialog-background: var(--wzc-color-surface);
    --wzc-task-dialog-backdrop-filter: none;
    --wzc-task-dialog-radius: var(--wzc-dialog-radius);
    --wzc-task-dialog-shadow: var(--wzc-dialog-shadow);
    --wzc-popover-background: var(--wzc-task-dialog-background);
    --wzc-popover-backdrop-filter: var(--wzc-task-dialog-backdrop-filter);
    --wzc-popover-radius: var(--wzc-task-dialog-radius);
    --wzc-popover-shadow: var(--wzc-task-dialog-shadow);

    --wzc-color-text-1: var(
      --ha-color-text-primary,
      var(--primary-text-color, CanvasText)
    );
    --wzc-color-text-2: var(
      --secondary-text-color,
      var(--ha-color-text-secondary, var(--wzc-color-text-1))
    );
    --wzc-color-text-3: var(
      --disabled-text-color,
      color-mix(in srgb, var(--wzc-color-text-1) 50%, transparent)
    );
    --wzc-color-text-reversed: var(
      --ha-color-on-primary-loud,
      var(--text-primary-color, var(--white-color, #fff))
    );
    --wzc-color-on-primary: var(
      --ha-color-on-primary-normal,
      var(--wzc-color-text-reversed)
    );

    --wzc-color-error: var(--error-color, #db4437);
    --wzc-color-warning: var(--warning-color, #ffa600);
    --wzc-color-info: var(--info-color, #039be5);
    --wzc-color-success: var(--success-color, #43a047);
    --wzc-activity-alert-color: #db4437;
    --wzc-activity-detection-color: #ffa600;
    --wzc-review-reviewed-color: #43a047;
    --wzc-review-unreviewed-color: #ffa600;
    --wzc-color-on-error: var(
      --ha-color-on-danger-loud,
      var(--wzc-color-text-reversed)
    );
    --wzc-color-on-warning: var(
      --ha-color-on-warning-loud,
      var(--wzc-color-text-1)
    );
    --wzc-color-on-success: var(
      --ha-color-on-success-loud,
      var(--wzc-color-text-reversed)
    );
    --wzc-color-fill-error: var(
      --ha-color-fill-danger-loud-resting,
      var(--wzc-color-error)
    );
    --wzc-color-fill-error-quiet: var(
      --ha-color-fill-danger-quiet-resting,
      color-mix(in srgb, var(--wzc-color-error) 12%, transparent)
    );
    --wzc-color-fill-warning: var(
      --ha-color-fill-warning-loud-resting,
      var(--wzc-color-warning)
    );
    --wzc-color-fill-success: var(
      --ha-color-fill-success-loud-resting,
      var(--wzc-color-success)
    );
    --wzc-color-fill-success-quiet: var(
      --ha-color-fill-success-quiet-resting,
      color-mix(in srgb, var(--wzc-color-success) 12%, transparent)
    );
    --wzc-color-fill-warning-quiet: var(
      --ha-color-fill-warning-quiet-resting,
      color-mix(in srgb, var(--wzc-color-warning) 18%, transparent)
    );
    --wzc-color-warning-text: var(
      --ha-color-on-warning-quiet,
      var(--wzc-color-text-1)
    );
    --wzc-suspend-warning-color: color-mix(
      in srgb,
      var(--wzc-color-warning-text) 55%,
      var(--wzc-color-text-1)
    );
    --wzc-suspend-warning-background: color-mix(
      in srgb,
      var(--wzc-color-fill-warning-quiet) 55%,
      var(--wzc-task-dialog-background)
    );
    --wzc-suspend-warning-border-color: color-mix(
      in srgb,
      var(--wzc-color-border-warning) 45%,
      var(--wzc-color-border)
    );
    --wzc-color-border: var(
      --ha-card-border-color,
      var(--divider-color, color-mix(in srgb, CanvasText 24%, transparent))
    );
    --wzc-color-border-control: var(
      --ha-color-border-neutral-normal,
      var(--wzc-color-border)
    );
    --wzc-color-border-danger: var(
      --ha-color-border-danger-quiet,
      var(--wzc-color-error)
    );
    --wzc-color-border-warning: var(
      --ha-color-border-warning-normal,
      var(--wzc-color-warning)
    );
    --wzc-color-fill-primary: var(
      --ha-color-fill-primary-normal-resting,
      transparent
    );
    --wzc-case-action-background: var(
      --ha-color-fill-primary-normal-resting,
      color-mix(in srgb, var(--wzc-color-primary) 14%, transparent)
    );
    --wzc-control-disabled-opacity: var(--disabled-opacity, 0.55);
    --wzc-camera-activity-outline-width: 0.25rem;
    --wzc-camera-alert-outline-color: var(--wzc-activity-alert-color);
    --wzc-camera-detection-outline-color: var(--wzc-activity-detection-color);

    --wzc-radius-card: var(
      --wzc-theme-card-radius,
      var(
        --restore-card-border-radius,
        var(--ha-card-border-radius, var(--ha-border-radius-lg, 12px))
      )
    );
    --wzc-radius-large: var(--ha-border-radius-lg, 8px);
    --wzc-radius-medium: var(--ha-border-radius-md, 6px);
    --wzc-radius-small: var(--ha-border-radius-sm, 4px);
    --wzc-radius-button: var(--ha-border-radius-button, 999px);
    --wzc-radius-pill: var(--ha-border-radius-pill, 999px);

    --wzc-shadow-card: var(
      --ha-card-box-shadow,
      var(--ha-box-shadow-card, none)
    );
    --wzc-shadow-small: var(
      --ha-box-shadow-s,
      0 1px 2px color-mix(in srgb, var(--wzc-color-text-1) 18%, transparent)
    );
    --wzc-shadow-medium: var(
      --ha-box-shadow-m,
      0 2px 6px color-mix(in srgb, var(--wzc-color-text-1) 24%, transparent)
    );

    --wzc-font-family: var(--ha-font-family-body, inherit);
    --wzc-font-size-small: var(--ha-font-size-s, 0.75rem);
    --wzc-font-size-medium: var(--ha-font-size-m, 1rem);
    --wzc-font-weight-medium: var(--ha-font-weight-medium, 500);
    --wzc-font-weight-semibold: var(--ha-font-weight-semibold, 600);
    --wzc-line-height-condensed: var(--ha-line-height-condensed, 1.25);
    --wzc-line-height-normal: var(--ha-line-height-normal, 1.5);

    --wzc-card-padding: var(--ha-space-4, 16px);
    --wzc-safe-area-inset-left: var(
      --safe-area-inset-left,
      env(safe-area-inset-left, 0px)
    );
    --wzc-safe-area-inset-right: var(
      --safe-area-inset-right,
      env(safe-area-inset-right, 0px)
    );
    --wzc-immersive-safe-bottom: 0px;
    --wzc-immersive-safe-left: 0px;
    --wzc-immersive-safe-right: 0px;
    --wzc-immersive-safe-top: 0px;
    --wzc-immersive-viewport-height: 100dvh;
    --wzc-immersive-viewport-left: 0px;
    --wzc-immersive-viewport-top: 0px;
    --wzc-immersive-viewport-width: 100dvw;
    --wzc-media-safe-area-underlap: 0px;
    --wzc-stage-module-gap: 1rem;
    --wzc-stage-landscape-padding: var(--wzc-stage-module-gap);
    --wzc-stage-landscape-activity-min-inline-size: 18rem;
    --wzc-stage-activity-gap: calc(var(--wzc-stage-module-gap) / 2);
    --wzc-media-placeholder-background: var(--wzc-color-surface-secondary);
    --wzc-media-placeholder-color: var(--wzc-color-text-2);
    --wzc-camera-stage: #242424;
    --wzc-camera-stage-aspect-ratio: 16 / 9;
    --wzc-camera-square-radius: 0px;
    --wzc-camera-suspended-background: var(--ha-color-neutral-05, #111111);
    --wzc-camera-suspended-icon-color: var(--wzc-color-error);
    --wzc-camera-suspended-icon-border-color: var(
      --ha-color-neutral-30,
      #4a4a4a
    );
    --wzc-live-background: var(--wzc-color-surface-secondary);
    --wzc-live-radius: var(--wzc-radius-card);
    --wzc-live-shadow: var(--wzc-shadow-medium);
    --wzc-preview-max-block-size: 36rem;
    --wzc-stage-resize-handle-opacity: 60%;
    --wzc-stage-resize-handle-active-opacity: 100%;
    --wzc-stage-resize-handle-block-size: 2.75rem;
    --wzc-stage-resize-handle-inline-size: clamp(6rem, 24%, 10rem);
    --wzc-stage-resize-handle-visual-inline-size: clamp(4rem, 18cqi, 7rem);
    --wzc-stage-resize-handle-visible-bottom-inset: 0.15rem;
    --wzc-activity-popover-background: var(--wzc-popover-background);
    --wzc-activity-popover-backdrop-filter: var(--wzc-popover-backdrop-filter);
    --wzc-activity-popover-border-color: var(--wzc-color-border);
    --wzc-activity-popover-radius: var(--wzc-popover-radius);
    --wzc-activity-popover-shadow: var(--wzc-popover-shadow);

    --wzc-media-overlay-color: var(--ha-color-neutral-90, #e6e6e6);
    --wzc-media-overlay-surface: var(--ha-color-neutral-05, #111111);
    --wzc-media-overlay-opacity: 72%;
    --wzc-media-overlay-hover-opacity: 84%;
    --wzc-media-overlay-dimmed-opacity: 52%;
    --wzc-media-overlay-background: color-mix(
      in srgb,
      var(--wzc-media-overlay-surface) var(--wzc-media-overlay-opacity),
      transparent
    );
    --wzc-media-overlay-hover-background: color-mix(
      in srgb,
      var(--wzc-color-primary) var(--wzc-media-overlay-hover-opacity),
      transparent
    );
    --wzc-neutral-control-hover-background: color-mix(
      in srgb,
      var(--ha-color-neutral-50, #737373) 84%,
      transparent
    );
    --wzc-media-overlay-border-color: var(--ha-color-neutral-30, #4a4a4a);
    --wzc-media-overlay-radius: var(--wzc-radius-small);
    --wzc-media-action-radius: 4px;
    --wzc-media-action-gap: 0.5rem;
    --wzc-media-overlay-shadow: var(--wzc-shadow-card);
    --wzc-media-volume-accent: var(--wzc-color-primary);
    --wzc-media-volume-track: color-mix(
      in srgb,
      var(--wzc-media-overlay-color) 45%,
      transparent
    );
    --wzc-camera-control-size: 44px;
    --wzc-camera-compact-control-size: 30px;
    --wzc-camera-control-icon-size: 1.65rem;
    --wzc-live-dialog-control-size: 44px;
    --wzc-live-dialog-control-icon-size: var(--wzc-camera-control-icon-size);
    --wzc-camera-lower-control-size: var(--wzc-camera-control-size);
    --wzc-camera-lower-control-icon-size: 1.65rem;
    --wzc-overlay-control-min-size: var(--wzc-camera-control-size);
    --wzc-round-button-size: var(--wzc-camera-control-size);
    --wzc-round-button-icon-size: 60%;
    --wzc-round-button-color: var(--wzc-media-overlay-color);
    --wzc-round-button-background: var(--wzc-media-overlay-background);
    --wzc-round-button-border-color: var(--wzc-media-overlay-border-color);
    --wzc-round-button-hover-background: var(
      --wzc-neutral-control-hover-background
    );
    --wzc-camera-control-inline-inset: 24px;
    --wzc-camera-overlay-block-inset: 6px;
    --wzc-camera-overlay-metadata-row-size: 1.75rem;
    ${cameraOverlayGeometryTokens}
    --wzc-control-dock-gap: 8px;
    --wzc-camera-switcher-inline-size: clamp(
      calc(var(--wzc-camera-control-size) + var(--wzc-camera-control-size)),
      20cqi,
      14rem
    );
    --wzc-carousel-navigation-opacity: 72%;
    --wzc-carousel-navigation-hover-opacity: 100%;
    --wzc-selection-bar-color: var(--wzc-color-text-1);
    --wzc-selection-bar-background: var(--wzc-media-tile-background);
    --wzc-selection-bar-shadow: var(--wzc-shadow-small);
    --wzc-selection-bar-active-color: var(--wzc-color-text-reversed);
    --wzc-selection-bar-active-background: var(--wzc-color-primary);
    --wzc-selection-bar-active-shadow: var(--wzc-shadow-small);
    --wzc-selection-bar-gap: 0.25rem;
    --wzc-selection-bar-padding: 0.25rem;
    --wzc-camera-navigation-color: var(--wzc-selection-bar-color);
    --wzc-camera-navigation-background: var(--wzc-selection-bar-background);
    --wzc-camera-navigation-active-color: var(--wzc-selection-bar-active-color);
    --wzc-camera-navigation-active-background: var(
      --wzc-selection-bar-active-background
    );
    --wzc-camera-navigation-shadow: var(--wzc-shadow-medium);
    --wzc-camera-navigation-active-shadow: var(
      --wzc-selection-bar-active-shadow
    );
    --wzc-camera-navigation-gap: var(--wzc-selection-bar-gap);
    --wzc-camera-navigation-padding: var(--wzc-selection-bar-padding);
    --wzc-camera-navigation-item-size: 2.25rem;
    --wzc-camera-navigation-overflow-control-size: var(
      --wzc-camera-navigation-block-size
    );
    --wzc-camera-navigation-overflow-control-color: var(
      --wzc-camera-navigation-color
    );
    --wzc-camera-navigation-overflow-control-background: transparent;
    --wzc-camera-navigation-overflow-control-hover-background: var(
      --wzc-neutral-control-hover-background
    );
    --wzc-camera-navigation-overflow-count-color: var(
      --wzc-camera-navigation-active-color
    );
    --wzc-camera-navigation-overflow-count-background: var(
      --wzc-camera-navigation-active-background
    );
    --wzc-camera-navigation-block-size: calc(
      var(--wzc-camera-navigation-item-size) + 2 *
        var(--wzc-camera-navigation-padding)
    );
    --wzc-event-list-gap: 0.5rem;
    --wzc-event-list-padding: 0.25rem;
    --wzc-media-day-header-block-size: 1.75rem;
    --wzc-media-day-separator-block-size: 1.25rem;
    --wzc-media-day-header-gap: 0.25rem;
    --wzc-media-day-navigation-size: 1.5rem;
    --wzc-media-day-header-background: transparent;
    --wzc-media-day-header-color: var(--wzc-color-text-2);
    --wzc-media-tile-background: var(--wzc-color-surface-secondary);
    --wzc-media-tile-hover-background: color-mix(
      in srgb,
      var(--wzc-media-tile-background) 92%,
      black
    );
    --wzc-review-tile-block-size: 6.3rem;
    --wzc-event-tile-block-size: 7.2rem;
    --wzc-event-tile-background: var(--wzc-media-tile-background);
    --wzc-event-tile-hover-background: var(--wzc-media-tile-hover-background);
    --wzc-event-tile-border-color: var(--wzc-color-border);
    --wzc-event-tile-border-width: var(--ha-card-border-width, 0px);
    --wzc-event-tile-radius: var(--wzc-radius-card);
    --wzc-event-tile-shadow: var(--wzc-shadow-small);
    --wzc-event-tile-gap: 0.65rem;
    --wzc-event-content-padding: 0.25rem;
    --wzc-event-metadata-column-size: 10.25rem;
    --wzc-event-metadata-safety-inline-size: 7.25rem;
    --wzc-event-thumbnail-inline-size: 12.8rem;
    --wzc-event-thumbnail-radius: var(--wzc-radius-card);
    --wzc-event-thumbnail-placeholder-background: var(
      --wzc-media-placeholder-background
    );
    --wzc-event-thumbnail-placeholder-color: var(--wzc-media-placeholder-color);
    --wzc-event-thumbnail-placeholder-icon-size: 2.75rem;
    --wzc-event-badge-font-size: 0.6875rem;
    --wzc-event-badge-padding: 0.08em 0.45em;
    --wzc-event-metadata-gap: 0.2rem;
    --wzc-event-metadata-row-gap: 0.1rem;
    --wzc-event-metadata-icon-size: 0.75rem;
    --wzc-event-secondary-color: var(--wzc-color-text-2);
    --wzc-event-duration-background: var(--wzc-media-overlay-background);
    --wzc-event-duration-color: var(--wzc-media-overlay-color);
    --wzc-event-action-background: var(--wzc-color-surface);
    --wzc-event-action-color: var(--wzc-color-text-2);
    --wzc-event-action-size: 2.25rem;
    --wzc-event-action-margin: 0.65rem;

    --wzc-recording-color: var(--wzc-color-text-1);
    --wzc-recording-secondary-color: var(--wzc-color-text-2);
    --wzc-recording-list-gap: 0.5rem;
    --wzc-recording-list-padding: 0.25rem;
    --wzc-recording-tile-block-size: 4rem;
    --wzc-export-list-gap: 0.5rem;
    --wzc-export-list-padding: 0.25rem;
    --wzc-export-tile-block-size: 5.75rem;
    --wzc-recording-tile-background: var(--wzc-media-tile-background);
    --wzc-recording-tile-hover-background: var(
      --wzc-media-tile-hover-background
    );
    --wzc-recording-tile-border-color: var(--wzc-color-border);
    --wzc-recording-tile-border-width: var(--ha-card-border-width, 0);
    --wzc-recording-tile-radius: var(--wzc-radius-card);
    --wzc-recording-tile-shadow: var(--wzc-shadow-small);
    --wzc-recording-icon-column-size: 4rem;
    --wzc-recording-icon-background: color-mix(
      in srgb,
      var(--wzc-color-primary) 25%,
      var(--wzc-color-surface-secondary)
    );
    --wzc-recording-icon-color: var(--wzc-color-primary);
    --wzc-recording-icon-size: 1.15rem;
    --wzc-recording-content-padding: 0.5rem;
    --wzc-recording-action-size: 2.25rem;
    --wzc-recording-action-margin: 0.65rem;
    --wzc-recording-action-background: var(--wzc-color-surface);
    --wzc-recording-action-border-color: var(--wzc-color-border-control);
    --wzc-recording-action-color: var(--wzc-color-text-2);
    --wzc-recording-action-hover-color: var(--wzc-color-primary);
    --wzc-recording-skeleton-color: var(--wzc-color-text-3);
    --wzc-activity-thumbnail-outline-width: 2px;
    --wzc-recorded-media-background: var(--wzc-camera-stage);
    --wzc-recorded-media-loading-color: var(--wzc-media-overlay-color);
    --wzc-recorded-media-loading-spinner-track: color-mix(
      in srgb,
      var(--wzc-media-overlay-color) 30%,
      transparent
    );
    --wzc-recorded-media-loading-spinner-accent: var(--wzc-color-primary);
    --wzc-recorded-media-dialog-border: 1px solid var(--wzc-color-border);
    --wzc-recorded-media-dialog-radius: var(--wzc-dialog-radius);
    --wzc-recorded-media-dialog-shadow: var(--wzc-dialog-shadow);
    --wzc-recorded-media-dialog-padding: 0.75rem;
    --wzc-recorded-media-dialog-min-inline-size: min(16rem, calc(100vw - 1rem));
    --wzc-recorded-media-dialog-min-block-size: min(10rem, calc(100dvh - 1rem));
    --wzc-recorded-media-footer-min-block-size: 3.5rem;
    --wzc-recorded-media-footer-action-size: 2.75rem;
    --wzc-recorded-media-footer-action-icon-size: 1.5rem;
    --wzc-recorded-media-resize-handle-size: var(
      --wzc-recorded-media-footer-action-size
    );
    --wzc-recorded-media-close-size: 2.75rem;
    --wzc-recorded-media-close-background: transparent;
    --wzc-recorded-media-close-hover-background: color-mix(
      in srgb,
      var(--wzc-color-text-1) 8%,
      transparent
    );
    --wzc-recorded-media-close-color: var(--wzc-color-text-1);
    --wzc-recorded-media-control-hover-background: var(
      --wzc-color-fill-primary
    );
    --wzc-recorded-transport-background: color-mix(
      in srgb,
      var(--wzc-media-overlay-surface) 82%,
      transparent
    );
    --wzc-recorded-transport-color: var(--wzc-media-overlay-color);
    --wzc-recorded-transport-accent: var(--wzc-color-primary);
    --wzc-recorded-transport-track: color-mix(
      in srgb,
      var(--wzc-media-overlay-color) 45%,
      transparent
    );
    --wzc-recorded-transport-icon-color: #e5e5e5;
    --wzc-recorded-transport-icon-hover-color: #ffffff;
    --wzc-recorded-transport-gap: 0.4rem;
    --wzc-recorded-transport-padding: 0 0.5rem;
    --wzc-recorded-transport-control-size: 44px;
    --wzc-recorded-transport-icon-size: 24px;
    --wzc-recorded-rate-background: var(--wzc-color-surface);
    --wzc-recorded-rate-color: var(--wzc-color-text-1);
    --wzc-recorded-rate-border: var(--wzc-color-border-control);
    --wzc-recorded-rate-shadow: var(--wzc-shadow-small);
    --wzc-recording-scrubber-surface: var(--wzc-color-surface-secondary);
    --wzc-recording-scrubber-text: var(--wzc-color-text-1);
    --wzc-recording-scrubber-control-border: var(--wzc-color-border-control);
    --wzc-recording-scrubber-focus: var(--wzc-color-primary);
    --wzc-recording-scrubber-hover: var(--wzc-color-fill-primary);
    --wzc-media-preview-surface: var(--wzc-color-surface);
    --wzc-media-preview-border: var(--wzc-color-border);
    --wzc-media-preview-shadow: var(--wzc-shadow-medium);
    --wzc-media-preview-radius: 0.45rem;
    --wzc-recording-scrubber-preview-surface: var(--wzc-media-preview-surface);
    --wzc-recording-scrubber-preview-border: var(--wzc-media-preview-border);
    --wzc-recording-scrubber-preview-shadow: var(--wzc-media-preview-shadow);
    --wzc-recording-scrubber-track: #b9efbd;
    --wzc-recording-scrubber-gap: #dddddd;
    --wzc-recording-scrubber-gap-stripe: #b93745;
    --wzc-recording-scrubber-alert: var(--wzc-activity-alert-color);
    --wzc-recording-scrubber-detection: var(--wzc-activity-detection-color);
    --wzc-recording-scrubber-pointer: #ffffff;
    --wzc-recording-scrubber-pointer-outline: #6b6b6b;
    --wzc-recording-scrubber-pointer-text: #252525;
    --wzc-recording-scrubber-tick: rgb(37 37 37 / 22%);
    --wzc-recording-scrubber-radius: var(--wzc-media-preview-radius);
    --wzc-recording-scrubber-track-block-size: 2rem;
    --wzc-recording-segment-excluded: #d9ad91;
    --wzc-recording-segment-selected: #83df9a;
    --wzc-recording-segment-handle: #ef5555;
    --wzc-recording-segment-handle-outline: #9b2323;
    --wzc-recording-segment-handle-accent: #0097d5;
    --wzc-recording-segment-handle-accent-outline: #ffffff;
    --wzc-recording-segment-panel: color-mix(
      in srgb,
      var(--wzc-recording-scrubber-text) 5%,
      var(--wzc-recording-scrubber-surface)
    );
    --wzc-recording-segment-panel-border: var(--wzc-color-border);
    --wzc-recording-segment-button: color-mix(
      in srgb,
      var(--wzc-recording-scrubber-text) 8%,
      var(--wzc-recording-scrubber-surface)
    );
    --wzc-recording-segment-button-border: var(--wzc-color-border-control);
    --wzc-recording-segment-primary: var(--wzc-color-primary);
    --wzc-recording-segment-primary-text: var(--wzc-color-text-reversed);
    --wzc-recording-segment-cancel: var(--wzc-color-error);
    --wzc-stage-stack-navigation-gap: 0.35rem;
    --wzc-stage-stack-navigation-padding: 0.25rem;
    --wzc-toolbar-button-size: 38px;
    --wzc-stage-stack-button-size: var(--wzc-toolbar-button-size);
    --wzc-stage-flex-media-min-block-size: max(
      calc(
        var(--wzc-media-day-header-block-size) + 3 *
          var(--wzc-event-tile-block-size) + 3 * var(--wzc-event-list-gap) +
          var(--wzc-media-day-header-gap) + var(--wzc-event-list-padding)
      ),
      calc(
        var(--wzc-media-day-header-block-size) + 3 *
          var(--wzc-recording-tile-block-size) + 3 *
          var(--wzc-recording-list-gap) + var(--wzc-media-day-header-gap) +
          var(--wzc-recording-list-padding)
      ),
      calc(
        var(--wzc-media-day-header-block-size) + 3 *
          var(--wzc-export-tile-block-size) + 3 * var(--wzc-export-list-gap) +
          2 * var(--wzc-export-list-padding)
      )
    );
    --wzc-stage-flex-stack-min-block-size: var(
      --wzc-stage-flex-media-min-block-size
    );
    --wzc-stage-stack-button-color: var(--wzc-color-text-2);
    --wzc-stage-stack-button-hover-color: var(--wzc-color-primary);
    --wzc-stage-stack-button-background: var(
      --secondary-background-color,
      color-mix(
        in srgb,
        var(--wzc-color-surface-secondary) 88%,
        var(--wzc-stage-stack-button-color)
      )
    );
    --wzc-stage-stack-button-active-color: var(--wzc-color-text-reversed);
    --wzc-stage-stack-button-active-background: var(--wzc-color-primary);
    --wzc-stage-stack-icon-size: 22px;
    --wzc-capability-control-color: var(--wzc-color-text-2);
    --wzc-capability-control-background: var(--wzc-color-surface-secondary);
    --wzc-capability-control-border-color: transparent;
    --wzc-capability-control-hover-color: var(--wzc-color-primary);
    --wzc-capability-control-hover-background: var(
      --wzc-color-surface-secondary
    );
    --wzc-capability-control-active-color: var(--wzc-color-text-reversed);
    --wzc-capability-control-active-background: var(--wzc-color-primary);
    --wzc-stage-resize-handle-visibility: visible;
    --wzc-camera-navigation-item-padding: 1rem;
    --wzc-talk-connected-color: var(--ha-color-green-50, #34d399);
    --wzc-talk-connecting-color: var(--ha-color-blue-50, #3b82f6);
    --wzc-talk-muted-color: var(--wzc-activity-detection-color);
    --wzc-talk-panel-color: var(--wzc-capability-control-color);
    --wzc-talk-panel-opacity: 94%;
    --wzc-talk-panel-background: color-mix(
      in srgb,
      var(--wzc-capability-control-background) var(--wzc-talk-panel-opacity),
      transparent
    );
    --wzc-talk-panel-border-color: var(--wzc-capability-control-border-color);
    --wzc-talk-panel-inline-size: 132px;
    --wzc-talk-active-button-size: 44px;
    --wzc-talk-wave-incoming-color: var(--ha-color-blue-40, #60a5fa);
    --wzc-talk-wave-outgoing-color: var(--ha-color-purple-40, #c084fc);
    --wzc-ptz-panel-size: 5.5rem;
    --wzc-ptz-pad-arrow-size: 18%;
    --wzc-ptz-pad-arrow-offset: 15%;
    --wzc-ptz-pad-center-size: 34%;
    --wzc-ptz-pad-zoom-font-size: clamp(1rem, 5cqi, 1.75rem);
    --wzc-ptz-overlay-pad-center-background: var(--wzc-media-overlay-surface);
    --wzc-ptz-overlay-pad-center-hover-background: var(--wzc-color-primary);
    --wzc-ptz-overlay-pad-background: transparent;
    --wzc-ptz-overlay-pad-color: var(--wzc-media-overlay-color);
    --wzc-ptz-overlay-pad-button-background: var(
      --wzc-media-overlay-background
    );
    --wzc-ptz-overlay-pad-divider-color: var(--wzc-media-overlay-border-color);
    --wzc-ptz-overlay-pad-hover-background: var(
      --wzc-media-overlay-hover-background
    );
    --wzc-ptz-overlay-pad-active-background: var(
      --wzc-media-overlay-hover-background
    );
    --wzc-ptz-overlay-pad-active-color: var(--wzc-color-on-primary);
    --wzc-ptz-overlay-pad-shadow: var(--wzc-media-overlay-shadow);
    --wzc-ptz-panel-module-background: var(--wzc-color-surface-secondary);
    --wzc-ptz-panel-module-radius: var(--wzc-radius-card);
    --wzc-ptz-panel-module-gap: clamp(0.75rem, 3cqi, 1.5rem);
    --wzc-ptz-panel-module-padding: clamp(0.5rem, 2cqi, 1rem)
      clamp(1rem, 4cqi, 2rem);
    --wzc-ptz-panel-module-min-block-size: 18rem;
    --wzc-ptz-panel-module-control-size: clamp(10rem, 42cqi, 17rem);
    --wzc-ptz-module-pad-background: var(--wzc-ptz-module-pad-divider-color);
    --wzc-ptz-module-pad-color: var(--wzc-color-text-1);
    --wzc-ptz-module-pad-button-background: var(--wzc-color-surface-secondary);
    --wzc-ptz-module-pad-center-background: var(--wzc-color-surface);
    --wzc-ptz-module-pad-divider-color: var(--wzc-color-border-control);
    --wzc-ptz-module-pad-hover-background: var(--wzc-color-fill-primary);
    --wzc-ptz-module-pad-active-background: var(--wzc-color-primary);
    --wzc-ptz-module-pad-active-color: var(--wzc-color-on-primary);
    --wzc-ptz-module-pad-shadow: var(--wzc-shadow-medium);
    --wzc-ptz-preset-gap: clamp(0.5rem, 2cqi, 1rem);
    --wzc-ptz-preset-min-inline-size: min(8rem, 100%);
    --wzc-ptz-preset-block-size: 2.75rem;
    --wzc-ptz-preset-inline-padding: 1rem;
    --wzc-ptz-preset-color: var(--wzc-color-text-1);
    --wzc-ptz-preset-background: var(--wzc-color-surface);
    --wzc-ptz-preset-border-color: var(--wzc-color-border-control);
    --wzc-ptz-preset-hover-background: var(--wzc-color-fill-primary);
    --wzc-ptz-preset-radius: var(--wzc-radius-pill);
    --wzc-light-fill-color: var(--wzc-color-primary);
    --wzc-light-panel-background: var(--wzc-popover-background);
    --wzc-light-panel-backdrop-filter: var(--wzc-popover-backdrop-filter);
    --wzc-light-panel-border-color: var(--wzc-color-border);
    --wzc-light-panel-color: var(--wzc-color-text-1);
    --wzc-light-panel-radius: var(--wzc-popover-radius);
    --wzc-light-panel-shadow: var(--wzc-popover-shadow);
    --wzc-light-power-active-color: var(--wzc-color-primary);
    --wzc-light-slider-background: var(--ha-color-neutral-90, #e6e6e6);
    --wzc-light-slider-block-size: 10rem;
    --wzc-light-slider-thickness: 4.375rem;

    --wzc-accordion-background: var(--wzc-color-background);
    --wzc-accordion-header-color: var(--wzc-color-text-1);
    --wzc-accordion-header-open-color: var(--wzc-color-primary);
    --wzc-accordion-header-open-background: var(--wzc-color-surface-secondary);
    --wzc-accordion-header-hover-background: var(--wzc-color-fill-primary);
    --wzc-accordion-border-color: var(--wzc-color-border-control);
    --wzc-accordion-radius: var(--wzc-radius-large);

    --wzc-sortable-gap: 0.5rem;
    --wzc-sortable-color: var(--wzc-color-text-1);
    --wzc-sortable-background: var(--wzc-color-surface-secondary);
    --wzc-sortable-border-color: var(--wzc-color-border-control);
    --wzc-sortable-accent-color: var(--wzc-color-primary);
    --wzc-sortable-handle-color: var(--wzc-color-text-2);
    --wzc-sortable-handle-background: var(--wzc-color-background);
    --wzc-sortable-radius: var(--wzc-radius-large);
    --wzc-sortable-shadow: none;

    --wzc-badge-neutral-background: var(--ha-color-neutral-60, #777777);
    --wzc-badge-neutral-color: var(--ha-color-neutral-95, #f5f5f5);
    --wzc-badge-blue-background: var(--ha-color-blue-60, #3b82f6);
    --wzc-badge-blue-color: var(--ha-color-neutral-100, #ffffff);
    --wzc-badge-green-background: var(--ha-color-green-60, #10b981);
    --wzc-badge-green-color: var(--ha-color-neutral-100, #ffffff);
    --wzc-badge-amber-background: var(--ha-color-amber-60, #f59e0b);
    --wzc-badge-amber-color: var(--ha-color-neutral-05, #111111);
    --wzc-badge-warning-background: var(--wzc-color-warning);
    --wzc-badge-warning-color: var(--wzc-color-on-warning);
    --wzc-badge-danger-background: var(--wzc-color-error);
    --wzc-badge-danger-color: var(--wzc-color-on-error);
    --wzc-badge-success-background: var(--wzc-color-success);
    --wzc-badge-success-color: var(--wzc-color-on-success);
    --wzc-badge-alert-background: var(--wzc-activity-alert-color);
    --wzc-badge-alert-color: var(--wzc-color-on-error);
    --wzc-badge-detection-background: var(--wzc-activity-detection-color);
    --wzc-badge-detection-color: var(--wzc-color-on-warning);
    --wzc-badge-red-background: var(--ha-color-red-60, #ef4444);
    --wzc-badge-red-color: var(--ha-color-neutral-100, #ffffff);
    --wzc-badge-cyan-background: var(--ha-color-cyan-60, #22d3ee);
    --wzc-badge-cyan-color: var(--ha-color-neutral-05, #111111);
    --wzc-badge-emerald-background: var(--ha-color-green-50, #34d399);
    --wzc-badge-emerald-color: var(--ha-color-neutral-05, #111111);
    --wzc-badge-indigo-background: var(--ha-color-indigo-50, #818cf8);
    --wzc-badge-indigo-color: var(--ha-color-neutral-05, #111111);
    --wzc-badge-orange-background: var(--ha-color-orange-60, #f97316);
    --wzc-badge-orange-color: var(--ha-color-neutral-100, #ffffff);
    --wzc-badge-pink-background: var(--ha-color-pink-50, #f472b6);
    --wzc-badge-pink-color: var(--ha-color-neutral-05, #111111);
    --wzc-badge-purple-background: var(--ha-color-purple-60, #a855f7);
    --wzc-badge-purple-color: var(--ha-color-neutral-100, #ffffff);
    --wzc-badge-rose-background: var(--ha-color-red-40, #fb7185);
    --wzc-badge-rose-color: var(--ha-color-neutral-05, #111111);
    --wzc-badge-yellow-background: var(--ha-color-yellow-60, #eab308);
    --wzc-badge-yellow-color: var(--ha-color-neutral-05, #111111);

    --wzc-toast-error-color: var(--wzc-color-error);
    --wzc-toast-error-background: var(--wzc-color-fill-error-quiet);
    --wzc-toast-warning-color: var(--wzc-color-warning);
    --wzc-toast-warning-background: var(--wzc-color-fill-warning-quiet);
    --wzc-toast-success-color: var(--wzc-color-success);
    --wzc-toast-success-background: var(--wzc-color-fill-success-quiet);
    --wzc-toast-radius: var(--wzc-radius-large);
  }

  :host([data-theme-mode="dark"]) {
    --wzc-editor-dialog-background: var(
      --primary-background-color,
      var(--ha-color-surface-default, var(--wzc-color-surface))
    );
    color-scheme: dark;
  }

  :host([data-theme-mode="light"]) {
    color-scheme: light;
  }
`;
