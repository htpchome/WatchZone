const SETTLE_INTERVAL_MS = 64;
const MINIMUM_SETTLE_MS = 240;

function pixels(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export interface CompanionStageGeometry {
  readonly safeBottom: number;
  readonly safeLeft: number;
  readonly safeRight: number;
  readonly safeTop: number;
  readonly viewportHeight: number;
  readonly viewportLeft: number;
  readonly viewportTop: number;
  readonly viewportWidth: number;
}

/** Presents coherent native bounds promptly, then reports settled FLIP geometry. */
export class CompanionRotationSettlement {
  private _signature?: string;
  private _presented?: string;
  private _refresh?: () => void;
  private _startedAt = 0;
  private _timer?: number;

  public constructor(
    private readonly _host: HTMLElement,
    private readonly _mirrorInlineInsets: boolean,
  ) {}

  public start(
    boundary: HTMLElement,
    portrait: boolean,
    present: (geometry: CompanionStageGeometry) => void,
    settled: (geometry: CompanionStageGeometry) => void,
  ): void {
    this.cancel();
    this._startedAt = performance.now();
    this._refresh = () => this._measure(boundary, portrait, present, settled);
    this.refresh();
  }

  public refresh(): void {
    this._refresh?.();
  }

  public cancel(): void {
    if (this._timer !== undefined) clearTimeout(this._timer);
    this._timer = undefined;
    this._startedAt = 0;
    this._signature = undefined;
    this._presented = undefined;
    this._refresh = undefined;
  }

  private _measure(
    boundary: HTMLElement,
    portrait: boolean,
    present: (geometry: CompanionStageGeometry) => void,
    settled: (geometry: CompanionStageGeometry) => void,
  ): void {
    if (this._timer !== undefined) clearTimeout(this._timer);
    this._timer = undefined;
    if (!this._startedAt || !boundary.isConnected) return;
    const style = getComputedStyle(this._host);
    const reportedLeft = pixels(
      style.getPropertyValue("--wzc-safe-area-inset-left"),
    );
    const reportedRight = pixels(
      style.getPropertyValue("--wzc-safe-area-inset-right"),
    );
    const mirroredInlineInset = Math.max(reportedLeft, reportedRight);
    const viewport = window.visualViewport;
    const geometry: CompanionStageGeometry = {
      safeBottom: pixels(
        style.getPropertyValue("--wzc-safe-area-inset-bottom"),
      ),
      safeLeft: this._mirrorInlineInsets ? mirroredInlineInset : reportedLeft,
      safeRight: this._mirrorInlineInsets ? mirroredInlineInset : reportedRight,
      safeTop: pixels(style.getPropertyValue("--wzc-safe-area-inset-top")),
      viewportHeight: viewport?.height ?? window.innerHeight,
      viewportLeft: viewport?.offsetLeft ?? 0,
      viewportTop: viewport?.offsetTop ?? 0,
      viewportWidth: viewport?.width ?? window.innerWidth,
    };
    const layoutMatches = window.innerWidth <= window.innerHeight === portrait;
    const presentation = `${window.innerWidth}:${window.innerHeight}:${geometry.safeLeft}:${geometry.safeRight}:${geometry.safeTop}:${geometry.safeBottom}`;
    if (layoutMatches && presentation !== this._presented) {
      this._presented = presentation;
      present({
        ...geometry,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        viewportLeft: 0,
        viewportTop: 0,
      });
    }
    const hostBounds = this._host.getBoundingClientRect();
    const signature = `${boundary.getBoundingClientRect().width}:${hostBounds.left}:${hostBounds.top}:${hostBounds.height}:${style.getPropertyValue("--wzc-fit-viewport-block-size")}:${geometry.viewportLeft}:${geometry.viewportTop}:${geometry.viewportWidth}:${geometry.viewportHeight}:${geometry.safeLeft}:${geometry.safeRight}:${geometry.safeTop}:${geometry.safeBottom}`;
    if (
      layoutMatches &&
      Math.abs(geometry.viewportWidth - window.innerWidth) <= 1 &&
      Math.abs(geometry.viewportHeight - window.innerHeight) <= 1 &&
      signature === this._signature &&
      performance.now() - this._startedAt >= MINIMUM_SETTLE_MS
    ) {
      this.cancel();
      settled(geometry);
      return;
    }
    this._signature = signature;
    this._timer = window.setTimeout(
      () => this._measure(boundary, portrait, present, settled),
      SETTLE_INTERVAL_MS,
    );
  }
}
