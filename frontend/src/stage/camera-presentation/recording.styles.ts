import { css } from "lit";
export const recordingLoadingStyles = css`
  .recording-loading {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: 1rem;
    pointer-events: none;
    color: var(--wzc-recorded-media-loading-color);
  }
  .recording-loading-spinner {
    inline-size: 2.25rem;
    block-size: 2.25rem;
    box-sizing: border-box;
    border: 0.3rem solid var(--wzc-recorded-media-loading-spinner-track);
    border-block-start-color: var(--wzc-recorded-media-loading-spinner-accent);
    border-radius: 50%;
  }
`;
