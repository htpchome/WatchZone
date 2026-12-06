import { expect, test } from "@playwright/test";

for (const blockSize of [44, 64]) {
  test(`camera navigation reserves its ${blockSize}px row before selection arrives`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.evaluate(async (blockSize) => {
      const navigationSource =
        "/src/stage/modules/camera-navigation/camera-navigation.ts";
      const selectionSource = "/src/stage/camera-selection-context.ts";
      const stageStyleSource = "/src/stage/layout-runtime.styles.ts";
      const themeSource = "/src/styles/theme-tokens.ts";
      const [
        { CameraNavigationModule },
        { CameraSelectionContext },
        { stageRuntimeStyles },
        { themeTokens },
      ] = await Promise.all([
        import(navigationSource),
        import(selectionSource),
        import(stageStyleSource),
        import(themeSource),
      ]);
      const owner = document.createElement("div");
      owner.style.cssText = `display:block;width:500px;--wzc-camera-navigation-block-size:${blockSize}px`;
      const root = owner.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = themeTokens.cssText + stageRuntimeStyles.cssText;
      root.append(style);
      const stage = document.createElement("div");
      stage.className = "stage-grid";
      stage.style.cssText =
        "--wzc-stage-grid-columns:1;--wzc-stage-grid-rows:max-content max-content max-content";
      const camera = document.createElement("div");
      camera.style.blockSize = "200px";
      const slot = document.createElement("div");
      slot.className =
        "module-slot placeable-loading placeholder-camera-navigation";
      const placeholder = document.createElement("div");
      placeholder.className = "module-placeholder camera-navigation-skeleton";
      slot.append(placeholder);
      const button = document.createElement("button");
      button.id = "recordings";
      button.textContent = "Recordings";
      button.style.cssText = "width:120px;height:44px";
      stage.append(camera, slot, button);
      root.append(stage);
      document.body.replaceChildren(owner);
      const selection = new CameraSelectionContext();
      const navigation = new CameraNavigationModule();
      navigation.cameraSelection = selection;
      navigation.targetModuleId = "camera";
      const state = {
        clicks: 0,
        async mountReady() {
          slot.className =
            "module-slot placeable-ready placeholder-camera-navigation";
          slot.replaceChildren(navigation);
          await navigation.updateComplete;
        },
        async publish() {
          selection.publish(
            "camera",
            {},
            {
              activeEntityId: "camera.front",
              items: [
                { entityId: "camera.front", label: "Front" },
                { entityId: "camera.back", label: "Back" },
              ],
            },
            () => undefined,
          );
          await navigation.updateComplete;
        },
      };
      button.addEventListener("click", () => {
        state.clicks++;
      });
      (window as unknown as { reservation: typeof state }).reservation = state;
    }, blockSize);
    const toolbar = page.locator("#recordings");
    const before = (await toolbar.boundingBox())!;
    const placeholder = page.locator(".camera-navigation-skeleton");
    expect((await placeholder.boundingBox())!.height).toBe(blockSize);
    await page.evaluate(() =>
      (
        window as unknown as { reservation: { mountReady(): Promise<void> } }
      ).reservation.mountReady(),
    );
    const navigation = page.locator("wzc-camera-navigation");
    const empty = (await navigation.boundingBox())!;
    expect(empty.height).toBe(blockSize);
    expect((await toolbar.boundingBox())!.y).toBe(before.y);
    await page.mouse.move(
      before.x + before.width / 2,
      before.y + before.height / 2,
    );
    await page.mouse.down();
    await page.evaluate(() =>
      (
        window as unknown as { reservation: { publish(): Promise<void> } }
      ).reservation.publish(),
    );
    await expect(
      navigation.getByRole("tab", { name: "Front", exact: true }),
    ).toBeVisible();
    expect((await navigation.boundingBox())!.height).toBe(blockSize);
    expect((await toolbar.boundingBox())!.y).toBe(before.y);
    await page.mouse.up();
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { reservation: { clicks: number } }).reservation
            .clicks,
      ),
    ).toBe(1);
  });
}
