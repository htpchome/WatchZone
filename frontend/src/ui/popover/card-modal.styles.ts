import { css } from "lit";

export const cardModalStyles = css`
  dialog.card-modal {
    box-sizing: border-box;
    max-inline-size: var(--wzc-card-modal-max-inline-size, calc(100vw - 2rem));
  }

  dialog.card-modal::backdrop {
    mask-image: var(--wzc-dialog-scrim-mask, none);
    background: var(--wzc-dialog-scrim-background);
    backdrop-filter: var(--wzc-dialog-scrim-backdrop-filter);
  }

  .card-modal .title-row,
  .card-modal .sheet-heading {
    display: grid;
    align-items: center;
    gap: 0.35rem;
    grid-template-columns: 44px minmax(0, 1fr);
    min-block-size: 44px;
  }

  .card-modal .sheet-close {
    grid-column: 1;
    grid-row: 1;
    min-inline-size: 44px;
    min-block-size: 44px;
  }

  .card-modal .title-row h3,
  .card-modal .sheet-heading h3 {
    grid-column: 2;
    grid-row: 1;
  }
`;
