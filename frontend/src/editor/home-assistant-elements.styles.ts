import { css } from "lit";
export const elementsEditorStyles = css`
  :host {
    display: block;
    color: var(--wzc-color-text-1);
  }
  [hidden] {
    display: none !important;
  }
  .toolbar {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
  }
  .toolbar ha-icon {
    --mdc-icon-size: 20px;
  }
  .workspace,
  .fields {
    display: grid;
    gap: 12px;
  }
  .canvas {
    position: relative;
    aspect-ratio: 16 / 9;
    background: var(--wzc-camera-stage);
    overflow: hidden;
    border-radius: var(--wzc-radius-small);
  }
  .canvas > [inert] {
    display: block;
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .layers {
    display: block;
    margin-block: 8px;
    --wzc-sortable-tile-min-block-size: 56px;
    --wzc-sortable-tile-padding: 4px 8px;
  }
  .select {
    display: grid;
    width: 100%;
    text-align: start;
    min-width: 0;
    padding: 4px 0;
  }
  .select span,
  .select small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .select small {
    color: var(--wzc-color-text-2);
  }
  button {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .layers {
    --wzc-sortable-gap: 0px;
  }
  .layers > *::part(surface) {
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    padding: 0;
    min-block-size: 60px;
    gap: 8px;
  }
  .layers > *::part(handle) {
    border: 0;
    border-radius: 0;
    background: transparent;
    padding: 4px;
  }
  .tile-action {
    color: var(--wzc-color-text-2);
  }
  button:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }
  .edit-heading {
    display: grid;
    gap: 8px;
    align-items: center;
  }
  .back-to-list {
    justify-self: start;
  }
  .edit-heading svg {
    width: 24px;
    height: 24px;
  }
  .position {
    display: flex;
    gap: 12px;
  }
  label {
    display: grid;
    gap: 4px;
  }
  .switch-row {
    display: flex;
    flex-direction: row-reverse;
    align-items: center;
    justify-content: space-between;
  }
  .position label {
    flex: 1;
    min-width: 0;
  }
  input {
    font: inherit;
    color: inherit;
    background: var(--wzc-color-surface);
    min-height: 40px;
    width: 100%;
    box-sizing: border-box;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-radius-small);
  }
  .hint {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }
  .error {
    color: var(--wzc-color-error);
  }
  h3 {
    margin: 8px 0;
    font-size: inherit;
  }
  .native-editor {
    min-width: 0;
  }
`;
