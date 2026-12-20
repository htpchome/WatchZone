import { css } from "lit";
import { stepperStyles } from "./stepper.styles";

export const numberStepperStyles = css`
  ${stepperStyles}
  :host {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .label {
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-medium);
  }
  input {
    inline-size: 4rem;
    appearance: textfield;
  }
  input::-webkit-inner-spin-button,
  input::-webkit-outer-spin-button {
    appearance: none;
    margin: 0;
  }
`;
