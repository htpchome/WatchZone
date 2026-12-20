import { css } from "lit";
import { responsiveWidths } from "../styles/responsive-widths";
import { outlinedButtonStyles } from "./controls/outlined-button.styles";
import { stepperStyles } from "./stepper.styles";

export const dayStepperStyles = css`
  ${stepperStyles}
  ${outlinedButtonStyles}
  :host {
    display: inline-block;
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  :host([toolbar]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(min-content, 1fr);
    align-items: center;
    gap: 0.85rem 0.5rem;
  }

  .toolbar-header {
    display: contents;
  }

  ::slotted([slot="header-action"]) {
    grid-area: 1 / 1;
    justify-self: start;
  }

  ::slotted([slot="leading"]) {
    grid-area: 2 / 1;
    min-inline-size: 0;
  }

  @container (max-width: ${responsiveWidths.narrow}) {
    .toolbar-header {
      display: flex;
      grid-area: 1 / 1 / 2 / -1;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
    }

    .toolbar-header slot {
      display: block;
    }

    .toolbar-header slot[name="leading"] {
      margin-inline-start: auto;
      text-align: end;
    }
  }

  .day-controls {
    grid-area: 2 / 2;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  button:disabled {
    cursor: default;
  }

  .wzc-outlined-button:disabled {
    opacity: 0.5;
  }

  .trailing {
    grid-area: 2 / 3;
    justify-self: start;
  }

  select {
    text-align-last: center;
  }

  svg {
    vertical-align: middle;
    inline-size: 1rem;
    block-size: 1rem;
  }
`;
