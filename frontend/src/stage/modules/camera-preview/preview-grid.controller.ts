import type { ReactiveController, ReactiveControllerHost } from "lit";
import { RESPONSIVE_WIDTHS } from "../../../core/responsive-widths";

/** Preview density follows its actual container, independently of client identity. */
export function previewGridProfile(width: number) {
  if (width <= RESPONSIVE_WIDTHS.compact)
    return {
      key: "compact",
      defaultColumns: 2,
      maxColumns: 2,
      toggle: true,
    } as const;
  if (width < RESPONSIVE_WIDTHS.wide)
    return {
      key: "medium",
      defaultColumns: 2,
      maxColumns: 3,
      toggle: false,
    } as const;
  if (width < RESPONSIVE_WIDTHS.extraWide)
    return {
      key: "wide",
      defaultColumns: 3,
      maxColumns: 5,
      toggle: false,
    } as const;
  return {
    key: "extraWide",
    defaultColumns: 4,
    maxColumns: 5,
    toggle: false,
  } as const;
}

type Profile = ReturnType<typeof previewGridProfile>;

export class PreviewGridController implements ReactiveController {
  public profile: Profile = previewGridProfile(0);
  private readonly _choices = new Map<Profile["key"], number>();
  private _observer?: ResizeObserver;

  public constructor(
    private readonly _host: HTMLElement & ReactiveControllerHost,
  ) {
    _host.addController(this);
  }

  public get columns(): number {
    return this._choices.get(this.profile.key) ?? this.profile.defaultColumns;
  }

  public setColumns(columns: number): void {
    const next = Math.max(1, Math.min(this.profile.maxColumns, columns));
    if (next === this.columns) return;
    this._choices.set(this.profile.key, next);
    this._host.requestUpdate();
  }

  public hostConnected(): void {
    this._measure();
    if (typeof ResizeObserver !== "undefined") {
      this._observer = new ResizeObserver(([entry]) => {
        if (entry) this._resize(entry.contentRect.width);
      });
      this._observer.observe(this._host);
    } else window.addEventListener("resize", this._measure);
  }

  public hostDisconnected(): void {
    this._observer?.disconnect();
    this._observer = undefined;
    window.removeEventListener("resize", this._measure);
  }

  private readonly _measure = (): void => {
    this._resize(this._host.getBoundingClientRect().width);
  };

  private _resize(width: number): void {
    if (width <= 0) return;
    const profile = previewGridProfile(width);
    if (profile.key === this.profile.key) return;
    this.profile = profile;
    this._host.requestUpdate();
  }
}
