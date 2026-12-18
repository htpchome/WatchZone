import { html, LitElement, nothing, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";

import { TIMELINE_CHANGE_EVENT, TIMELINE_TAG } from "../../core/timeline";
import { touchDragAxis } from "../../core/touch-gesture";
import { renderIcon, type IconName } from "../icons";
import { renderObjectIcon, type ObjectIconName } from "../icons/objects";
import {
  clamp,
  timelineGeometry,
  timelineTicks,
  timelineY,
  timestampAtY,
  visibleTimelineBounds,
  visibleTimelineMotion,
  visibleTimelineSpans,
  type TimelineMotionSample,
  type TimelineSpan,
} from "./geometry";
import { timelineStyles } from "./timeline.styles";

export type { TimelineMotionSample, TimelineSpan } from "./geometry";
export { TIMELINE_CHANGE_EVENT, TIMELINE_TAG } from "../../core/timeline";

export interface TimelineMarker {
  readonly id: string;
  readonly timestamp: number;
  readonly endTime?: number;
  readonly label: string;
  readonly icon?: IconName;
  readonly objectIcon?: ObjectIconName;
  readonly classification?: "alert" | "detection";
}

export interface TimelineChangeDetail {
  readonly phase: "start" | "change" | "commit" | "cancel";
  readonly timestamp: number;
  readonly live: boolean;
}

interface Drag {
  readonly pointerId: number;
  readonly startY: number;
  readonly touchStartX?: number;
  readonly timestamp: number;
  readonly surface: HTMLElement;
  moved: boolean;
}

const WHEEL_SETTLE_MS = 150;

/** A bounded fixed-playhead rail. Its owner supplies data and performs media work. */
export class TimelineControl extends LitElement {
  public static properties = {
    startTime: { attribute: false },
    endTime: { attribute: false },
    timestamp: { attribute: false },
    live: { attribute: false },
    liveAvailable: { attribute: false },
    contextKey: { attribute: false },
    visibleDuration: { attribute: false },
    spans: { attribute: false },
    motion: { attribute: false },
    markers: { attribute: false },
    formatTime: { attribute: false },
    label: { type: String },
    liveLabel: { type: String },
    disabled: { type: Boolean },
    _height: { state: true },
  };

  public startTime = 0;
  public endTime = 0;
  public timestamp = 0;
  public live = false;
  public liveAvailable = false;
  public contextKey = "";
  public visibleDuration = 3600;
  public spans: readonly TimelineSpan[] = [];
  public motion: readonly TimelineMotionSample[] = [];
  public markers: readonly TimelineMarker[] = [];
  public formatTime: (timestamp: number) => string = String;
  public label = "";
  public liveLabel = "";
  public disabled = false;

  private _height = 384;
  private _draft?: number;
  private _draftLive?: boolean;
  private _drag?: Drag;
  private _active = false;
  private _interactionStart?: number;
  private _interactionStartLive?: boolean;
  private _frame?: number;
  private _wheelTimer?: number;
  private _observer?: ResizeObserver;

  public connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver !== "undefined") {
      this._observer = new ResizeObserver(([entry]) => {
        if (entry && entry.contentRect.height > 0)
          this._height = entry.contentRect.height;
      });
      this._observer.observe(this);
    }
  }

  public disconnectedCallback(): void {
    this._clearInteraction();
    this._observer?.disconnect();
    this._observer = undefined;
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues): void {
    if (
      changed.has("contextKey") ||
      this.disabled ||
      ((changed.has("startTime") || changed.has("endTime")) &&
        this._draft !== undefined &&
        !this._draftLive &&
        (this._draft < this.startTime || this._draft > this.endTime))
    ) {
      this._clearInteraction();
      this._draft = undefined;
      this._draftLive = undefined;
    } else if (
      !this._active &&
      (changed.has("timestamp") || changed.has("live"))
    ) {
      this._draft = undefined;
      this._draftLive = undefined;
    }
  }

  private _geometry() {
    return timelineGeometry(
      this,
      (this._draftLive ?? this.live)
        ? this.endTime
        : (this._draft ?? this.timestamp),
      this.visibleDuration,
      this._height,
    );
  }

  protected render() {
    const geometry = this._geometry();
    const bounds = visibleTimelineBounds(geometry);
    const value = this._selection(geometry.timestamp);
    const timeLabel = value.live
      ? this.liveLabel
      : this.formatTime(value.timestamp);
    const ticks = timelineTicks(geometry);
    const majorTicks = new Set(ticks);
    const markers = this.markers.filter(
      (marker) =>
        marker.timestamp <= bounds.endTime &&
        (marker.endTime ?? marker.timestamp) >= bounds.startTime,
    );
    // Marker glyphs are presentation, not a second list of tiny touch targets.
    const markerRows = new Map<number, TimelineMarker>();
    for (const marker of markers) {
      const row = Math.floor(
        clamp(
          timelineY(marker.timestamp, geometry),
          -24,
          geometry.height + 24,
        ) / 24,
      );
      const existing = markerRows.get(row);
      if (!existing || marker.classification === "alert")
        markerRows.set(row, marker);
    }
    return html`<div
      class=${`timeline${this._drag ? " dragging" : ""}`}
      role="slider"
      data-dashboard-swipe-vertical
      tabindex=${this.disabled ? "-1" : "0"}
      aria-label=${this.label}
      aria-orientation="vertical"
      aria-valuemin=${String(geometry.startTime)}
      aria-valuemax=${String(geometry.endTime)}
      aria-valuenow=${String(value.timestamp)}
      aria-valuetext=${timeLabel}
      aria-disabled=${String(this.disabled)}
      @pointerdown=${this._pointerDown}
      @pointermove=${this._pointerMove}
      @pointerup=${this._pointerUp}
      @pointercancel=${this._pointerCancel}
      @lostpointercapture=${this._pointerCancel}
      @wheel=${this._wheel}
      @keydown=${this._keyDown}
    >
      <div class="rail" aria-hidden="true"></div>
      ${visibleTimelineSpans(this.spans, geometry).map(
        (span) =>
          html`<span
            class="span"
            aria-hidden="true"
            style=${`top: ${timelineY(span.endTime, geometry)}px; height: ${((span.endTime - span.startTime) / geometry.duration) * geometry.height}px`}
          ></span>`,
      )}
      ${ticks.map(
        (timestamp) =>
          html`<span
            class="tick"
            aria-hidden="true"
            style=${`top: ${timelineY(timestamp, geometry)}px`}
            >${this.formatTime(timestamp)}</span
          >`,
      )}
      ${repeat(
        [...markerRows.values()],
        (marker) => marker.id,
        (marker) =>
          html`<span
            class=${`marker ${marker.classification ?? "detection"}`}
            aria-hidden="true"
            title=${marker.label}
            style=${`top: ${timelineY(marker.endTime ?? marker.timestamp, geometry)}px; height: ${Math.max(3, (((marker.endTime ?? marker.timestamp) - marker.timestamp) / geometry.duration) * geometry.height)}px`}
            >${marker.objectIcon || marker.icon ? html`<span class="marker-icon">${marker.objectIcon ? renderObjectIcon(marker.objectIcon) : renderIcon(marker.icon!)}</span>` : nothing}</span
          >`,
      )}
      <div class="motion-area" aria-hidden="true">
        ${timelineTicks(
          geometry,
          Math.max(12, Math.min(60, Math.floor(geometry.height / 6))),
        ).map(
          (timestamp) =>
            html`<span
              class=${`center-tick${majorTicks.has(timestamp) ? " major" : ""}`}
              style=${`top: ${timelineY(timestamp, geometry)}px`}
            ></span>`,
        )}
        ${visibleTimelineMotion(this.motion, geometry).map(
          (sample) =>
            html`<span
              class="motion-bar"
              style=${`top: ${timelineY(sample.timestamp, geometry)}px; width: ${sample.value * 90}%`}
            ></span>`,
        )}
      </div>
      ${
        this.liveAvailable
          ? html`<span
              class="live-boundary"
              aria-hidden="true"
              style=${`top: ${timelineY(geometry.endTime, geometry)}px`}
              >${this.liveLabel}</span
            >`
          : nothing
      }
      <div class="playhead" aria-hidden="true">
        <span class="time">${timeLabel}</span>
      </div>
    </div>`;
  }

  private _selection(timestamp: number) {
    const geometry = timelineGeometry(
      this,
      timestamp,
      this.visibleDuration,
      this._height,
    );
    return {
      timestamp: geometry.timestamp,
      live:
        this.liveAvailable &&
        ((this._draftLive ?? this.live) ||
          geometry.timestamp >= geometry.endTime),
    };
  }

  private _emit(phase: TimelineChangeDetail["phase"]): void {
    this.dispatchEvent(
      new CustomEvent<TimelineChangeDetail>(TIMELINE_CHANGE_EVENT, {
        bubbles: true,
        composed: true,
        detail: { phase, ...this._selection(this._geometry().timestamp) },
      }),
    );
  }

  private _begin(): void {
    if (this._active) return;
    this._active = true;
    this._draft = this._geometry().timestamp;
    this._draftLive = this._selection(this._draft).live;
    this._interactionStart = this._draft;
    this._interactionStartLive = this._draftLive;
    this._emit("start");
  }

  private _change(timestamp: number): void {
    this._draft = clamp(timestamp, this.startTime, this.endTime);
    this._draftLive = this.liveAvailable && timestamp >= this.endTime;
    this.requestUpdate();
    this._frame ??= requestAnimationFrame(() => {
      this._frame = undefined;
      if (this._active) this._emit("change");
    });
  }

  private _commit(): void {
    this._clearInteraction();
    this.requestUpdate();
    this._emit("commit");
  }

  private readonly _pointerDown = (event: PointerEvent): void => {
    if (this.disabled || event.button !== 0 || this._drag) return;
    event.preventDefault();
    if (this._wheelTimer !== undefined) window.clearTimeout(this._wheelTimer);
    this._wheelTimer = undefined;
    const touch = event.pointerType === "touch";
    if (!touch) this._begin();
    const surface = event.currentTarget as HTMLElement;
    surface.focus({ preventScroll: true });
    surface.setPointerCapture?.(event.pointerId);
    this._drag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      touchStartX: touch ? event.clientX : undefined,
      timestamp: this._geometry().timestamp,
      surface,
      moved: false,
    };
    this.requestUpdate();
  };

  private readonly _pointerMove = (event: PointerEvent): void => {
    const drag = this._drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const distance = event.clientY - drag.startY;
    if (drag.touchStartX !== undefined && !drag.moved) {
      const axis = touchDragAxis(event.clientX - drag.touchStartX, distance);
      if (axis === "horizontal") {
        this._pointerCancel(event);
        return;
      }
      if (!axis) return;
      this._begin();
    }
    if (Math.abs(distance) > 3) drag.moved = true;
    this._change(
      drag.timestamp + (distance * this.visibleDuration) / this._height,
    );
  };

  private readonly _pointerUp = (event: PointerEvent): void => {
    const drag = this._drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    if (drag.moved || drag.touchStartX !== undefined) this._pointerMove(event);
    if (!this._drag) return;
    if (!drag.moved) {
      this._begin();
      this._change(
        timestampAtY(
          event.clientY - drag.surface.getBoundingClientRect().top,
          this._geometry(),
        ),
      );
    }
    this._commit();
  };

  private readonly _pointerCancel = (event: PointerEvent): void => {
    if (this._drag?.pointerId !== event.pointerId) return;
    if (!this._active) {
      this._clearInteraction();
      this.requestUpdate();
      return;
    }
    const original = this._interactionStart;
    const originalLive = this._interactionStartLive;
    this._clearInteraction();
    this._draft = original;
    this._draftLive = originalLive;
    this.requestUpdate();
    this._emit("cancel");
  };

  private readonly _wheel = (event: WheelEvent): void => {
    if (
      this.disabled ||
      event.ctrlKey ||
      event.metaKey ||
      this._drag ||
      !event.deltaY
    )
      return;
    event.preventDefault();
    // Live is a latched endpoint, not a stale wall-clock timestamp. Upward
    // wheel input cannot leave it while the owner's clock advances.
    if (event.deltaY < 0 && this._selection(this._geometry().timestamp).live)
      return;
    this._begin();
    const factor =
      event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this._height : 1;
    this._change(
      this._geometry().timestamp -
        (event.deltaY * factor * this.visibleDuration) / this._height,
    );
    if (this._wheelTimer !== undefined) window.clearTimeout(this._wheelTimer);
    this._wheelTimer = window.setTimeout(() => this._commit(), WHEEL_SETTLE_MS);
  };

  private readonly _keyDown = (event: KeyboardEvent): void => {
    if (this.disabled || this._drag) return;
    const current = this._geometry().timestamp;
    const step = event.shiftKey ? 60 : 1;
    let timestamp: number;
    switch (event.key) {
      case "ArrowUp":
        timestamp = current + step;
        break;
      case "ArrowDown":
        timestamp = current - step;
        break;
      case "PageUp":
        timestamp = current + this.visibleDuration / 2;
        break;
      case "PageDown":
        timestamp = current - this.visibleDuration / 2;
        break;
      case "Home":
        timestamp = this.endTime;
        break;
      case "End":
        timestamp = this.startTime;
        break;
      default:
        return;
    }
    event.preventDefault();
    this._begin();
    this._change(timestamp);
    this._commit();
  };

  private _clearInteraction(): void {
    const drag = this._drag;
    this._drag = undefined;
    this._active = false;
    this._interactionStart = undefined;
    this._interactionStartLive = undefined;
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    if (this._wheelTimer !== undefined) window.clearTimeout(this._wheelTimer);
    this._frame = undefined;
    this._wheelTimer = undefined;
    if (drag?.surface.hasPointerCapture?.(drag.pointerId)) {
      drag.surface.releasePointerCapture(drag.pointerId);
    }
  }

  public static styles = timelineStyles;
}

if (!customElements.get(TIMELINE_TAG))
  customElements.define(TIMELINE_TAG, TimelineControl);

declare global {
  interface HTMLElementTagNameMap {
    [TIMELINE_TAG]: TimelineControl;
  }
}
