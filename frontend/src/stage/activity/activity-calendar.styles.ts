import { css } from "lit";

import { toolbarIconButtonStyles } from "../../ui/controls/toolbar-icon-button.styles";

const activityCalendarPrivateStyles = css`
  :host {
    --wzc-toolbar-icon-button-active-color: var(
      --wzc-stage-stack-button-hover-color
    );
    --wzc-toolbar-icon-button-color: var(--wzc-stage-stack-button-color);
    --wzc-toolbar-icon-button-disabled-opacity: var(
      --wzc-control-disabled-opacity
    );
    --wzc-toolbar-icon-button-icon-size: var(--wzc-stage-stack-icon-size);
    --wzc-toolbar-icon-button-size: var(--wzc-stage-stack-button-size);
    display: block;
    position: relative;
  }

  button {
    appearance: none;
    box-sizing: border-box;
    color: inherit;
    cursor: pointer;
    font: inherit;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .month-button:focus-visible,
  .day:focus-visible,
  .reset:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  .popover {
    backdrop-filter: var(--wzc-activity-popover-backdrop-filter);
    background: var(--wzc-activity-popover-background);
    border: 1px solid var(--wzc-activity-popover-border-color);
    border-radius: var(--wzc-activity-popover-radius);
    box-shadow: var(--wzc-activity-popover-shadow);
    color: var(--wzc-color-text-1);
    inline-size: min(19rem, calc(100vw - 2rem));
    inset: auto;
    margin: 0;
    max-block-size: calc(100dvh - 2rem);
    overflow-y: auto;
    padding: 0.75rem;
    position: fixed;
    z-index: 10;
  }

  .popover.wzc-phone-bottom-sheet {
    --wzc-bottom-sheet-edge-padding: 0.75rem;
    --wzc-bottom-sheet-radius: var(--wzc-task-dialog-radius);
    max-block-size: calc(
      100dvh - max(var(--wzc-safe-area-inset-top, 0px), 0.5rem)
    );
  }

  .sheet-heading {
    align-items: center;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    min-block-size: 2.75rem;
  }

  .sheet-heading h3 {
    font-size: 1rem;
    margin: 0;
  }

  .sheet-close {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-pill);
    block-size: 2.75rem;
    display: inline-flex;
    inline-size: 2.75rem;
    justify-content: center;
    padding: 0;
  }

  .sheet-close svg {
    block-size: 1.5rem;
    inline-size: 1.5rem;
  }

  .header {
    align-items: center;
    display: grid;
    grid-template-columns: 2.75rem minmax(0, 1fr) 2.75rem;
  }

  .month-title {
    font-weight: 600;
    margin: 0;
    text-align: center;
  }

  .month-button {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-small);
    display: flex;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    justify-content: center;
    padding: 0;
  }

  .month-button:disabled {
    cursor: default;
    opacity: 0.35;
  }

  .month-button:not(:disabled):hover {
    background: var(--wzc-color-surface-secondary);
  }

  .month-button svg {
    block-size: 1.5rem;
    inline-size: 1.5rem;
  }

  .weekdays,
  .days {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }

  .weekday {
    color: var(--wzc-color-text-2);
    font-size: 0.75rem;
    font-weight: 600;
    padding-block: 0.35rem;
    text-align: center;
  }

  .day {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: 50%;
    display: flex;
    inline-size: 2.25rem;
    block-size: 2.25rem;
    justify-content: center;
    justify-self: center;
    padding: 0;
    position: relative;
  }

  .day:hover:not(:disabled) {
    background: var(--wzc-color-surface-secondary);
  }

  .day.selected {
    background: var(--wzc-color-primary);
    color: var(--wzc-color-text-reversed);
  }

  .day:disabled {
    cursor: default;
    opacity: 0.35;
  }

  .day.marked::after {
    background: var(--wzc-color-primary);
    border-radius: 50%;
    block-size: 0.25rem;
    content: "";
    inline-size: 0.25rem;
    inset-block-end: 0.18rem;
    inset-inline-start: calc(50% - 0.125rem);
    position: absolute;
  }

  .day.selected.marked::after {
    background: var(--wzc-color-text-reversed);
  }

  .blank {
    block-size: 2.25rem;
  }

  .footer {
    border-block-start: 1px solid var(--wzc-activity-popover-border-color);
    display: flex;
    justify-content: flex-end;
    margin-block-start: 0.5rem;
    padding-block-start: 0.5rem;
  }

  .reset {
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-small);
    color: var(--wzc-color-primary);
    min-block-size: 2.5rem;
    padding-inline: 0.75rem;
  }

  .reset:hover:not(:disabled) {
    background: var(--wzc-color-surface-secondary);
  }

  .reset:disabled {
    cursor: default;
    opacity: 0.45;
  }
`;

/** Private styles for the Stage activity-calendar navigation adjunct. */
export const activityCalendarStyles = [
  toolbarIconButtonStyles,
  activityCalendarPrivateStyles,
];
