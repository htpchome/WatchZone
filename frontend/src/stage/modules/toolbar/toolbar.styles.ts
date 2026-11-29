import { css } from "lit";

export const toolbarStyles = css`
  :host {
    display: block;
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(--wzc-stage-stack-button-size);
    pointer-events: auto;
  }

  .toolbar {
    display: grid;
    box-sizing: border-box;
    grid-template-columns:
      minmax(0, 1fr) calc(3 * var(--wzc-camera-control-size) + 2px)
      minmax(0, 1fr);
    align-items: center;
    column-gap: var(--wzc-control-dock-gap);
    inline-size: 100%;
    min-inline-size: 0;
    block-size: var(--wzc-stage-stack-button-size);
  }

  slot {
    align-items: center;
    min-inline-size: 0;
  }

  slot[name="leading"],
  slot[name="trailing"] {
    display: flex;
    gap: var(--wzc-stage-stack-navigation-gap);
    grid-row: 1;
  }

  slot[name="leading"] {
    grid-column: 1;
    justify-content: flex-start;
  }

  slot[name="center"] {
    display: grid;
    grid-column: 1 / -1;
    grid-row: 1;
    grid-template-columns:
      minmax(0, 1fr) calc(3 * var(--wzc-camera-control-size) + 2px)
      minmax(0, 1fr);
    align-items: center;
    column-gap: var(--wzc-control-dock-gap);
    pointer-events: none;
  }

  slot[name="center"]::slotted([data-component-type="light_control"]) {
    grid-column: 1;
    justify-self: end;
  }

  slot[name="center"]::slotted([data-component-type="two_way_talk"]) {
    grid-column: 2;
    grid-row: 1;
    justify-self: center;
  }

  slot[name="trailing"] {
    grid-column: 3;
    justify-content: flex-end;
  }

  ::slotted(*) {
    flex: none;
    inline-size: auto;
    min-inline-size: 0;
    pointer-events: auto;
  }
`;
