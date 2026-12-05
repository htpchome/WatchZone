import { css } from "lit";

/** Shared native-switch geometry for editor rows and device appearance columns. */
export const booleanControlStyles = css`
  .boolean-option {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-block-size: 2.75rem;
    margin: 0;
  }

  .boolean-option::part(label) {
    margin: 0;
  }

  .boolean-option::part(base) {
    min-block-size: 2.75rem;
  }
`;
