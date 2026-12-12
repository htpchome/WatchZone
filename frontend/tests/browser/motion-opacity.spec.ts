import { expect, test } from "@playwright/test";

test("Motion never builds empty opacity keyframes for detached or hidden targets", async ({
  page,
}) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const path = "/src/ui/motion/index.ts";
    const { OwnedMotion } = await import(path);
    const native = Element.prototype.animate;
    const invalid: unknown[] = [];
    const animated: Element[] = [];
    Element.prototype.animate = function (keyframes, options) {
      const frames = Array.isArray(keyframes) ? keyframes : [keyframes];
      for (const frame of frames) {
        const opacity: unknown = frame?.opacity;
        if (opacity === "" || (Array.isArray(opacity) && opacity.includes("")))
          invalid.push(opacity);
      }
      animated.push(this);
      return native.call(this, keyframes, options);
    };
    const detached = document.createElement("div");
    const hidden = document.createElement("div");
    hidden.style.display = "none";
    document.body.append(hidden);
    const visible = document.createElement("div");
    visible.style.cssText = "width:10px;height:10px;opacity:0.5";
    document.body.append(visible);
    const motion = new OwnedMotion();
    for (const target of [detached, hidden, visible]) {
      motion.start(target, { opacity: 0 });
      motion.cancel();
    }
    Element.prototype.animate = native;
    return {
      invalid,
      detached: animated.includes(detached),
      hidden: animated.includes(hidden),
      visible: animated.includes(visible),
    };
  });
  expect(result).toEqual({
    invalid: [],
    detached: false,
    hidden: false,
    visible: true,
  });
});
