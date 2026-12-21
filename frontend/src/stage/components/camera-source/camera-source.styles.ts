import { css } from "lit";

export const cameraSourceStyles = css`
  :host {
    display: block;
    min-inline-size: 0;
    color: var(--wzc-color-primary);
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
    line-height: 1.2;
    overflow-wrap: anywhere;
    text-align: end;
  }

  .caption {
    display: block;
    color: var(--wzc-color-text-2);
    font-size: calc(var(--wzc-font-size-small) * 0.75);
    text-transform: uppercase;
  }
`;
