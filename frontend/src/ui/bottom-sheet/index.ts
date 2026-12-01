import { html } from "lit";

import type { BottomSheetController } from "./controller";

export { BottomSheetController } from "./controller";
export { bottomSheetStyles } from "./bottom-sheet.styles";

/** Renders the direct-manipulation handle shared by phone bottom sheets. */
export function renderBottomSheetHandle(controller: BottomSheetController) {
  return html`<div
    class="wzc-bottom-sheet-handle"
    aria-hidden="true"
    @pointerdown=${controller.handlePointerDown}
    @pointermove=${controller.handlePointerMove}
    @pointerup=${controller.handlePointerUp}
    @pointercancel=${controller.handlePointerCancel}
    @lostpointercapture=${controller.handlePointerCancel}
  ></div>`;
}
