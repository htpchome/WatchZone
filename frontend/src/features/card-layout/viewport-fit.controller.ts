import type { ReactiveController, ReactiveControllerHost } from "lit";
import { composedParentElement } from "../../core/composed-tree";

const FIT_BLOCK_SIZE_PROPERTY = "--wzc-fit-viewport-block-size";

function pixels(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Restore ancestor scrolling and reserve trailing layout space in one walk. */
function layoutOffsets(host: HTMLElement): number {
  let offset =
    host.getBoundingClientRect().top +
    window.scrollY +
    pixels(getComputedStyle(host).marginBlockEnd);
  let parent = composedParentElement(host);
  while (parent && parent !== document.documentElement) {
    const style = getComputedStyle(parent);
    offset += pixels(style.paddingBlockEnd);
    if (parent === document.body) {
      offset += pixels(style.marginBlockEnd);
      break;
    }
    offset += parent.scrollTop;
    parent = composedParentElement(parent);
  }
  return offset;
}

/** Keeps the card inside the visible viewport from its real HA layout offset. */
export class ViewportFitController implements ReactiveController {
  private _blockSize?: number;
  private _compensateBrowserChrome = false;
  private _enabled = false;
  private _layoutViewport = false;
  private _connected = false;
  private _frame?: number;
  private readonly _resizeObserver =
    typeof ResizeObserver === "undefined"
      ? undefined
      : new ResizeObserver(() => this._scheduleMeasure());

  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _onMeasure?: () => void,
  ) {
    _host.addController(this);
  }

  public get blockSize(): number | undefined {
    return this._blockSize;
  }

  /** Keep native rotation's final layout allocation while visual bounds catch up. */
  public useLayoutViewport(active: boolean): void {
    this._layoutViewport = active;
    this._measure();
  }

  public configure(enabled: boolean, compensateBrowserChrome = false): void {
    if (
      enabled === this._enabled &&
      compensateBrowserChrome === this._compensateBrowserChrome
    ) {
      if (enabled) this._scheduleMeasure();
      return;
    }
    this._enabled = enabled;
    this._compensateBrowserChrome = compensateBrowserChrome;
    if (!this._connected) return;
    if (enabled) {
      this._observe();
      this._scheduleMeasure();
    } else {
      this._release();
    }
  }

  public hostConnected(): void {
    this._connected = true;
    if (!this._enabled) return;
    this._observe();
    this._scheduleMeasure();
  }

  public hostUpdated(): void {
    if (this._enabled) this._scheduleMeasure();
  }

  public hostDisconnected(): void {
    this._connected = false;
    this._release();
  }

  private readonly _scheduleMeasure = (): void => {
    if (!this._connected || !this._enabled || this._frame !== undefined) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = undefined;
      this._measure();
    });
  };

  private _measure(): void {
    if (!this._connected || !this._enabled) return;
    const viewport = window.visualViewport;
    const viewportBottom = this._layoutViewport
      ? window.innerHeight
      : (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight);
    const hostStyle = getComputedStyle(this._host);
    const browserChromeCompensation = this._compensateBrowserChrome
      ? pixels(hostStyle.getPropertyValue("--wzc-mobile-bottom-underlap"))
      : 0;
    const blockSize = Math.max(
      0,
      Math.floor(
        viewportBottom - layoutOffsets(this._host) - browserChromeCompensation,
      ),
    );
    // With no visible space below the initial position, use the normal
    // viewport allocation so a dashboard can scroll to a usable card.
    this._blockSize = blockSize || undefined;
    if (blockSize)
      this._host.style.setProperty(FIT_BLOCK_SIZE_PROPERTY, `${blockSize}px`);
    else this._host.style.removeProperty(FIT_BLOCK_SIZE_PROPERTY);
    this._onMeasure?.();
  }

  private _observe(): void {
    window.addEventListener("resize", this._scheduleMeasure);
    window.visualViewport?.addEventListener("resize", this._scheduleMeasure);
    this._resizeObserver?.observe(this._host);
    let parent = composedParentElement(this._host);
    while (parent && parent !== document.documentElement) {
      this._resizeObserver?.observe(parent);
      if (parent === document.body) break;
      parent = composedParentElement(parent);
    }
  }

  private _release(): void {
    window.removeEventListener("resize", this._scheduleMeasure);
    window.visualViewport?.removeEventListener("resize", this._scheduleMeasure);
    this._resizeObserver?.disconnect();
    if (this._frame !== undefined) {
      cancelAnimationFrame(this._frame);
      this._frame = undefined;
    }
    this._layoutViewport = false;
    this._blockSize = undefined;
    this._host.style.removeProperty(FIT_BLOCK_SIZE_PROPERTY);
  }
}
