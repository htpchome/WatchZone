import { css } from "lit";

import { responsiveWidths } from "../../styles/responsive-widths";

/** Stage placement only; direct UI consumers such as Preview keep their visibility. */
export const cameraActivityControlVisibilityStyles = css`
  :host([hidden]),
  :host([adaptive-placement][phone]:not([presentation="overlay"])),
  :host([adaptive-placement][presentation="overlay"]:not([phone])) {
    display: none;
  }

  @container (max-width: ${responsiveWidths.compact}) {
    :host([adaptive-placement]:not([presentation="overlay"])) {
      display: none;
    }

    :host([adaptive-placement][presentation="overlay"]:not([hidden])) {
      display: block;
    }
  }
`;
