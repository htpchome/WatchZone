interface HomeAssistantButton extends HTMLElement {
  readonly updateComplete?: Promise<unknown>;
}

/** HA forwards button focus, but some versions keep popup ARIA on the host. */
export async function syncHomeAssistantButtonPopup(
  trigger: HomeAssistantButton,
): Promise<void> {
  await trigger.updateComplete;
  if (!trigger.isConnected) return;

  const button = trigger.shadowRoot?.querySelector<HTMLButtonElement>(
    'button[part~="base"]',
  );
  if (!button) return;

  for (const attribute of ["aria-haspopup", "aria-expanded"]) {
    const value = trigger.getAttribute(attribute);
    if (value !== null && button.getAttribute(attribute) !== value)
      button.setAttribute(attribute, value);
  }

  const root = trigger.getRootNode();
  const controls = trigger.getAttribute("aria-controls");
  if (
    "ariaControlsElements" in button &&
    root instanceof ShadowRoot &&
    controls
  ) {
    const popup = root.getElementById(controls);
    if ((button.ariaControlsElements?.[0] ?? null) !== popup)
      button.ariaControlsElements = popup ? [popup] : null;
  }
}
