import { css } from "lit";

export const timelineTimeMarkerStyles = css`
  .ruler {
    position: absolute;
    inset: auto 0 1.65rem;
    border-block-start: 1px solid var(--wzc-color-border-control);
  }

  .horizontal-tick {
    position: absolute;
    inset-block: 0 1.65rem;
    border-inline-start: 1px solid var(--wzc-color-border);
    pointer-events: none;
  }

  .horizontal-tick span {
    position: absolute;
    inset-block-start: 100%;
    left: 50%;
    transform: translateX(-50%);
    padding-block-start: 0.25rem;
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    white-space: nowrap;
  }

  .tick:not(.horizontal-tick) {
    position: absolute;
    inset-inline-start: 0;
    inline-size: 4.4rem;
    transform: translateY(-50%);
    color: var(--wzc-color-text-2);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    text-align: end;
    overflow-wrap: anywhere;
  }

  .tick:not(.horizontal-tick)::after {
    content: "";
    position: absolute;
    inset-inline-start: 4.55rem;
    inset-block-start: 50%;
    inline-size: 0.65rem;
    border-block-start: 1px solid var(--wzc-color-text-3);
  }

  .horizontal-time-line {
    position: absolute;
    inset-block: 0 1.65rem;
    pointer-events: none;
  }

  .horizontal-time-line.playhead {
    left: 50%;
    border-inline-start: 2px solid var(--wzc-color-primary);
  }

  .now-line {
    border-inline-start: 2px dashed var(--wzc-activity-alert-color);
  }

  .now-line span,
  .playhead-label {
    position: absolute;
    z-index: 1;
    padding: 0.15rem 0.4rem;
    border-radius: var(--wzc-radius-pill);
    font-size: var(--wzc-font-size-small);
    white-space: nowrap;
    pointer-events: none;
  }

  .now-line span {
    inset-block-start: 50%;
    background: var(--wzc-color-surface);
    color: var(--wzc-color-text-1);
  }

  .playhead-label {
    inset-block-start: 0;
    left: 50%;
    transform: translateX(-50%);
    background: var(--wzc-media-overlay-surface);
    color: var(--wzc-media-overlay-color);
  }

  .live-boundary {
    position: absolute;
    inset-inline: 5.35rem 0.5rem;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    block-size: 3.5rem;
    border: 1px solid var(--wzc-color-primary);
    border-radius: var(--wzc-radius-medium);
    background: color-mix(
      in srgb,
      var(--wzc-color-primary) 20%,
      var(--wzc-color-surface)
    );
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
    text-align: center;
    transform: translateY(-100%);
  }

  .playhead:not(.horizontal-time-line) {
    position: absolute;
    inset-block-start: 50%;
    inset-inline: 4.75rem 0.5rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    transform: translateY(-50%);
    color: var(--wzc-color-primary);
    pointer-events: none;
  }

  .playhead:not(.horizontal-time-line)::before {
    content: "";
    flex: 1;
    border-block-start: 2px solid currentColor;
  }

  .playhead > .time {
    padding: 0.2rem 0.4rem;
    max-inline-size: 65%;
    border-radius: 0.3rem;
    background: var(--wzc-color-primary);
    color: var(--wzc-color-text-reversed);
    font-size: 0.9rem;
    font-weight: var(--wzc-font-weight-semibold);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
`;
