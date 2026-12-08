import { describe, expect, it } from "vitest";

import { anchoredPopoverGeometry } from "../src/ui/popover/anchored-popover.controller";

const trigger = {
  bottom: 84,
  height: 40,
  left: 744,
  right: 784,
  top: 44,
  width: 40,
};
const popover = {
  bottom: 400,
  height: 300,
  left: 0,
  right: 320,
  top: 100,
  width: 320,
};

describe("activity popover placement", () => {
  it("centers a light panel over its own trigger", () => {
    expect(
      anchoredPopoverGeometry(
        { ...trigger, left: 200, right: 240, top: 400, bottom: 440 },
        { ...popover, width: 74, height: 258 },
        { height: 700, left: 0, top: 0, width: 800 },
        { alignment: "center", preferredPlacement: "above" },
      ),
    ).toMatchObject({ left: 183, top: 138, placement: "above" });
  });

  it("keeps centered panels inside a short viewport without a side placement", () => {
    expect(
      anchoredPopoverGeometry(
        { ...trigger, left: 200, right: 240, top: 180, bottom: 220 },
        { ...popover, width: 74, height: 258 },
        { height: 390, left: 0, top: 0, width: 844 },
        { alignment: "center", preferredPlacement: "above" },
      ),
    ).toMatchObject({ left: 183, top: 16, maxHeight: 358, placement: "above" });
  });

  it("prefers the space below its trigger", () => {
    expect(
      anchoredPopoverGeometry(trigger, popover, {
        height: 600,
        left: 0,
        top: 0,
        width: 800,
      }),
    ).toMatchObject({ left: 464, placement: "below", top: 88 });
  });

  it("moves above only when the space below is insufficient", () => {
    const lowTrigger = { ...trigger, bottom: 540, top: 500 };
    expect(
      anchoredPopoverGeometry(lowTrigger, popover, {
        height: 600,
        left: 0,
        top: 0,
        width: 800,
      }),
    ).toMatchObject({ placement: "above", top: 196 });
  });

  it("uses a side only when neither vertical direction can fit", () => {
    const centerTrigger = {
      ...trigger,
      bottom: 220,
      left: 360,
      right: 400,
      top: 180,
    };
    expect(
      anchoredPopoverGeometry(centerTrigger, popover, {
        height: 400,
        left: 0,
        top: 0,
        width: 900,
      }),
    ).toMatchObject({ left: 404, placement: "right", top: 84 });
  });
  it("aligns thumbnail previews to the left and prefers space above", () => {
    expect(
      anchoredPopoverGeometry(
        { ...trigger, left: 20, right: 120, top: 350, bottom: 410 },
        { ...popover, width: 150, height: 100 },
        { height: 800, left: 0, top: 0, width: 390 },
        { alignment: "start", preferredPlacement: "above", viewportMargin: 0 },
      ),
    ).toMatchObject({ left: 20, top: 246, placement: "above" });
  });

  it("keeps a left-aligned preview inside the visible viewport", () => {
    expect(
      anchoredPopoverGeometry(
        { ...trigger, left: 300, right: 380, top: 350, bottom: 410 },
        { ...popover, width: 150, height: 100 },
        { height: 800, left: 0, top: 0, width: 390 },
        { alignment: "start", preferredPlacement: "above", viewportMargin: 0 },
      ),
    ).toMatchObject({ left: 240, top: 246, placement: "above" });
  });
});
