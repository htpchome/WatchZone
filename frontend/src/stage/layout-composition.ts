import {
  CAMERA_MODULE_TYPE,
  CAMERA_PREVIEW_MODULE_TYPE,
} from "../core/constants";
import type { StageContainerNode } from "./layout";

/** Resolve the camera track of a side-by-side Camera and Activity composition. */
export function sideBySideCameraColumn(root?: StageContainerNode) {
  if (root?.columns !== 2) return undefined;
  const surfaces = root.children.filter(
    ({ grid, node, surface }) =>
      !surface &&
      grid.row === 1 &&
      grid.rowSpan === 1 &&
      grid.columnSpan === 1 &&
      node.kind === "container",
  );
  const camera = surfaces.find(
    ({ node }) =>
      node.kind === "container" &&
      node.children.some(
        ({ node: child }) =>
          child.kind === "module" && child.moduleType === CAMERA_MODULE_TYPE,
      ),
  );
  if (
    !camera ||
    !surfaces.some(
      ({ node, grid }) =>
        grid.column !== camera.grid.column &&
        node.kind === "container" &&
        node.children.some(
          ({ node: child }) =>
            child.kind === "stack" && child.presentation !== "carousel",
        ),
    )
  )
    return undefined;
  return camera.grid.column === 1 ? "start" : "end";
}

export function hasEmbeddedPreview(root?: StageContainerNode): boolean {
  return (
    root?.children.some(
      ({ node }) =>
        node.kind === "module" &&
        node.moduleType === CAMERA_PREVIEW_MODULE_TYPE &&
        (node.config as { presentation?: string } | undefined)?.presentation ===
          "embedded",
    ) === true
  );
}

export function applyPreferredBlockSize(event: CustomEvent<number>): void {
  if (!(event.target instanceof HTMLElement)) return;
  const stage = event.target.parentElement?.parentElement;
  if (
    stage?.matches(".stage-grid") &&
    stage.parentElement?.hasAttribute("data-stage-camera-column")
  )
    stage.style.setProperty(
      "--wzc-stage-preferred-row-size",
      `${event.detail}px`,
    );
}
