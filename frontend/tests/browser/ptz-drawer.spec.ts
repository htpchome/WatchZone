import { expect, test } from "@playwright/test";
import { installPtz } from "./ptz-fixture";

for (const presentation of ["drawer", "panel"] as const) {
  test(`${presentation} centers the dial with Focus to its right and stops on release`, async ({
    page,
  }) => {
    await installPtz(page, [], presentation, {
      opticalZoom: true,
      focus: true,
    });
    if (presentation === "drawer")
      await page.locator('button[data-control="wzc-ptz"]').click();
    const row = page.locator(".ptz-panel-row");
    const focus = page.getByRole("group", { name: "Focus", exact: true });
    await expect(focus).toBeVisible();
    const bounds = await row.evaluate((element) => {
      const rowBox = element.getBoundingClientRect();
      const dial = element.querySelector(".ptz-panel-directional")!;
      const focusPanel = element.querySelector(".ptz-focus")!;
      const dialBox = dial.getBoundingClientRect();
      return {
        rowCenter: (rowBox.left + rowBox.right) / 2,
        dialCenter: (dialBox.left + dialBox.right) / 2,
        dialRight: dialBox.right,
        dialWidth: dialBox.width,
        dialHeight: dialBox.height,
        focusLeft: focusPanel.getBoundingClientRect().left,
      };
    });
    expect(bounds.dialCenter).toBeCloseTo(bounds.rowCenter, 0);
    expect(bounds.focusLeft).toBeGreaterThanOrEqual(bounds.dialRight);
    expect(bounds.dialWidth).toBeCloseTo(bounds.dialHeight, 0);
    await focus
      .getByRole("button", { name: "Focus +", exact: true })
      .press("Enter");
    await focus
      .getByRole("button", { name: "Focus −", exact: true })
      .press("Space");
    await expect
      .poll(() => page.evaluate(() => Reflect.get(window, "ptzDirections")))
      .toEqual(["focus_in", "focus_out"]);
    await expect
      .poll(() => page.evaluate(() => Reflect.get(window, "ptzCalls")))
      .toEqual(["motion", "stop", "motion", "stop"]);
  });
}

for (const { presentation, opticalZoom, focus } of [
  { presentation: "panel", opticalZoom: false, focus: true },
  { presentation: "panel", opticalZoom: true, focus: false },
  { presentation: "overlay", opticalZoom: true, focus: true },
] as const) {
  test(`focus is hidden in ${presentation} with optical zoom ${opticalZoom} and focus support ${focus}`, async ({
    page,
  }) => {
    await installPtz(page, [], presentation, { opticalZoom, focus });
    await expect(
      page.getByRole("button", { name: "Focus +", exact: true }),
    ).toHaveCount(0);
  });
}

