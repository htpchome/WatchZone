import { css } from "lit";

import { buttonBaseStyles } from "../../ui/controls/button.styles";

export const administrationButtonStyles = css`
  ${buttonBaseStyles}
  .wzc-button:where(:not(.tab)) {
    border: 1px solid var(--wzc-color-border);
    border-radius: 20px;
    background: var(--wzc-color-background);
    color: var(--wzc-color-primary);
    min-block-size: 40px;
    padding: 8px 18px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
  }
  .wzc-button.danger {
    color: var(--wzc-color-error);
    border-color: var(--wzc-color-border-danger);
  }
`;
