import { css } from "lit";
export const cameraRecordingDialogStyles = css`
  wzc-badge {
    vertical-align: middle;
  }
  .countdown {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }
  .countdown span {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  time {
    flex-shrink: 0;
    white-space: nowrap;
    color: var(--wzc-color-text-1);
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }
  footer {
    flex-wrap: wrap;
  }
`;
