import {
  nativeBadgeBackgroundKey,
  nativeBadgeBorderKeys,
  nativeBadgeColorKeys,
} from "../../styles/theme-tokens";

export function nativeBadgeAppearance(
  size: "small" | "medium" | "large" = "medium",
  theme = false,
  fontSize = "1em",
): Record<string, string> {
  const scale = size === "small" ? 0.5 : size === "large" ? 1 : 0.75;
  const styles = {
    "font-size": scale === 1 ? fontSize : `calc(${fontSize} * ${scale})`,
  };
  if (theme) return styles;
  return {
    ...styles,
    [nativeBadgeBackgroundKey]: "var(--wzc-media-overlay-background)",
    ...Object.fromEntries(
      nativeBadgeColorKeys.map((key) => [
        key,
        "var(--wzc-media-overlay-color)",
      ]),
    ),
    ...Object.fromEntries(
      nativeBadgeBorderKeys.map((key) => [
        key,
        "var(--wzc-media-overlay-border-color)",
      ]),
    ),
  };
}
