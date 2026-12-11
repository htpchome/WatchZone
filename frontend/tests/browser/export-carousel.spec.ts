import { expect, test } from "@playwright/test";

for (const width of [120, 160, 220]) {
  test(`Exports thumbnail cards retain their pitch while actions open at ${width}px`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("camera-optics-card"));
    await page.evaluate(async (inlineSize) => {
      const exportsPath = "/src/stage/modules/exports/exports.ts";
      const selectionPath = "/src/stage/camera-selection-context.ts";
      const themePath = "/src/styles/theme-tokens.ts";
      const { themeTokens } = await import(themePath);
      const { CameraSelectionContext } = await import(selectionPath);
      await import(exportsPath);
      const selection = new CameraSelectionContext();
      const module = document.createElement("wzc-exports") as HTMLElement & {
        api: unknown;
        cameraSelection: unknown;
        presentation: string;
        placeableId: string;
        targetModuleId: string;
      };
      const item = {
        id: "export-1",
        entity_id: "camera.front",
        camera: "front",
        case_id: null,
        case_scope_id: null,
        created_time: 1794352800,
        download_path: "/export.mp4?download=true",
        video_path: "/export.mp4",
        in_progress: false,
        name: "A long export title that must not change card geometry",
        provider_name: "Provider",
        revision: "one",
        thumbnail_path: null,
      };
      Object.assign(module, {
        api: {
          identity: {},
          resolveUrl: (path: string) => path,
          callWS: async (message: { type: string }) =>
            message.type === "camera_optics/cases/list"
              ? { items: [], scopes: [] }
              : {
                  items: [
                    item,
                    { ...item, id: "export-2", name: "Short title" },
                  ],
                },
        },
        cameraSelection: selection,
        placeableId: "exports-rail",
        targetModuleId: "camera",
        presentation: "thumbnail",
      });
      module.style.cssText = `display:block;width:${inlineSize}px;height:420px`;
      const theme = document.createElement("style");
      theme.textContent = themeTokens.cssText.replaceAll(":host", "body");
      document.body.replaceChildren(theme, module);
      selection.publish(
        "camera",
        {},
        { items: [{ entityId: "camera.front", label: "Front" }] },
        () => undefined,
      );
    }, width);
    const module = page.locator("wzc-exports");
    const tile = module.locator(".tile").first();
    await expect(module.locator(".tile")).toHaveCount(2);
    await expect(module.locator(".scroller")).toHaveClass(/wzc-paged-carousel/);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    const before = await tile.boundingBox();
    const other = await module.locator(".tile").nth(1).boundingBox();
    expect(before).not.toBeNull();
    expect(other?.height).toBeCloseTo(before!.height, 1);
    await expect(tile.locator(".title")).toHaveAttribute(
      "title",
      "A long export title that must not change card geometry",
    );
    const actions = tile.locator("details");
    await actions.locator("summary").click();
    await expect(actions).toHaveAttribute("open", "");
    const after = await tile.boundingBox();
    const menu = await actions.boundingBox();
    expect(after?.height).toBeCloseTo(before!.height, 1);
    expect(menu!.y).toBeGreaterThanOrEqual(before!.y);
    expect(menu!.y + menu!.height).toBeLessThanOrEqual(
      before!.y + before!.height,
    );
    const edit = actions.getByRole("button", {
      name: "Edit title",
      exact: true,
    });
    const menuScrolls = await actions.evaluate(
      (element) => element.scrollHeight > element.clientHeight,
    );
    await actions.hover({ position: { x: 15, y: 50 } });
    await page.mouse.wheel(0, 120);
    if (menuScrolls) {
      await expect
        .poll(() => actions.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(0);
    }
    expect(
      await module
        .locator(".scroller")
        .evaluate((element) => element.scrollTop),
    ).toBe(0);
    await edit.click();
    await expect(module.locator("dialog")).toBeVisible();
    await expect(module.locator("dialog input")).toHaveValue(
      "A long export title that must not change card geometry",
    );
  });
}
