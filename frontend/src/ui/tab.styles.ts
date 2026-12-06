import { css } from "lit";

const navigationGeometryStyles = css`
  :host {
    --wzc-navigation-control-size: 2.75rem;
    --wzc-navigation-pill-size: 2rem;
    --wzc-navigation-icon-size: 1.15rem;
    --wzc-navigation-tab-border-size: 2px;
    --wzc-navigation-line-height: 1.2;
    --wzc-navigation-tab-leading-inset: calc(
      (
          var(--wzc-navigation-control-size) - var(
              --wzc-navigation-tab-border-size
            ) - max(
              var(--wzc-navigation-icon-size),
              calc(
                var(--wzc-font-size-medium) * var(--wzc-navigation-line-height)
              )
            )
        ) /
        2
    );
  }
`;

/** Space the visible navigation content beneath a compound activity toolbar. */
export const activityNavigationSpacingStyles = css`
  ${navigationGeometryStyles}
  :host {
    box-sizing: border-box;
    padding-block-start: max(
      0px,
      calc(
        var(--wzc-activity-gap, 0px) - var(--wzc-navigation-leading-inset, 0px)
      )
    );
  }
`;

/** Shared text/icon tabs; each consumer owns its strip alignment. */
export const tabStyles = css`
  ${navigationGeometryStyles}
  .tab {
    appearance: none;
    align-items: center;
    display: inline-flex;
    justify-content: center;
    min-block-size: var(--wzc-navigation-control-size);
    min-inline-size: 2.75rem;
    padding: 0.45rem 0.65rem;
    gap: 0.4rem;
    border: 0;
    border-block-end: var(--wzc-navigation-tab-border-size) solid transparent;
    border-radius: 0;
    background: transparent;
    color: var(--wzc-color-text-2);
    font-family: var(--wzc-font-family);
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
    line-height: var(--wzc-navigation-line-height);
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
