import type { ReactiveController, ReactiveControllerHost } from "lit";
import {
  PREVIEW_GRID_MAX_COLUMNS,
  PREVIEW_GRID_NARROW_MAX_COLUMNS,
  PREVIEW_GRID_PHONE_MAX_COLUMNS,
} from "../../../core/config";
import { RESPONSIVE_WIDTHS } from "../../../core/responsive-widths";

/** Preview density follows its actual container, independently of client identity. */
export function previewGridProfile(width: number) {
  if (width < RESPONSIVE_WIDTHS.wide) {
    const compact = width <= RESPONSIVE_WIDTHS.compact;
    return {
      key: compact ? "compact" : "medium",
      maxColumns: compact
        ? PREVIEW_GRID_PHONE_MAX_COLUMNS
        : PREVIEW_GRID_NARROW_MAX_COLUMNS,
      toggle: compact,
    } as const;
  }
  const extraWide = width >= RESPONSIVE_WIDTHS.extraWide;
  return {
    key: extraWide ? "extraWide" : "wide",
    maxColumns: PREVIEW_GRID_MAX_COLUMNS,
    toggle: false,
  } as const;
}

type Profile = ReturnType<typeof previewGridProfile>;

export class PreviewGridController implements ReactiveController {
  public profile: Profile = previewGridProfile(0);
  private _defaultColumns = 2;
  private readonly _choices = new Map<Profile["key"], number>();
  private _observer?: ResizeObserver;

  public constructor(
    private readonly _host: HTMLElement & ReactiveControllerHost,
  ) {
    _host.addController(this);
  }

  public get columns(): number {
    return (
      this._choices.get(this.profile.key) ??
      Math.min(this._defaultColumns, this.profile.maxColumns)
    );
  }

  public configureDefault(columns: number): void {
    if (columns === this._defaultColumns) return;
    this._defaultColumns = columns;
    this._choices.clear();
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
