import { expect, test, type Page } from "@playwright/test";

async function installImage(
  page: Page,
  dimensions: { width: number; height: number },
) {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async ({ width, height }) => {
    // Match HA's public host contract: inline image element containing a
    // block image whose width follows its parent, with no intrinsic host width.
    class NativeImage extends HTMLElement {
      hass?: unknown;
      setConfig() {
        const shadow = this.attachShadow({ mode: "open" });
        const image = document.createElement("img");
        image.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="black"/></svg>`)}`;
        image.style.cssText = "display:block;width:100%;height:auto";
        shadow.append(image);
      }
    }
    customElements.define("test-position-image", NativeImage);
    Object.assign(window, {
      loadCardHelpers: async () => ({
        createHuiElement: () => {
          const node = document.createElement(
            "test-position-image",
          ) as NativeImage;
          node.setConfig();
          return node;
        },
      }),
    });
    const path = "/src/ui/home-assistant-elements/elements.ts";
    await import(path);
    const layer = document.createElement(
      "wzc-camera-elements",
    ) as HTMLElement & {
      settings: { visibility: string; elements: Record<string, unknown>[] };
      editing: boolean;
      selectedId?: string;
    };
    layer.editing = true;
    layer.settings = {
      visibility: "always",
      elements: [
        {
          id: "image",
          type: "image",
          image: "/fixture.svg",
          style: { left: "25%", top: "50%" },
        },
      ],
    };
    layer.addEventListener("wzc-elements-select", (event) => {
      layer.selectedId = (event as CustomEvent).detail;
    });
    layer.addEventListener("wzc-elements-position", (event) => {
      const { left, top, width, height } = (event as CustomEvent).detail;
      const previous = layer.settings.elements[0]!.style as Record<
        string,
        string
      >;
      layer.settings = {
        ...layer.settings,
        elements: [
          {
            ...layer.settings.elements[0],
            style: {
              ...previous,
              left: `${left}%`,
              top: `${top}%`,
              ...(width !== undefined ? { width: `${width}%` } : {}),
              ...(height !== undefined ? { height: `${height}%` } : {}),
            },
          },
        ],
      };
    });
    const surface = document.createElement("div");
    surface.id = "surface";
    surface.style.cssText = "position:relative;width:600px;height:500px";
    surface.append(layer);
    document.body.replaceChildren(surface);
  }, dimensions);
}

for (const dimensions of [
  { width: 1200, height: 800 },
  { width: 800, height: 1200 },
]) {
  test(`image movement preserves size for ${dimensions.width}x${dimensions.height} media`, async ({
    page,
  }) => {
    await installImage(page, dimensions);
    const wrapper = page.locator('[data-element-id="image"]');
    const native = page.locator("test-position-image");
    const image = native.locator("img");
    await expect(image).toBeVisible();
    await expect
      .poll(() =>
        image.evaluate((node) => (node as HTMLImageElement).naturalWidth),
      )
      .toBe(dimensions.width);
    const initial = (await wrapper.boundingBox())!;
    expect(initial.width).toBeCloseTo(180, 1);
    expect(initial.height).toBeCloseTo(
      (180 * dimensions.height) / dimensions.width,
      1,
    );
    await native.evaluate((node) => {
      node.id = "same-image";
    });
    await wrapper.focus();
    for (let index = 0; index < 12; index++)
      await page.keyboard.press("Shift+ArrowRight");
    await expect
      .poll(() => wrapper.evaluate((node) => (node as HTMLElement).style.left))
      .toBe("85%");
    const right = (await wrapper.boundingBox())!;
    expect(right.width).toBeCloseTo(initial.width, 1);
    expect(right.height).toBeCloseTo(initial.height, 1);
    await page.mouse.move(
      right.x + right.width / 2,
      right.y + right.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      right.x + right.width / 2 - 390,
      right.y + right.height / 2,
      { steps: 8 },
    );
    await page.mouse.up();
    await expect
      .poll(() => wrapper.evaluate((node) => (node as HTMLElement).style.left))
      .toBe("20%");
    const left = (await wrapper.boundingBox())!;
    expect(left.width).toBeCloseTo(initial.width, 1);
    expect(left.height).toBeCloseTo(initial.height, 1);
    await expect(page.locator("#same-image")).toHaveCount(1);
    await page.locator("#surface").evaluate((node) => {
      (node as HTMLElement).style.width = "400px";
    });
    await expect
      .poll(async () => (await wrapper.boundingBox())?.width)
      .toBe(120);
    await page.locator("wzc-camera-elements").evaluate((node) => {
      const layer = node as HTMLElement & {
        settings: { elements: { style: Record<string, string> }[] };
      };
      layer.settings = {
        ...layer.settings,
        elements: layer.settings.elements.map((item) => ({
          ...item,
          style: { ...item.style, width: "42%" },
        })),
      };
    });
    await expect
      .poll(async () => (await wrapper.boundingBox())?.width)
      .toBe(168);
    await expect.poll(async () => (await image.boundingBox())?.width).toBe(168);
    const beforeResize = (await image.boundingBox())!;
    const handle = page.getByRole("button", { name: "Resize image" });
    await expect(handle).toBeVisible();
    const grip = (await handle.boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      grip.x + grip.width / 2 + 20,
      grip.y + grip.height / 2,
      { steps: 5 },
    );
    await page.mouse.up();
    await expect.poll(async () => (await image.boundingBox())?.width).toBe(188);
    const afterResize = (await image.boundingBox())!;
    expect(afterResize.x).toBeCloseTo(beforeResize.x, 0);
    expect(afterResize.y).toBeCloseTo(beforeResize.y, 0);
    expect(afterResize.width / afterResize.height).toBeCloseTo(
      dimensions.width / dimensions.height,
      2,
    );
    await expect(page.locator("#same-image")).toHaveCount(1);
    await handle.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await image.boundingBox())?.width).toBe(190);
    const afterKeyboard = (await image.boundingBox())!;
    expect(afterKeyboard.x).toBeCloseTo(afterResize.x, 0);
    expect(afterKeyboard.y).toBeCloseTo(afterResize.y, 0);
    expect(afterKeyboard.width / afterKeyboard.height).toBeCloseTo(
      dimensions.width / dimensions.height,
      2,
    );
  });
}

