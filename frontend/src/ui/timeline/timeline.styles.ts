import { css } from "lit";

export const timelineStyles = css`
  :host {
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
    font-family: var(--wzc-font-family);
  }

  .timeline {
    position: relative;
    block-size: 100%;
    min-block-size: inherit;
    overflow: hidden;
    cursor: grab;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .timeline.dragging {
    cursor: grabbing;
  }
  .timeline[aria-disabled="true"] {
    cursor: default;
  }
  .timeline:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  .rail {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 4.75rem;
    inline-size: 0.25rem;
    background: var(--wzc-color-border);
  }

  .span {
    position: absolute;
    inset-inline-start: 4.75rem;
    inline-size: 0.25rem;
    background: var(--wzc-color-primary);
    min-block-size: 1px;
  }

  .tick {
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

  .tick::after {
    content: "";
    position: absolute;
    inset-inline-start: 4.55rem;
    inset-block-start: 50%;
    inline-size: 0.65rem;
    border-block-start: 1px solid var(--wzc-color-text-3);
  }

  .motion-area {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 6.5rem;
    inset-inline-end: 0.75rem;
    pointer-events: none;
  }

  .motion-bar {
    position: absolute;
    inset-inline-start: 50%;
    min-inline-size: 0.2rem;
    block-size: 3px;
    border-radius: 2px;
    background: var(--wzc-activity-detection-color);
    transform: translate(-50%, -50%);
  }

  .center-tick {
    position: absolute;
    inset-inline-start: 50%;
    inline-size: 0.75rem;
    border-block-start: 1px solid var(--wzc-color-text-3);
    opacity: 0.45;
    transform: translate(-50%, -50%);
  }

  .center-tick.major {
    inline-size: 1.25rem;
  }

  .marker {
    position: absolute;
    inset-inline-start: 5.35rem;
    inset-inline-end: 0;
    min-block-size: 3px;
    color: var(--wzc-activity-detection-color);
    background: color-mix(in srgb, currentColor 12%, transparent);
    pointer-events: none;
  }

  .marker.alert {
    color: var(--wzc-activity-alert-color);
  }

  .marker-icon {
    position: absolute;
    inset-block-start: 100%;
    inset-inline-start: 0;
    display: grid;
    place-items: center;
    inline-size: 1.5rem;
    block-size: 1.5rem;
    border-radius: 0.35rem;
    background: currentColor;
    transform: translateY(-50%);
  }

  .marker-icon svg {
    inline-size: 1.1rem;
    block-size: 1.1rem;
    color: var(--wzc-badge-detection-color);
  }

  .marker.alert .marker-icon svg {
    color: var(--wzc-badge-alert-color);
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

  .playhead {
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

  .playhead::before {
    content: "";
    flex: 1;
    border-block-start: 2px solid currentColor;
  }

  .time {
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