for (const touch of [false, true]) {
  test.describe(`PTZ attached drawer, touch=${touch}`, () => {
    test.use({ hasTouch: touch });
    test("opens outside the camera, reuses task controls and closes from the same button", async ({
      page,
    }) => {
      await installPtz(page, ["Entrance", "Desk"], "drawer");
      const camera = page.locator("#fixture");
      const before = (await camera.boundingBox())!;
      const opener = page.locator('button[data-control="wzc-ptz"]');
      const activate = async () => (touch ? opener.tap() : opener.click());
      await activate();
      const drawer = page.locator(".ptz-drawer");
      await expect(drawer).toBeVisible();
      await expect
        .poll(() =>
          drawer
            .locator(".drawer-surface")
            .evaluate(
              (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41,
            ),
        )
        .toBe(0);
      if (!touch)
        await page.screenshot({
          path: test.info().outputPath("ptz-drawer.png"),
        });
      const box = (await drawer.boundingBox())!;
      expect(box.x).toBeCloseTo(before.x + before.width, 1);
      expect(box.y + box.height).toBeCloseTo(before.y + before.height, 1);
      expect(await camera.boundingBox()).toEqual(before);
      await expect(drawer.locator(".ptz-panel-directional")).toBeVisible();
      await expect(drawer.locator(".center-half")).toHaveCount(2);
      await expect(drawer.locator(".ptz-preset")).toHaveCount(2);
      await drawer.getByRole("button", { name: "Move camera to Desk" }).click();
      await expect
        .poll(() =>
          page.evaluate(() =>
            (
              window as unknown as { ptzCalls: { preset?: string }[] }
            ).ptzCalls.map((call) => call.preset),
          ),
        )
        .toEqual(["Desk"]);
      await activate();
      await expect(drawer).toBeHidden();
      await page.waitForTimeout(450);
      await expect(drawer).toBeHidden();
      await activate();
      await drawer.getByRole("button", { name: "Close", exact: true }).click();
      await expect(drawer).toBeHidden();
      await expect(opener).toBeFocused();
      await expect
        .poll(() =>
          page.evaluate(() =>
            (window as unknown as { ptzReveals(): number }).ptzReveals(),
          ),
        )
        .toBeGreaterThan(0);
    });
  });
}

test("a narrow window opens the drawer downward from the camera's bottom edge", async ({
  page,
}) => {
  await installPtz(page, ["Entrance"], "drawer");
  await page.setViewportSize({ width: 900, height: 800 });
  await page.locator('button[data-control="wzc-ptz"]').click();
  const drawer = page.locator(".ptz-drawer");
  await expect(drawer).toHaveAttribute("data-placement", "below");
  await expect(drawer).toBeVisible();
  const camera = (await page.locator("#fixture").boundingBox())!,
    box = (await drawer.boundingBox())!;
  expect(box.y).toBeCloseTo(camera.y + camera.height, 1);
  expect(box.x + box.width).toBeCloseTo(camera.x + camera.width, 1);
  await expect(drawer.locator(".drawer-surface")).toHaveCSS(
    "border-top-left-radius",
    "0px",
  );
  await drawer.getByRole("button", { name: "Move camera to Entrance" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { ptzCalls: { preset?: string }[] }).ptzCalls.map(
          (call) => call.preset,
        ),
      ),
    )
    .toEqual(["Entrance"]);
});

test("drawer falls below the camera and stops movement on Escape or playback", async ({
  page,
}) => {
  await installPtz(page, ["Entrance", "Desk"], "drawer");
  const opener = page.locator('button[data-control="wzc-ptz"]'),
    drawer = page.locator(".ptz-drawer");
  await opener.click();
  await expect(drawer).toBeVisible();
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(drawer).toHaveAttribute("data-placement", "below");
  await expect
    .poll(() =>
      drawer
        .locator(".drawer-surface")
        .evaluate(
          (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41,
        ),
    )
    .toBe(0);
  const cameraBox = (await page.locator("#fixture").boundingBox())!,
    box = (await drawer.boundingBox())!;
  expect(box.x + box.width).toBeCloseTo(cameraBox.x + cameraBox.width, 1);
  expect(box.y).toBeCloseTo(cameraBox.y + cameraBox.height, 1);
  const up = drawer.locator("button.up"),
    pad = (await up.boundingBox())!;
  await page.mouse.move(pad.x + pad.width / 2, pad.y + 8);
  await page.mouse.down();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { ptzCalls: unknown[] }).ptzCalls,
      ),
    )
    .toContain("motion");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await page.mouse.up();
  await expect(opener).toBeFocused();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { ptzCalls: unknown[] }).ptzCalls,
      ),
    )
    .toContain("stop");
  await opener.click();
  await expect(drawer).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(drawer).toBeHidden();
  await opener.click();
  await page.locator("wzc-ptz").evaluate((el) => {
    const context = (
      el as HTMLElement & {
        cameraSession: {
          session: object;
          publish(owner: object, session: object): void;
        };
      }
    ).cameraSession;
    context.publish({}, { ...context.session, recordedPlayback: true });
  });
  await expect(drawer).toHaveCount(0);
});

