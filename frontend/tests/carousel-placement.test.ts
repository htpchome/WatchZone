import { expect, it } from "vitest";
import { validateStageDesign } from "../src/stage/layout";

function design(placement: unknown, presentation = "carousel") {
  return {
    id: "camera-stage",
    name: "Camera",
    schemaVersion: 4,
    revision: 0,
    profiles: ["standard"],
    stageType: "camera_only",
    variants: {
      default: {
        root: {
          id: "root",
          kind: "container",
          columns: 1,
          rows: ["fraction"],
          children: [
            {
              grid: { column: 1, columnSpan: 1, row: 1, rowSpan: 1 },
              node: {
                id: "camera",
                kind: "module",
                moduleType: "camera",
                config: {},
              },
            },
            {
              grid: { column: 1, columnSpan: 1, row: 1, rowSpan: 1 },
              node: {
                id: "activity",
                kind: "stack",
                presentation,
                carouselPlacement: placement,
                targetModuleId: "camera",
                children: [
                  {
                    id: "reviews",
                    kind: "module",
                    moduleType: "reviews",
                    config: {},
                  },
                ],
              },
            },
          ],
        },
      },
    },
  };
}
it("preserves the outside carousel choice in the Stage contract", () => {
  expect(
    validateStageDesign(design("outside")).variants.default?.root.children[1]
      ?.node,
  ).toMatchObject({ carouselPlacement: "outside" });
  expect(
    validateStageDesign(design("overlay")).variants.default?.root.children[1]
      ?.node,
  ).toMatchObject({ carouselPlacement: "overlay" });
});
it("rejects invalid or unrelated carousel placements", () => {
  expect(() => validateStageDesign(design("below"))).toThrow();
  expect(() => validateStageDesign(design("outside", "tabs"))).toThrow();
});
