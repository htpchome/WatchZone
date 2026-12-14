import { emptyStateStyles } from "../../ui/empty-state.styles";
import { css } from "lit";

/** Shared recording-day shell; the Stage supplies its remaining allocation. */
export const recordingViewStyles = css`
  ${emptyStateStyles}
  :host {
    display: block;
    box-sizing: border-box;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    color: var(--wzc-recording-color);
    font-family: var(--wzc-font-family);
  }
  .viewport {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    block-size: 100%;
    min-block-size: var(--wzc-recording-list-min-block-size, 18rem);
    max-block-size: var(--wzc-recording-list-max-block-size, 32rem);
    min-inline-size: 0;
    overflow: hidden;
  }
  .history-content {
    grid-row: 2;
    min-block-size: 0;
    align-self: stretch;
    overflow: hidden;
  }
  .loading {
    display: grid;
    place-items: center;
    color: var(--wzc-color-text-2);
  }
`;
