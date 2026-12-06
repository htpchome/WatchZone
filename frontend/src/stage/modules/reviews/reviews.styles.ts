import { css } from "lit";

import { activityNavigationSpacingStyles } from "../../../ui/tab.styles";

export const reviewsStyles = css`
  ${activityNavigationSpacingStyles}
  :host {
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
  }
`;
