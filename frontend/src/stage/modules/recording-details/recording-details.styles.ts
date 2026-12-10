import { css } from "lit";
import { recordingViewStyles } from "../../../features/recording-browser";

export const recordingDetailsStyles = [
  recordingViewStyles,
  css`
    wzc-recording-history-list {
      --wzc-history-trailing-clearance: var(--wzc-media-safe-area-underlap);
    }
  `,
];
