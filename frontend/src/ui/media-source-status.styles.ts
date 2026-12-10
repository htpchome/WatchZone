import { css } from "lit";
import {
  mediaOverlayBadgeSizingStyles,
  mediaOverlayBadgeSurfaceStyles,
} from "./controls/overlay-control.styles";

export const mediaSourceStatusStyles = css`
  ${mediaOverlayBadgeSizingStyles}
  ${mediaOverlayBadgeSurfaceStyles}
  .connection-spinner {
    box-sizing: border-box;
    inline-size: 0.7rem;
    block-size: 0.7rem;
    border: 2px solid color-mix(in srgb, currentColor 35%, transparent);
    border-block-start-color: currentColor;
    border-radius: 50%;
  }
`;
