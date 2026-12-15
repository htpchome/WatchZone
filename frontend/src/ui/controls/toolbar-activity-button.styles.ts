import { css } from "lit";

/** Shared surface and state for toolbar activity navigation buttons. */
export const toolbarActivityButtonStyles = css`
  .stage-stack-button {
    --wzc-overlay-control-min-size: var(--wzc-stage-stack-button-size);
    --wzc-round-button-size: var(--wzc-stage-stack-button-size);
    --wzc-round-button-icon-size: var(--wzc-stage-stack-icon-size);
    --wzc-round-button-color: var(--wzc-stage-stack-button-color);
    --wzc-round-button-background: var(--wzc-stage-stack-button-background);
    --wzc-round-button-border-color: transparent;
    --wzc-round-button-hover-background: var(
      --wzc-stage-stack-button-background
    );
    outline: none;
  }

  .stage-stack-button.active,
  .stage-stack-button:active:not(.active) {
    --wzc-round-button-background: var(
      --wzc-stage-stack-button-active-background
    );
    --wzc-round-button-color: var(--wzc-stage-stack-button-active-color);
  }

  .stage-stack-button.active {
    --wzc-round-button-hover-background: var(
      --wzc-stage-stack-button-active-background
    );
    color: var(--wzc-stage-stack-button-active-color);
    opacity: 1;
  }

  .stage-stack-button.active > svg,
  .stage-stack-button.active > svg path {
    color: var(--wzc-stage-stack-button-active-color);
    fill: currentcolor;
    opacity: 1;
  }

  .stage-stack-button:focus-visible:not(.active),
  .stage-stack-button.hovered:not(.active, :disabled) {
    color: var(--wzc-stage-stack-button-hover-color);
  }
`;
