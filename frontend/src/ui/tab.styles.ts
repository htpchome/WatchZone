import { css } from "lit";

/** Shared text/icon tabs; each consumer owns its strip alignment. */
export const tabStyles = css`
  .tab {
    appearance: none;
    align-items: center;
    display: inline-flex;
    justify-content: center;
    min-block-size: 2.75rem;
    min-inline-size: 2.75rem;
    padding: 0.45rem 0.65rem;
    gap: 0.4rem;
    border: 0;
    border-block-end: 2px solid transparent;
    border-radius: 0;
    background: transparent;
    color: var(--wzc-color-text-2);
    font-family: var(--wzc-font-family);
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
    line-height: 1.2;
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .tab[aria-selected="true"] {
    color: var(--wzc-color-primary);
    border-block-end-color: var(--wzc-color-primary);
  }
  .tab:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .tab:not(:disabled):hover {
      background: var(--wzc-color-fill-primary);
    }
  }
  .tab:not(:disabled):active {
    background: var(--wzc-color-fill-primary);
  }
`;
