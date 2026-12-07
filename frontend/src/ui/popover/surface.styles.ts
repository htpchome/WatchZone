import { css } from "lit";

/** Shared anchored task surface for filters and compact selection popovers. */
export const anchoredPopoverSurfaceStyles = css`
  .popover {
    backdrop-filter: var(--wzc-activity-popover-backdrop-filter);
    background: var(--wzc-activity-popover-background);
    border: 1px solid var(--wzc-activity-popover-border-color);
    border-radius: var(--wzc-activity-popover-radius);
    box-shadow: var(--wzc-activity-popover-shadow);
    color: var(--wzc-color-text-1);
    inline-size: min(20rem, calc(100vw - 2rem));
    inset: auto;
    margin: 0;
    max-block-size: calc(100dvh - 2rem);
    overflow-y: auto;
    padding: 0.75rem;
    position: fixed;
    z-index: 11;
  }
`;
