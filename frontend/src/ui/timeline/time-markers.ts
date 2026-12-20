import { html, nothing } from "lit";
import { styleMap } from "lit/directives/style-map.js";

export function renderTimelineTicks(
  times: readonly number[],
  format: (time: number) => string,
  position: (time: number) => string,
  axis: "left" | "top",
) {
  const ticks = times.map((time) =>
    axis === "left"
      ? html`<div
          class="tick horizontal-tick"
          style=${`left:${position(time)}`}
        >
          <span>${format(time)}</span>
        </div>`
      : html`<span
          class="tick"
          aria-hidden="true"
          style=${`top:${position(time)}`}
        >
          ${format(time)}
        </span>`,
  );
  return axis === "left"
    ? html`<div class="ruler" aria-hidden="true"></div>
        ${ticks}`
    : ticks;
}

interface Boundary {
  readonly position: string;
  readonly label: string;
}

/** Draws the time cursor and live boundary for either timeline orientation. */
export function renderTimelineTimeMarkers(
  label: string,
  boundary?: Boundary,
  left?: string,
) {
  if (left === undefined)
    return html`
      ${
        boundary
          ? html`<span
              class="live-boundary"
              aria-hidden="true"
              style=${styleMap({ top: boundary.position })}
              >${boundary.label}</span
            >`
          : nothing
      }
      <div class="playhead" aria-hidden="true">
        <span class="time">${label}</span>
      </div>
    `;
  return html`
    ${
      boundary
        ? html`<span
            class="horizontal-time-line now-line"
            style=${styleMap({ left: boundary.position })}
            ><span>${boundary.label}</span></span
          >`
        : nothing
    }
    ${
      boundary?.position === left
        ? nothing
        : html`<span
            class="horizontal-time-line playhead"
            style=${styleMap({ left })}
            aria-hidden="true"
          ></span>`
    }
    <span
      class="playhead-label"
      dir="auto"
      style=${styleMap({ left: `clamp(5rem, ${left}, calc(100% - 5rem))` })}
      >${label}</span
    >
  `;
}
