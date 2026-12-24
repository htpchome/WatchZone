import { css } from "lit";

import { responsiveWidths } from "../../styles/responsive-widths";

export const administrationPanelShellStyles = css`
  section {
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-card-native-radius);
    background: var(--wzc-color-background);
    padding: 20px;
  }

  @media (max-width: ${responsiveWidths.narrow}) {
    section {
      padding: 16px;
    }
  }
`;
