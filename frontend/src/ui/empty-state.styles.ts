import { css } from "lit";
export const emptyStateStyles = css`
  .empty-state {
    display: flex;
    align-items: center;
    justify-content: center;
    align-self: start;
    box-sizing: border-box;
    block-size: var(--wzc-event-tile-block-size);
    padding: var(--wzc-event-content-padding);
    margin: var(--wzc-event-list-padding);
    color: var(--wzc-event-secondary-color);
    background: var(--wzc-event-tile-background);
    border-radius: var(--wzc-event-tile-radius);
    box-shadow: var(--wzc-event-tile-shadow);
    text-align: center;
  }
  .empty-state.square {
    border-radius: 0;
  }
  .empty-state.no-shadows {
    box-shadow: none;
  }
  .empty-state svg {
    inline-size: 2rem;
    block-size: 2rem;
  }
`;
