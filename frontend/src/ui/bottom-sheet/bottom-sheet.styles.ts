import { css } from "lit";

/** Shared viewport-edge geometry and swipe handle for physical-phone sheets. */
export const bottomSheetStyles = css`
  .wzc-bottom-sheet-handle {
    display: none;
  }

  .wzc-phone-bottom-sheet {
    border-block-end: 0;
    border-radius: var(--wzc-bottom-sheet-radius, var(--wzc-dialog-radius))
      var(--wzc-bottom-sheet-radius, var(--wzc-dialog-radius)) 0 0;
    box-sizing: border-box;
    inline-size: 100vw;
    inset: auto 0 0 0;
    margin: 0;
    max-block-size: calc(100dvh - max(var(--wzc-safe-area-inset-top), 0.5rem));
    max-inline-size: 100vw;
    padding-block-end: calc(
      var(--wzc-bottom-sheet-edge-padding, 0px) +
        var(--wzc-safe-area-inset-bottom)
    );
    position: fixed;
  }

  .wzc-phone-bottom-sheet::backdrop {
    background: var(--wzc-dialog-scrim-background);
    backdrop-filter: var(--wzc-dialog-scrim-backdrop-filter);
  }

  .wzc-phone-bottom-sheet .wzc-bottom-sheet-handle {
    background: transparent;
    box-sizing: border-box;
    cursor: grab;
    display: block;
    inline-size: 100%;
    min-block-size: 1.5rem;
    padding: 0.45rem 0;
    touch-action: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .wzc-phone-bottom-sheet .wzc-bottom-sheet-handle::before {
    background: var(--wzc-color-border);
    border-radius: var(--wzc-radius-pill);
    block-size: 0.25rem;
    content: "";
    display: block;
    inline-size: 2.5rem;
    margin: auto;
  }

  .wzc-phone-bottom-sheet .wzc-bottom-sheet-handle:active {
    cursor: grabbing;
  }
`;
