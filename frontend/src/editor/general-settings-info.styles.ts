import { css } from "lit";

import { responsiveWidths } from "../styles/responsive-widths";

export const generalSettingsInfoStyles = css`
  :host {
    display: block;
    color: var(--wzc-color-text-1);
  }

  .system-summary {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.75rem;
    padding: 0.85rem;
    color: var(--wzc-color-text-1);
    background: var(--wzc-color-fill-primary);
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-large);
  }

  .system-summary-icon {
    display: grid;
    place-items: center;
    align-self: start;
    inline-size: 1.5rem;
    block-size: 1.5rem;
    color: var(--wzc-color-primary);
  }

  .system-summary-icon svg,
  .timezone-value svg {
    inline-size: 100%;
    block-size: 100%;
  }

  .system-summary-content {
    min-inline-size: 0;
  }

  .system-summary dl {
    display: grid;
    gap: 0.2rem;
    margin: 0.4rem 0 0;
    font-size: var(--wzc-font-size-small);
  }

  .system-summary dl > div {
    display: grid;
    grid-template-columns: minmax(8rem, 1fr) minmax(0, 1fr);
    gap: 0.75rem;
  }

  .system-summary dt {
    color: var(--wzc-color-text-2);
  }

  .system-summary dd {
    min-inline-size: 0;
    margin: 0;
    overflow-wrap: anywhere;
    font-weight: var(--wzc-font-weight-medium);
  }

  .settings-summary {
    margin-block: 1rem;
    padding-block: 0.75rem;
    border-block: 1px solid var(--wzc-color-border);
  }

  .settings-summary + .settings-summary {
    margin-block-start: 0;
    border-block-start: 0;
  }

  .timezone-summary {
    display: grid;
    margin-block-end: 0;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 1rem;
  }

  .settings-copy {
    display: grid;
    gap: 0.25rem;
  }

  .settings-copy small,
  .administration-summary ul {
    color: var(--wzc-color-text-2);
  }

  .settings-copy a {
    color: var(--wzc-color-primary);
  }

  .administration-summary ul {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
    gap: 0.25rem 0.75rem;
    margin-block: 0.25rem;
    padding-inline-start: 1.25rem;
    font-size: var(--wzc-font-size-small);
  }

  .timezone-value {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.45rem;
    max-inline-size: 18rem;
    text-align: end;
  }

  .timezone-value svg {
    flex: 0 0 auto;
    inline-size: 1.25rem;
    block-size: 1.25rem;
    color: var(--wzc-color-text-2);
  }

  @container (max-width: ${responsiveWidths.compact}) {
    .timezone-summary {
      grid-template-columns: 1fr;
    }

    .timezone-value {
      justify-content: flex-start;
      max-inline-size: none;
      text-align: start;
    }
  }
`;
