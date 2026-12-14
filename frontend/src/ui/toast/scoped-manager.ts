import type { ReactiveControllerHost } from "lit";
import { ToastManager, type ToastOptions, type ToastSeverity } from "./manager";

/** Retires notices and their timers when the feature's displayed resource changes. */
export class ScopedToastManager extends ToastManager {
  private _scope?: string;
  public constructor(
    host: ReactiveControllerHost,
    private readonly _currentScope: () => string | undefined,
  ) {
    super(host);
  }
  public hostUpdate(): void {
    this._syncScope();
  }
  public override show(
    severity: ToastSeverity,
    message: string,
    options: ToastOptions = {},
  ): string {
    this._syncScope();
    return super.show(severity, message, options);
  }
  private _syncScope(): void {
    const scope = this._currentScope();
    if (scope === this._scope) return;
    this._scope = scope;
    this.clear();
  }
}
