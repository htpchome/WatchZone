import type { HomeAssistant } from "./home-assistant";

/** Narrow access to the dashboard host when there is no CameraOptics card. */
export function dashboardHost() {
  return document.querySelector<
    HTMLElement & { hass?: Pick<HomeAssistant, "callWS" | "connection"> }
  >("home-assistant");
}

export function homeAssistantMenuOpen(): boolean {
  const shell = dashboardHost()?.shadowRoot?.querySelector(
    "home-assistant-main",
  );
  const drawer = shell?.shadowRoot?.querySelector<
    HTMLElement & { open?: boolean }
  >("ha-drawer");
  return drawer?.open === true || drawer?.hasAttribute("open") === true;
}

export function dashboardContent(
  path: readonly EventTarget[],
): Element | undefined {
  const root = path.find(
    (target): target is Element =>
      target instanceof Element && target.localName === "hui-root",
  );
  const lovelace = root as
    | (Element & {
        embedded?: boolean;
        lovelace?: { editMode?: boolean };
      })
    | undefined;
  if (!root || lovelace?.embedded || lovelace?.lovelace?.editMode)
    return undefined;
  return path.find(
    (target): target is Element =>
      target instanceof Element &&
      (target.localName === "hui-view" ||
        (target.getRootNode() === root.shadowRoot &&
          (target.localName === "hui-view-container" ||
            target.hasAttribute("main-title")))),
  );
}

export function navigateToDashboardView(path: string): void {
  history.pushState(
    { from: `${location.pathname}${location.search}${location.hash}` },
    "",
    path,
  );
  window.dispatchEvent(
    new CustomEvent("location-changed", { detail: { replace: false } }),
  );
}

export function dashboardViewContainer(surface: Element): HTMLElement | null {
  if (surface.localName === "hui-view-container") return surface as HTMLElement;
  const root = surface.getRootNode();
  return root instanceof ShadowRoot
    ? root.querySelector<HTMLElement>("hui-view-container")
    : null;
}
