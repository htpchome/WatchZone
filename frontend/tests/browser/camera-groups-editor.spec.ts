import { expect, test } from "@playwright/test";

for (const width of [390, 1100])
  test(`Card editor offers a local groups toggle without shared administration at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const modules: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/features/camera-groups/"))
        modules.push(request.url());
    });
    await page.goto("/");
    await page.waitForFunction(
      () => !!customElements.get("camera-optics-card"),
    );
    await page.evaluate(async () => {
      const path = "/src/editor/camera-optics-card-editor.ts";
      await import(path);
      const captured = { calls: [] as Record<string, unknown>[], changes: 0 };
      Object.assign(window, { groupEditorCapture: captured });
      document.addEventListener("context-request", (event) => {
        const request = event as Event & {
          context?: string;
          callback?: (value: { setState: (value: unknown) => void }) => void;
        };
        if (request.context === "dirtyState")
          request.callback?.({ setState: () => undefined });
      });
      const editor = document.createElement(
        "camera-optics-card-editor",
      ) as HTMLElement & { setConfig(config: unknown): void; hass: unknown };
      editor.id = "shared-groups-editor";
      editor.style.maxWidth = "100%";
      editor.setConfig({
        type: "custom:camera-optics-card",
        cameras: [{ entity_id: "camera.one" }, { entity_id: "camera.two" }],
      });
      editor.hass = {
        locale: { language: "en" },
        states: Object.fromEntries(
          ["one", "two"].map((name) => [
            `camera.${name}`,
            {
              entity_id: `camera.${name}`,
              state: "idle",
              attributes: { friendly_name: name },
            },
          ]),
        ),
        connection: { subscribeMessage: async () => () => undefined },
        callService: async () => undefined,
        hassUrl: (path: string) => path,
        callWS: async (message: Record<string, unknown>) => {
          captured.calls.push(message);
          if (message.type === "camera_optics/camera_groups/list")
            return {
              revision: 4,
              can_manage: true,
              groups: [
                {
                  id: "custom:one",
                  name: "Yard",
                  source: "custom",
                  entity_ids: ["camera.one"],
                  unmapped_count: 0,
                  can_edit: true,
                },
                {
                  id: "provider:two",
                  name: "Doors",
                  source: "provider",
                  scope_id: "frigate:one",
                  scope_name: "Home NVR",
                  entity_ids: ["camera.two"],
                  unmapped_count: 0,
                  can_edit: true,
                },
              ],
              scopes: [
                {
                  id: "frigate:one",
                  name: "Home NVR",
                  entity_id: "camera.two",
                  entity_ids: ["camera.two"],
                  can_manage: true,
                },
              ],
            };
          return { revision: 5 };
        },
      };
      editor.addEventListener("config-changed", () => captured.changes++);
      document.body.replaceChildren(editor);
    });
    const editor = page.locator("#shared-groups-editor");
    await expect(
      editor.getByRole("tab", { name: "Camera Groups", exact: true }),
    ).toHaveCount(0);
    await expect(editor.locator("wzc-camera-groups-panel")).toHaveCount(0);
    const cameras = editor.locator('wzc-accordion-item[item-key="camera"]');
    await cameras.locator("summary").click();
    await expect(cameras.locator("wzc-sortable-tile")).toHaveCount(2);
    const preview = editor.locator(
      'wzc-accordion-item[item-key="preview-page"]',
    );
    await preview.locator("summary").click();
    const includeGroups = preview.locator(
      '[data-setting="preview-include-groups"]',
    );
    await expect(includeGroups).toHaveJSProperty("checked", true);
    await expect(
      preview.locator('a[href="/camera_optics-settings"]'),
    ).toBeVisible();
    await expect(preview).toContainText(/group/i);
    await includeGroups.evaluate((element) => {
      (element as HTMLElement & { checked: boolean }).checked = false;
      element.dispatchEvent(new Event("change"));
    });
    await expect(includeGroups).toHaveJSProperty("checked", false);
    expect(
      await editor.evaluate(
        (element) =>
          (
            element as HTMLElement & {
              _config: { preview_page: { include_groups: boolean } };
            }
          )._config.preview_page.include_groups,
      ),
    ).toBe(false);
    await includeGroups.evaluate((element) => {
      (element as HTMLElement & { checked: boolean }).checked = true;
      element.dispatchEvent(new Event("change"));
    });
    await expect(includeGroups).toHaveJSProperty("checked", true);
    expect(modules).toHaveLength(0);
    expect(
      await page.evaluate(() =>
        (
          window as unknown as {
            groupEditorCapture: { calls: { type: string }[] };
          }
        ).groupEditorCapture.calls.filter((call) =>
          call.type.startsWith("camera_optics/camera_groups/"),
        ),
      ),
    ).toEqual([]);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { groupEditorCapture: { changes: number } })
            .groupEditorCapture.changes,
      ),
    ).toBe(0);
  });
