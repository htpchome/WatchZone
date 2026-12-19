import { css, unsafeCSS } from "lit";

export const dashboardTransitionPart = "wzc-dashboard-transition-view";
const snapshotName = unsafeCSS(dashboardTransitionPart);

export const dashboardTransitionStyles = css`
  home-assistant::part(${snapshotName}) {
    view-transition-name: ${snapshotName};
  }
  ::view-transition {
    pointer-events: none;
    clip-path: var(--wzc-dashboard-transition-clip, none);
  }
`;
