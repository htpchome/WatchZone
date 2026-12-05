/** Adapt the native HA switch's change event to the editor's typed draft input. */
export function booleanControlValueChanged(event: Event): void {
  event.stopPropagation();
  const control = event.currentTarget as HTMLElement & { checked: boolean };
  control.dispatchEvent(
    new CustomEvent("value-changed", {
      bubbles: true,
      composed: true,
      detail: { value: control.checked },
    }),
  );
}
