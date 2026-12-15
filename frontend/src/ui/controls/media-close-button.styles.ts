import { css } from "lit";

/** Common Close action on recorded media and activity drawers. */
export const mediaCloseButtonStyles = css`
  .wzc-media-close {
    align-items: center;
    appearance: none;
    background: var(--wzc-recorded-media-close-background);
    border: 0;
    border-radius: 50%;
    color: var(--wzc-recorded-media-close-color);
    cursor: pointer;
    display: inline-flex;
    justify-content: center;
    flex: none;
    min-block-size: var(--wzc-recorded-media-close-size);
    min-inline-size: var(--wzc-recorded-media-close-size);
    padding: 0;
  }

  .wzc-media-close:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 1px;
  }

  .wzc-media-close ha-icon {
    --mdc-icon-size: 1.5rem;
  }

  .wzc-media-close svg {
    inline-size: 1.5rem;
    block-size: 1.5rem;
  }

  @media (hover: hover) and (pointer: fine) {
    .wzc-media-close:hover {
      background: var(--wzc-recorded-media-close-hover-background);
      color: var(--wzc-recorded-media-close-color);
    }
  }
`;
