import { css } from "lit";
import { selectPopoverStyles } from "./popover/select.styles";

export const liveStreamPickerStyles = css`
  ${selectPopoverStyles}

  .trigger {
    border: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
    padding: 0;
    background: transparent;
    pointer-events: auto;
  }

  .trigger:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  p {
    margin: 0.4rem 0.65rem;
  }
`;
