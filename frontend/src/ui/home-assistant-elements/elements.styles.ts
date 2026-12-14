import { css } from "lit";
export const elementsStyles = css`
  :host {
    position: absolute;
    inset: 0;
    display: block;
    pointer-events: none;
    z-index: 2;
  }
  :host([hidden]) {
    display: none;
  }
  .element {
    position: absolute;
    transform: translate(-50%, -50%);
    pointer-events: auto;
  }
  .element[data-editing] {
    touch-action: none;
    cursor: move;
    min-width: 24px;
    min-height: 24px;
  }
  .element[data-editing] > * {
    pointer-events: none;
  }
  .selected {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 4px;
  }
  .guide {
    position: absolute;
    pointer-events: none;
    background: var(--wzc-color-primary);
    opacity: 0.5;
  }
  .guide.x {
    width: 1px;
    top: 0;
    bottom: 0;
  }
  .guide.y {
    height: 1px;
    left: 0;
    right: 0;
  }
  .placeholder {
    padding: 6px;
    color: var(--wzc-color-text-1);
    background: var(--wzc-color-surface);
    border: 1px dashed var(--wzc-color-border);
  }
`;
