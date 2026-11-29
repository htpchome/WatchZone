import { css } from "lit";

export const panelStyles = css`
  :host {
    display: block;
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
  }

  slot[name="content"] {
    display: block;
    inline-size: 100%;
    min-inline-size: 0;
  }
`;
