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
    gap: 0.5rem;
  }

  ::slotted([slot="leading"]) {
    grid-column: 1;
    min-inline-size: 0;
  }

  @container (max-width: ${responsiveWidths.narrow}) {
    ::slotted([slot="leading"]) {
      grid-column: 1 / -1;
    }
  }

  .day-controls {
    grid-column: 2;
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
