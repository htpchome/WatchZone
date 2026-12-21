import {
  CAMERA_MODULE_TYPE,
  CAMERA_PREVIEW_MODULE_TYPE,
} from "../core/constants";
import type { StageContainerNode } from "./layout";

function isEmbeddedPreview(
  node: StageContainerNode["children"][number]["node"],
): boolean {
  return (
    node.kind === "module" &&
    node.moduleType === CAMERA_PREVIEW_MODULE_TYPE &&
    (node.config as { presentation?: string } | undefined)?.presentation ===
      "embedded"
  );
}

/** Resolve the camera track in a pair of adjacent camera and media surfaces. */
export function sideBySideCameraColumn(root?: StageContainerNode) {
  if (root?.columns !== 2) return undefined;
  const surfaces = root.children.filter(
    ({ grid, surface }) =>
      !surface && grid.row === 1 && grid.rowSpan === 1 && grid.columnSpan === 1,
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
        (isEmbeddedPreview(node) ||
          (node.kind === "container" &&
            node.children.some(
              ({ node: child }) =>
                child.kind === "stack" && child.presentation !== "carousel",
            ))),
    )
  )
    return undefined;
  return camera.grid.column === 1 ? "start" : "end";
}

export function embeddedPreviewPlacement(root?: StageContainerNode) {
  const preview = root?.children.find(({ node }) => isEmbeddedPreview(node));
  if (!preview) return undefined;
  return preview.grid.columnSpan === root?.columns ? "row" : "column";
}

export function applyPreferredBlockSize(event: CustomEvent<number>): void {
  if (!(event.target instanceof HTMLElement)) return;
  const stage = event.target.parentElement?.parentElement;
  if (
    stage?.matches(".stage-grid") &&
    stage.parentElement?.matches(
      '[data-stage-camera-column][data-stage-embedded-preview="row"]',
    )
  )
    stage.style.setProperty(
      "--wzc-stage-preferred-row-size",
      `${event.detail}px`,
    );
}
