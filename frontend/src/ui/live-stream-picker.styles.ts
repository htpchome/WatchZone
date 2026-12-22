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
    inline-size: max-content;
    min-inline-size: min(8rem, calc(100vw - 2rem));
    max-inline-size: min(14rem, calc(100vw - 2rem));
    padding: 0.25rem;
    pointer-events: auto;
    font-family: var(--wzc-font-family);
    font-size: var(--wzc-font-size-medium);
    font-weight: 400;
    line-height: var(--wzc-line-height-normal);
    overscroll-behavior: contain;
  }

  .option {
    display: block;
    inline-size: 100%;
    min-block-size: 2.5rem;
    padding: 0.375rem 0.75rem;
    background: transparent;
    border-radius: var(--wzc-radius-small);
    text-align: start;
    overflow-wrap: anywhere;
  }

  .option[aria-pressed="true"] {
    background: color-mix(in srgb, var(--wzc-color-primary) 12%, transparent);
    color: var(--wzc-color-primary);
    font-weight: var(--wzc-font-weight-medium);
  }

  @media (hover: hover) {
    .option:not(:disabled):hover {
      background: color-mix(in srgb, currentColor 10%, transparent);
    }

    .option[aria-pressed="true"]:not(:disabled):hover {
      background: color-mix(in srgb, currentColor 20%, transparent);
    }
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
