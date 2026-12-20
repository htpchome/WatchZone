import { css } from "lit";
import { anchoredPopoverSurfaceStyles } from "./popover/surface.styles";

export const liveStreamPickerStyles = css`
  ${anchoredPopoverSurfaceStyles}

  .trigger,
  .option {
    border: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .trigger {
    padding: 0;
    background: transparent;
    pointer-events: auto;
  }

  .popover {
    box-sizing: border-box;
    inline-size: min(14rem, calc(100vw - 2rem));
    pointer-events: auto;
    font-size: var(--wzc-font-size-medium);
    overscroll-behavior: contain;
  }

  .option {
    display: block;
    inline-size: 100%;
    min-block-size: 2.75rem;
    padding: 0.4rem 0.65rem;
    background: transparent;
    border-radius: var(--wzc-radius-small);
    text-align: start;
    overflow-wrap: anywhere;
  }

  .option[aria-pressed="true"] {
    background: var(--wzc-color-fill-primary);
    font-weight: var(--wzc-font-weight-semibold);
  }

  .trigger:focus-visible,
  .option:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  p {
    margin: 0.4rem 0.65rem;
  }
`;