test("left PTZ drawer attaches to the left edge and falls below that edge when space runs out", async ({
  page,
}) => {
  await installPtz(page, ["Entrance"], "drawer");
  const camera = page.locator("#fixture");
  await camera.evaluate((el) => (el.style.left = "360px"));
  await page.locator("wzc-ptz").evaluate((el) => {
    (el as HTMLElement & { drawerSide: string }).drawerSide = "left";
  });
  await page.locator('button[data-control="wzc-ptz"]').click();
  const drawer = page.locator(".ptz-drawer");
  await expect(drawer).toHaveAttribute("data-placement", "left");
  await expect(drawer).toBeVisible();
  const outside = (await drawer.boundingBox())!;
  expect(outside.x + outside.width).toBeCloseTo(360, 1);

  await camera.evaluate((el) => (el.style.left = "20px"));
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect(drawer).toHaveAttribute("data-placement", "below");
  const below = (await drawer.boundingBox())!;
  expect(below.x).toBeCloseTo(20, 1);
  expect(below.y).toBeCloseTo(620, 1);
});

test("drawer keeps every preset reachable through its own scroller", async ({
  page,
}) => {
  await installPtz(
    page,
    ["One", "Two", "Three", "Four", "Five", "Six", "Seven"],
    "drawer",
  );
  await page.locator('button[data-control="wzc-ptz"]').click();
  const drawer = page.locator(".ptz-drawer");
  await expect(drawer.locator(".ptz-preset")).toHaveCount(7);
  await drawer.getByRole("button", { name: "Move camera to Seven" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { ptzCalls: { preset?: string }[] }).ptzCalls.map(
          (call) => call.preset,
        ),
      ),
    )
    .toEqual(["Seven"]);
});

test("a short camera keeps the complete PTZ dial reachable above its preset scroller", async ({
  page,
}) => {
  await installPtz(
    page,
    ["One", "Two", "Three", "Four", "Five", "Six", "Seven"],
    "drawer",
  );
  await page.locator("#fixture").evaluate((el) => (el.style.height = "180px"));
  const more = page.getByRole("button", { name: "More camera actions" });
  await more.click();
  await more
    .locator("..")
    .getByRole("button", { name: "Open pan and tilt controls" })
    .click();
  const drawer = page.locator(".ptz-drawer");
  await expect
    .poll(() =>
      drawer
        .locator(".drawer-surface")
        .evaluate(
          (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41,
        ),
    )
    .toBe(0);
  const pad = (await drawer.locator(".ptz-panel-directional").boundingBox())!;
  const body = (await drawer.locator(".ptz-panel-presentation").boundingBox())!;
  expect(pad.y).toBeGreaterThanOrEqual(body.y);
  expect(pad.y + pad.height).toBeLessThanOrEqual(body.y + body.height);
  await drawer.getByRole("button", { name: "Move camera to Seven" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { ptzCalls: { preset?: string }[] }).ptzCalls.map(
          (call) => call.preset,
        ),
      ),
    )
    .toEqual(["Seven"]);
});

test("Escape closes an entering drawer while focus remains on the overlay button", async ({
  page,
}) => {
  await installPtz(page, [], "drawer");
  const opener = page.locator('button[data-control="wzc-ptz"]');
  await opener.click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ptz-drawer")).toBeHidden();
});

test("the compact and large preset glyphs share the button's actual center", async ({
  page,
}) => {
  await page.addInitScript(() => {
    customElements.define(
      "ha-icon",
      class extends HTMLElement {
        connectedCallback() {
          const root = this.attachShadow({ mode: "open" });
          root.innerHTML = `<svg viewBox="0 0 24 24" style="width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px);vertical-align:middle"><circle cx="12" cy="12" r="2" /></svg>`;
        }
      },
    );
  });
  await installPtz(page, ["Entrance", "Desk"]);
  for (const width of [600, 768, 769, 1100]) {
    await page
      .locator("#fixture")
      .evaluate((el, width) => (el.style.width = `${width}px`), width);
    const button = page.locator(".preset-toggle"),
      icon = button.locator("svg");
    await expect(icon).toBeVisible();
    const buttonBox = (await button.boundingBox())!,
      iconBox = (await icon.boundingBox())!;
    expect(
      Math.abs(
        buttonBox.x + buttonBox.width / 2 - iconBox.x - iconBox.width / 2,
      ),
    ).toBeLessThan(0.6);
    expect(
      Math.abs(
        buttonBox.y + buttonBox.height / 2 - iconBox.y - iconBox.height / 2,
      ),
    ).toBeLessThan(0.6);
  }
});
