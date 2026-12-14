import { css } from "lit";
export const removeElementDialogStyles = css`
  p {
    margin: 0;
    color: var(--wzc-color-text-1);
  }
  [slot="footer"] {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
`;
