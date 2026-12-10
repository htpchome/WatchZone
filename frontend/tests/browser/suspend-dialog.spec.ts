import { expect, test, type Page } from "@playwright/test";

async function install(page: Page, platform?: "iOS" | "Android") {
  await page.setViewportSize(
    platform ? { width: 390, height: 844 } : { width: 1100, height: 900 },
  );
  if (platform)
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          platform === "iOS"
            ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant"
            : "Mozilla/5.0 (Linux; Android 15; Mobile) Home Assistant",
      });
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: { mobile: true, platform },
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 5,
      });
      Object.assign(window, { externalApp: {} });
    }, platform);
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.locator("camera-optics-card").evaluate((element, phone) => {
    const card = element as HTMLElement & {
      setConfig(config: unknown): void;
      hass: unknown;
    };
    document.body.style.margin = "0";
    card.style.cssText = phone
      ? "display:block;width:390px;--primary-color:#009fbd"
      : "display:block;width:700px;margin-left:260px;--primary-color:#009fbd";
    card.setConfig({
      type: "custom:camera-optics-card",
      card_height_mode: "auto",
      cameras: [
        { entity_id: "camera.front", title: "Front" },
        { entity_id: "camera.back", title: "Back" },
      ],
    });
    const calls: Record<string, unknown>[] = [];
    Object.assign(window, { suspendCalls: calls });
    const snapshot = (entityId: unknown, suspended = true) => ({
      available: true,
      entity_id: entityId,
      provider: "frigate",
      supported: true,
      suspended,
      resume_at: null,
    });
    card.hass = {
      config: { time_zone: "UTC" },
      states: Object.fromEntries(
        ["front", "back"].map((name) => [
          `camera.${name}`,
          {
            entity_id: `camera.${name}`,
            state: "streaming",
            attributes: { friendly_name: name },
          },
        ]),
      ),
      hassUrl: (path: string) => path,
      connection: {
        subscribeMessage: async (
          callback: (value: unknown) => void,
          message: Record<string, unknown>,
        ) => {
          if (message.type === "camera_optics/camera/runtime/subscribe")
            callback(snapshot(message.entity_id));
          return () => undefined;
        },
      },
      callWS: async (message: Record<string, unknown>) => {
        if (message.type === "camera_optics/camera/runtime/set") {
          calls.push(message);
          await new Promise((resolve) => setTimeout(resolve, 250));
          return snapshot(message.entity_id, message.suspended === true);
        }
        if (message.type === "camera_optics/live/camera/ready")
          return { ready: false };
        if (String(message.type).endsWith("/dates")) return { dates: [] };
        return undefined;
      },
    };
  }, !!platform);
  await expect(page.locator("wzc-camera .camera-carousel")).toHaveClass(
    /swiper-initialized/,
  );
  await expect(page.locator("wzc-camera .swiper-slide")).toHaveCount(2);
}
const dialogFor = (page: Page) =>
  page.locator("wzc-camera-suspend-dialog dialog:visible");
const triggerFor = (page: Page) =>
  page.locator('wzc-camera-controls [data-control="suspend"]:visible').first();
async function open(page: Page) {
  await page.locator("wzc-camera .camera-carousel").hover();
  if (!(await triggerFor(page).isVisible()))
    await page
      .getByRole("button", { name: "More camera actions", exact: true })
      .first()
      .click();
  await triggerFor(page).click();
  await expect(dialogFor(page)).toBeVisible();
}
async function commandCount(page: Page) {
  return page.evaluate(
    () =>
      (window as unknown as { suspendCalls: unknown[] }).suspendCalls.length,
  );
}
async function activeCamera(page: Page) {
  return page
    .locator("wzc-camera .camera-carousel")
    .evaluate(
      (element) =>
        (element as HTMLElement & { swiper: { activeIndex: number } }).swiper
          .activeIndex,
    );
}

test("desktop confirmation follows the card frame and isolates carousel dragging", async ({
  page,
}) => {
  await install(page);
  await open(page);
  const dialog = dialogFor(page);
  const cardBox = (await page.locator("camera-optics-card").boundingBox())!;
  const box = (await dialog.boundingBox())!;
  expect(
    Math.abs(box.x + box.width / 2 - (cardBox.x + cardBox.width / 2)),
  ).toBeLessThan(2);
  const closeBox = (await dialog
    .getByRole("button", { name: "Close", exact: true })
    .boundingBox())!;
  const titleBox = (await dialog.getByRole("heading").boundingBox())!;
  expect(closeBox.x).toBeLessThan(titleBox.x);
  const before = await activeCamera(page);
  await page.mouse.move(box.x + 80, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 25, box.y + box.height / 2, {
    steps: 12,
  });
  await page.mouse.up();
  expect(await activeCamera(page)).toBe(before);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialogFor(page)).toHaveCount(0);
  await expect(triggerFor(page)).toBeFocused();
  expect(await commandCount(page)).toBe(0);
});

