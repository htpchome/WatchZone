import { css } from "lit";
import { stepperStyles } from "./stepper.styles";

export const dayStepperStyles = css`
  ${stepperStyles}
  :host {
    display: inline-block;
    min-inline-size: 0;
    max-inline-size: 100%;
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
