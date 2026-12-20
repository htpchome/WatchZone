import { css } from "lit";

/** Shared native-switch geometry for editor rows and device appearance columns. */
export const booleanControlStyles = css`
  :host {
    --wzc-editor-switch-row-height: 3.0625rem;
  }

  .boolean-option {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-block-size: var(--wzc-editor-switch-row-height);
    margin: 0;
  }

  .boolean-option::part(label) {
    margin: 0;
  }

  .boolean-option::part(base) {
    min-block-size: var(--wzc-editor-switch-row-height);
  }
`;
