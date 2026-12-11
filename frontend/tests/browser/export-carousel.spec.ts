import { expect, test } from "@playwright/test";

for (const [width, height] of [
  [120, 116],
  [120, 420],
  [160, 420],
  [220, 420],
]) {
  test(`Exports thumbnail actions fit below the title with uniform card pitch at ${width}×${height}px`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("camera-optics-card"));
    await page.evaluate(
      async ({ inlineSize, blockSize }) => {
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
        module.style.cssText = `display:block;width:${inlineSize}px;height:${blockSize}px`;
        const theme = document.createElement("style");
        theme.textContent = themeTokens.cssText.replaceAll(":host", "body");
        document.body.replaceChildren(theme, module);
        selection.publish(
          "camera",
          {},
          { items: [{ entityId: "camera.front", label: "Front" }] },
          () => undefined,
        );
      },
      { inlineSize: width, blockSize: height },
    );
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
    await expect(tile.locator("details, summary")).toHaveCount(0);
    const actions = tile.locator(":scope > .actions");
    await expect(actions.locator("button")).toHaveCount(4);
    const title = await tile.locator(".details").boundingBox();
    const thumbnail = await tile.locator(".thumbnail").boundingBox();
    const row = (await actions.boundingBox())!;
    const scroller = (await module.locator(".scroller").boundingBox())!;
    expect(row.y).toBeGreaterThanOrEqual(title!.y + title!.height - 1);
    expect(row.y).toBeGreaterThanOrEqual(thumbnail!.y + thumbnail!.height);
    expect(row.y + row.height).toBeLessThanOrEqual(before!.y + before!.height);
    for (const button of await actions.locator("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(30);
      expect(box.height).toBeGreaterThanOrEqual(30);
      expect(box.x).toBeGreaterThanOrEqual(before!.x);
      expect(box.x + box.width).toBeLessThanOrEqual(before!.x + before!.width);
      expect(box.y).toBeGreaterThanOrEqual(scroller.y);
      expect(box.y + box.height).toBeLessThanOrEqual(
        scroller.y + scroller.height,
      );
    }
    const edit = actions.getByRole("button", {
      name: "Edit title",
      exact: true,
    });
    await edit.click();
    await expect(module.locator("dialog")).toBeVisible();
    await expect(module.locator("dialog input")).toHaveValue(
      "A long export title that must not change card geometry",
    );
  });
}