test.describe("touch image resizing", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });
  test("touch selects the image and touch-pointer resizing cannot drag the camera or continue after cancellation", async ({
    page,
  }) => {
    await installImage(page, { width: 1200, height: 800 });
    await page.locator("#surface").evaluate((node) => {
      (node as HTMLElement).style.cssText =
        "position:relative;width:300px;height:240px";
      Object.assign(window, { imageOutsidePointers: 0 });
      document.addEventListener("pointerdown", () => {
        const state = window as unknown as { imageOutsidePointers: number };
        state.imageOutsidePointers++;
      });
    });
    const wrapper = page.locator('[data-element-id="image"]');
    const image = page.locator("test-position-image img");
    await expect(image).toBeVisible();
    await wrapper.tap();
    const handle = page.getByRole("button", { name: "Resize image" });
    await expect(handle).toBeVisible();
    const initial = (await image.boundingBox())!;
    const target = (await handle.boundingBox())!;
    expect(target.width).toBeGreaterThanOrEqual(30);
    expect(target.height).toBeGreaterThanOrEqual(30);
    await handle.evaluate(
      (button, point) => {
        // Playwright's portable touchscreen API provides taps. Model the touch
        // drag's Pointer Events separately, without claiming hardware coverage.
        button.setPointerCapture = () => undefined;
        const base = {
          bubbles: true,
          composed: true,
          pointerId: 31,
          pointerType: "touch",
          isPrimary: true,
          button: 0,
          clientY: point.y,
        };
        button.dispatchEvent(
          new PointerEvent("pointerdown", { ...base, clientX: point.x }),
        );
        button.dispatchEvent(
          new PointerEvent("pointermove", { ...base, clientX: point.x + 30 }),
        );
      },
      { x: target.x + 15, y: target.y + 15 },
    );
    await expect.poll(async () => (await image.boundingBox())?.width).toBe(120);
    const resized = (await image.boundingBox())!;
    expect(resized.x).toBeCloseTo(initial.x, 0);
    expect(resized.y).toBeCloseTo(initial.y, 0);
    expect(resized.width / resized.height).toBeCloseTo(1.5, 2);
    await handle.dispatchEvent("pointercancel", {
      pointerId: 31,
      pointerType: "touch",
      bubbles: true,
    });
    await handle.dispatchEvent("pointermove", {
      pointerId: 31,
      pointerType: "touch",
      clientX: target.x + 75,
      clientY: target.y + 15,
      bubbles: true,
    });
    expect((await image.boundingBox())?.width).toBe(120);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { imageOutsidePointers: number })
            .imageOutsidePointers,
      ),
    ).toBe(0);
  });
});
