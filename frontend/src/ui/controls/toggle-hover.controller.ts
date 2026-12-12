import type { ReactiveController, ReactiveControllerHost } from "lit";

/** Lets a toggled-off control show its off state until the pointer leaves. */
export class ToggleHoverController implements ReactiveController {
  public suppressed = false;

  public constructor(private readonly _host: ReactiveControllerHost) {
    _host.addController(this);
  }

  public suppress(event: Event): void {
    if (!(event.currentTarget as HTMLElement).matches(":hover")) return;
    this.suppressed = true;
    this._host.requestUpdate();
  }

  public readonly handlePointerLeave = (): void => {
    if (!this.suppressed) return;
    this.suppressed = false;
    this._host.requestUpdate();
  };

  public hostDisconnected(): void {
    this.suppressed = false;
  }
}
