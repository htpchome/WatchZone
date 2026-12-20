import {
  html,
  LitElement,
  type ReactiveController,
  type ReactiveControllerHost,
} from "lit";

import { SCROLL_TOP_TAG } from "../../core/constants";
import {
  motionDurations,
  motionEasings,
  reducedMotionRequested,
} from "../motion";
import { OwnedValueMotion } from "../motion/value";
import { scrollTopStyles } from "./scroll-top.styles";

const MIN_SCROLL_TOP_OFFSET = 64;

/** Returns whether a bounded media viewport has passed about two tiles. */
export function shouldShowScrollTop(scroller: HTMLElement): boolean {
  const maximumScroll = scroller.scrollHeight - scroller.clientHeight;
  if (maximumScroll <= 1) return false;
  const tile = scroller.querySelector<HTMLElement>(".tile");
  const tileHeight = tile?.getBoundingClientRect().height ?? 0;
  const preferredThreshold = Math.max(MIN_SCROLL_TOP_OFFSET, tileHeight * 2);
  return scroller.scrollTop >= Math.min(preferredThreshold, maximumScroll);
}

/** Keeps one retained media viewport's Top action synchronized across reconnects. */
export class ScrollTopVisibilityController implements ReactiveController {
  public visible = false;
  private _frame?: number;
  private _renderOnConnect = false;
  private readonly _scrollMotion = new OwnedValueMotion();

  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _getScroller: () => HTMLElement | null,
  ) {
    _host.addController(this);
  }

  public hostConnected(): void {
    if (this._renderOnConnect) {
      this._renderOnConnect = false;
      this._host.requestUpdate();
    }
    this.schedule();
  }

  public hostUpdated(): void {
    this.schedule();
  }

  public hostDisconnected(): void {
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    this._frame = undefined;
    this._scrollMotion.cancel();
    if (this.visible) {
      this.visible = false;
      this._renderOnConnect = true;
    }
  }

  public schedule(): void {
    if (this._frame !== undefined) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = undefined;
      if (this._host.isConnected) this.sync();
    });
  }

  public sync(scroller: HTMLElement | null = this._getScroller()): void {
    const visible = scroller ? shouldShowScrollTop(scroller) : false;
    if (visible === this.visible) return;
    this.visible = visible;
    this._host.requestUpdate();
  }

  /** Returns the owned viewport to its beginning through the shared Motion boundary. */
  public scrollToTop(scroller: HTMLElement | null = this._getScroller()): void {
    this.scrollTo(0, scroller);
  }

  public reveal(item: HTMLElement | null): void {
    const scroller = this._getScroller();
    if (!item || !scroller) return;
    const viewport = scroller.getBoundingClientRect();
    const row = item.getBoundingClientRect();
    if (row.top < viewport.top || row.bottom > viewport.bottom)
      this.scrollTo(scroller.scrollTop + row.top - viewport.top, scroller);
  }

  private scrollTo(top: number, scroller: HTMLElement | null): void {
    if (!scroller) return;
    const target = Math.max(
      0,
      Math.min(top, scroller.scrollHeight - scroller.clientHeight),
    );
    this._scrollMotion.cancel();
    if (reducedMotionRequested()) {
      scroller.scrollTop = target;
      this.sync(scroller);
      return;
    }
    this._scrollMotion.start(scroller.scrollTop, target, {
      duration: motionDurations.settle,
      ease: motionEasings.standard,
      onComplete: () => this.sync(scroller),
      onUpdate: (value) => {
        scroller.scrollTop = value;
      },
    });
  }
}

/** Shared floating action for bounded Reviews, Events, Recordings, and Exports. */
export class ScrollTop extends LitElement {
  public static properties = {
    label: { type: String },
  };

  public label = "";

  protected render() {
    return html`<button
      type="button"
      title=${this.label}
      aria-label=${this.label}
    >
      <ha-icon icon="mdi:arrow-up" aria-hidden="true"></ha-icon>
      <span>${this.label}</span>
    </button>`;
  }

  public static styles = scrollTopStyles;
}

if (!customElements.get(SCROLL_TOP_TAG)) {
  customElements.define(SCROLL_TOP_TAG, ScrollTop);
}

declare global {
  interface HTMLElementTagNameMap {
    [SCROLL_TOP_TAG]: ScrollTop;
  }
}