test("desktop Cancel, Escape and backdrop dismiss without changing runtime", async ({
  page,
}) => {
  await install(page);
  for (const action of ["cancel", "escape", "outside"] as const) {
    await open(page);
    if (action === "cancel")
      await dialogFor(page)
        .getByRole("button", { name: "Cancel", exact: true })
        .click();
    else if (action === "escape") await page.keyboard.press("Escape");
    else await page.mouse.click(15, 15);
    await expect(dialogFor(page)).toHaveCount(0);
    await expect(triggerFor(page)).toBeFocused();
  }
  expect(await commandCount(page)).toBe(0);
});

test("confirmation sends one runtime command despite repeated submission", async ({
  page,
}) => {
  await install(page);
  await open(page);
  await dialogFor(page)
    .getByRole("button", { name: "Resume camera", exact: true })
    .evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
  await expect.poll(() => commandCount(page)).toBe(1);
  await expect(dialogFor(page)).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { suspendCalls: Record<string, unknown>[] })
          .suspendCalls[0],
    ),
  ).toMatchObject({ entity_id: "camera.front", suspended: false });
});

for (const platform of ["iOS", "Android"] as const) {
  test(`${platform} Companion handle dismissal stays closed and preserves the camera`, async ({
    page,
  }) => {
    await install(page, platform);
    expect(
      await page.evaluate(async () => {
        const source = "/src/core/client-profile.ts";
        const { CLIENT_PROFILE } = await import(/* @vite-ignore */ source);
        return {
          phone: CLIENT_PROFILE.isPhone,
          companion: CLIENT_PROFILE.isCompanionApp,
          os: CLIENT_PROFILE.operatingSystem,
        };
      }),
    ).toEqual({
      phone: true,
      companion: true,
      os: platform === "iOS" ? "ios" : "android",
    });
    await open(page);
    const before = await activeCamera(page);
    await dialogFor(page)
      .locator(".wzc-bottom-sheet-handle")
      .evaluate((handle) => {
        const rect = handle.getBoundingClientRect();
        const options = {
          bubbles: true,
          composed: true,
          pointerId: 7,
          pointerType: "touch",
          button: 0,
          clientX: rect.x + rect.width / 2,
        };
        handle.dispatchEvent(
          new PointerEvent("pointerdown", { ...options, clientY: rect.y + 10 }),
        );
        handle.dispatchEvent(
          new PointerEvent("pointermove", {
            ...options,
            clientY: rect.y + 240,
          }),
        );
        handle.dispatchEvent(
          new PointerEvent("pointerup", { ...options, clientY: rect.y + 240 }),
        );
      });
    await expect(dialogFor(page)).toHaveCount(0);
    await page.waitForTimeout(350);
    await expect(dialogFor(page)).toHaveCount(0);
    expect(await activeCamera(page)).toBe(before);
    expect(await commandCount(page)).toBe(0);
    await open(page);
    await dialogFor(page)
      .getByRole("button", { name: "Close", exact: true })
      .click();
    await expect(dialogFor(page)).toHaveCount(0);
    await open(page);
    await page.mouse.click(10, 10);
    await expect(dialogFor(page)).toHaveCount(0);
    expect(await commandCount(page)).toBe(0);
  });
}

test("automatic resume defaults to one minute and uses the duration wheels", async ({
  page,
}) => {
  await install(page);
  await open(page);
  // Keep fake streams parked while exercising the real Suspend task and runtime command.
  await page
    .locator("wzc-camera-suspend-dialog")
    .first()
    .evaluate(async (element) => {
      const dialog = element as HTMLElement & {
        currentSuspended: boolean;
        updateComplete: Promise<unknown>;
      };
      dialog.currentSuspended = false;
      await dialog.updateComplete;
    });
  const dialog = dialogFor(page);
  await dialog.getByRole("switch").check();
  const hours = dialog.getByRole("spinbutton", { name: "Hours", exact: true });
  const minutes = dialog.getByRole("spinbutton", {
    name: "Minutes",
    exact: true,
  });
  await expect(hours).toHaveValue("00");
  await expect(minutes).toHaveValue("01");
  await minutes.fill("2");
  await minutes.press("Enter");
  await expect(dialog).toBeVisible();
  expect(await commandCount(page)).toBe(0);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await open(page);
  await expect(dialog.getByRole("switch")).not.toBeChecked();
  await expect(dialog.getByRole("spinbutton")).toHaveCount(0);
  await dialog.getByRole("switch").check();
  await expect(minutes).toHaveValue("01");
  await minutes.fill("2");
  await minutes.press("Tab");
  await dialog
    .getByRole("button", { name: "Suspend camera", exact: true })
    .click();
  await expect(dialogFor(page)).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as unknown as { suspendCalls: unknown[] }).suspendCalls[0],
    ),
  ).toMatchObject({ suspended: true, resume_after_seconds: 120 });
});
