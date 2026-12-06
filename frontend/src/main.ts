import {
  APP_BUILD,
  APP_NAME,
  APP_VERSION,
  CARD_TAG,
  RUNTIME_DIAGNOSTICS_KEY,
} from "./core/constants";
import { getLiveStartupTimings } from "./core/live-startup-diagnostics";

const activeCard = customElements.get(CARD_TAG) as
  (CustomElementConstructor & { readonly appVersion?: string }) | undefined;
const activeCardVersion = activeCard?.appVersion ?? null;
const runtime = window as unknown as Record<string, unknown>;
runtime[RUNTIME_DIAGNOSTICS_KEY] = Object.freeze({
  activeCardVersion,
  build: APP_BUILD,
  getLiveStartupTimings,
  version: APP_VERSION,
});

console.info(
  "%c%s%c v%s",
  "background:Highlight;color:HighlightText;padding:2px",
  APP_NAME,
  "",
  APP_VERSION,
);

export { DashboardCard } from "./card/camera-optics-card";
