import type { HomeAssistant } from "../../core/home-assistant";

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
        (target.hasAttribute("main-title") &&
          target.getRootNode() === root.shadowRoot)),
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
  const root = surface.getRootNode();
  return root instanceof ShadowRoot
    ? root.querySelector<HTMLElement>("hui-view-container")
    : null;
}

/** Export the existing viewport to a document-scoped snapshot name. */
export function exposeDashboardTransitionPart(
  viewport: HTMLElement,
  name: string,
): () => void {
  const restore: (() => void)[] = [];
  if (!viewport.part.contains(name)) {
    viewport.part.add(name);
    restore.push(() => viewport.part.remove(name));
  }
  let root = viewport.getRootNode();
  while (root instanceof ShadowRoot) {
    const host = root.host;
    root = host.getRootNode();
    if (!(root instanceof ShadowRoot)) break;
    const previous = host.getAttribute("exportparts") ?? "";
    if (previous.split(",").some((part) => part.trim() === name)) continue;
    host.setAttribute("exportparts", previous ? `${previous}, ${name}` : name);
    restore.push(() => {
      const remaining = (host.getAttribute("exportparts") ?? "")
        .split(",")
        .filter((part) => part.trim() !== name)
        .join(",")
        .trim();
      if (remaining) host.setAttribute("exportparts", remaining);
      else host.removeAttribute("exportparts");
    });
  }
  return () => restore.forEach((release) => release());
}
