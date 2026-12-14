import { css } from "lit";
import { stageRuntimeStyles } from "../stage/layout-runtime.styles";
export const cameraElementsPreviewStyles = [
  stageRuntimeStyles,
  css`
    :host {
      position: relative;
      display: block;
      block-size: 100%;
      inline-size: 100%;
      overflow: hidden;
    }
    .carousel-guide {
      position: absolute;
      inset: 0;
    }
  `,
];
