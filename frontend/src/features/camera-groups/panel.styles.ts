import { css } from "lit";
import { buttonBaseStyles } from "../../ui/controls/button.styles";

export const cameraGroupsPanelStyles = css`
  ${buttonBaseStyles}
  :host {
    display: block;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
  }
  [hidden] {
    display: none !important;
  }
  .guidance,
  .source,
  .empty,
  .hint {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    line-height: var(--wzc-line-height-normal);
  }
  .guidance {
    margin: 0 0 1rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-block: 0.65rem;
  }
  .copy {
    display: grid;
    min-inline-size: 0;
    gap: 0.15rem;
  }
  .copy strong,
  .copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .copy strong {
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
  }
  .wzc-icon-button {
    display: inline-grid;
    place-items: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    padding: 0.6rem;
    border: 0;
    border-radius: var(--wzc-radius-medium);
    color: var(--wzc-color-text-2);
    background: transparent;
  }
  .wzc-icon-button svg {
    inline-size: 100%;
    block-size: 100%;
  }
  .wzc-icon-button:active {
    background: var(--wzc-color-fill-primary);
  }
  @media (hover: hover) and (pointer: fine) {
    .wzc-icon-button:not(:disabled):hover {
      background: var(--wzc-color-fill-primary);
    }
  }
  form {
    display: grid;
    gap: 0.75rem;
    margin-block-start: 1rem;
    padding: 0.85rem;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-radius-medium);
  }
  h3 {
    margin: 0;
    font-size: var(--wzc-font-size-medium);
  }
  ha-input,
  ha-selector {
    inline-size: 100%;
  }
  .confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem;
    margin-block: 0.75rem;
    border: 1px solid var(--wzc-color-border-danger);
    border-radius: var(--wzc-radius-medium);
  }
  .confirm span {
    flex: 1 1 12rem;
  }
  .hint {
    margin: 0;
  }
`;
