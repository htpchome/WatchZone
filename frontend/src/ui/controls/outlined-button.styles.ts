import { css } from "lit";

/** Standard outlined action shared by the card's navigation and toolbar controls. */
export const outlinedButtonStyles = css`
  .wzc-outlined-button {
    display: inline-flex;
    box-sizing: border-box;
    font: inherit;
    cursor: pointer;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-block-size: 2.75rem;
    padding-inline: 0.75rem;
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-button);
    background: var(--wzc-color-surface);
    color: var(--wzc-color-primary);
    touch-action: manipulation;
  }

  .wzc-outlined-button:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }
`;
