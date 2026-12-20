import { html } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import type { BadgeVariant } from "../badge";
import { distinctBadgeColorsForLabels, type BadgeColor } from "../badge/colors";

export interface ActivityBadgePresentation {
  readonly color?: BadgeColor;
  readonly label: string;
  readonly variant?: BadgeVariant;
}

export interface ActivityBadgeTypePresentation {
  readonly label: string;
  readonly variant: BadgeVariant;
}

/** Canonical activity badge order and color policy shared by tiles and media. */
export function activityBadgePresentations(
  cameraLabel: string | undefined,
  objectLabels: readonly string[],
  typeBadge: ActivityBadgeTypePresentation | undefined,
): readonly ActivityBadgePresentation[] {
  const coloredLabels = [
    ...(cameraLabel ? [cameraLabel] : []),
    ...objectLabels,
  ];
  const colors = distinctBadgeColorsForLabels(
    coloredLabels,
    typeBadge ? [reservedColor(typeBadge.variant)] : [],
  );
  return [
    ...coloredLabels.map((label, index) => ({
      color: colors[index] ?? "neutral",
      label,
    })),
    ...(typeBadge ? [typeBadge] : []),
  ];
}

export function renderActivityBadge(
  { label, variant, color }: ActivityBadgePresentation,
  index?: number,
) {
  return html`<wzc-badge
    data-badge-index=${ifDefined(index)}
    shape="pill"
    size="small"
    variant=${ifDefined(variant)}
    color=${ifDefined(color)}
    >${label}</wzc-badge
  >`;
}

function reservedColor(variant: BadgeVariant): BadgeColor {
  if (variant === "alert" || variant === "danger") return "red";
  if (variant === "detection" || variant === "warning") return "amber";
  if (variant === "success") return "green";
  if (variant === "accent") return "blue";
  return "neutral";
}

export function capitalizeActivityLabels(
  labels: readonly string[],
  locale?: string,
): string[] {
  return labels.map((label) => capitalizeBadgeText(label, locale));
}

export function capitalizeBadgeText(value: string, locale?: string): string {
  const characters = Array.from(value.trim());
  const first = characters.shift();
  return first
    ? `${first.toLocaleUpperCase(locale)}${characters.join("")}`
    : "";
}
