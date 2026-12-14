import { css } from "lit";
import { responsiveWidths } from "../styles/responsive-widths";
export const elementsEditorStyles = css`
  :host {
    display: block;
    color: var(--wzc-color-text-1);
  }
  [hidden] {
    display: none !important;
  }
  .toolbar,
  .position,
  .layer {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .toolbar {
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
  select,
  input,
  button {
    font: inherit;
    color: inherit;
  }
  button,
  select,
  input {
    min-height: 38px;
    box-sizing: border-box;
    border: 1px solid var(--wzc-color-border);
    background: var(--wzc-color-surface);
    border-radius: var(--wzc-radius-small);
  }
  button {
    padding: 4px 12px;
    cursor: pointer;
  }
  button:hover,
  button[aria-pressed="true"] {
    background: var(--wzc-color-fill-primary);
  }
  button:focus-visible,
  select:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }
  .workspace {
    display: grid;
    gap: 16px;
  }
  .canvas {
    position: relative;
    aspect-ratio: 16 / 9;
    background: var(--wzc-camera-stage);
    overflow: hidden;
    border-radius: var(--wzc-radius-small);
  }
  .canvas > img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
  }
  .layers {
    display: grid;
    gap: 6px;
    margin-block: 12px;
  }
  .layer > .select {
    flex: 1;
    min-width: 0;
    text-align: start;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .layer[data-child] {
    margin-inline-start: 16px;
    border-inline-start: 2px solid var(--wzc-color-primary);
    padding-inline-start: 6px;
  }
  .fields {
    display: grid;
    gap: 12px;
  }
  label {
    display: grid;
    gap: 4px;
  }
  .position label {
    flex: 1;
    min-width: 0;
  }
  .position input {
    width: 100%;
  }
  .hint {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }
  .error {
    color: var(--wzc-color-error);
  }
  .native-editor {
    min-width: 0;
  }
  @media (min-width: ${responsiveWidths.wide}) {
    :host([arranging]) .workspace {
      grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr);
    }
  }
`;
