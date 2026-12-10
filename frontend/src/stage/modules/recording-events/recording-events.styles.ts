import { css } from "lit";
import { recordingViewStyles } from "../../../features/recording-browser";

export const recordingEventsStyles = [
  recordingViewStyles,
  css`
    wzc-recording-history-list {
      --wzc-history-trailing-clearance: var(
        --wzc-media-safe-area-underlap,
        0px
      );
    }
  `,
];
