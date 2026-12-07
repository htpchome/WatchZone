import { expect, test } from "@playwright/test";

for (const width of [390, 1100])
  test(`Shared camera groups editor preserves card settings and source ownership at ${width}px`, async ({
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
      editor.getByRole("tab", { name: "Settings", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    expect(modules).toHaveLength(0);
    const cameras = editor.locator('wzc-accordion-item[item-key="camera"]');
    await cameras.locator("summary").click();
    await expect(cameras.locator("wzc-sortable-tile")).toHaveCount(2);
    await cameras.evaluate((element) =>
      element.setAttribute("data-retained", "yes"),
    );
    await editor
      .getByRole("tab", { name: "Camera Groups", exact: true })
      .click();
    const groups = editor.locator("wzc-camera-groups-panel");
    await expect(groups.locator("wzc-sortable-tile")).toHaveCount(2);
    expect(modules.length).toBeGreaterThan(0);
    await expect(groups).toContainText(
      "cancelling the card editor does not undo saved groups",
    );
    const bounds = await groups.boundingBox();
    expect(bounds!.width).toBeLessThanOrEqual(width);
    const handle = groups
      .locator("wzc-sortable-tile")
      .first()
      .getByRole("button", { name: "Reorder item" });
    await handle.focus();
    await handle.press("ArrowDown");
    await expect(groups.locator("wzc-sortable-tile").first()).toHaveAttribute(
      "item-key",
      "provider:two",
    );
    expect(
      await page.evaluate(() =>
        (
          window as unknown as {
            groupEditorCapture: { calls: { type: string }[] };
          }
        ).groupEditorCapture.calls.filter(
          (call) => !call.type.endsWith("/list"),
        ),
      ),
    ).toEqual([]);
    await groups
      .locator("ha-button")
      .filter({ hasText: "Save group order" })
      .click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          (
            window as unknown as {
              groupEditorCapture: { calls: { type: string }[] };
            }
          ).groupEditorCapture.calls.some((call) =>
            call.type.endsWith("/reorder"),
          ),
        ),
      )
      .toBe(true);
    await groups
      .getByRole("button", { name: "Edit Doors", exact: true })
      .click();
    await expect(
      groups.locator("ha-button").filter({ hasText: "Save to Home NVR" }),
    ).toHaveCount(1);
    await groups.locator("ha-input").evaluate((element) => {
      const input = element as HTMLElement & { value: string };
      input.value = "Entrances";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await groups
      .locator("ha-button")
      .filter({ hasText: "Save to Home NVR" })
      .click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          (
            window as unknown as {
              groupEditorCapture: { calls: Record<string, unknown>[] };
            }
          ).groupEditorCapture.calls.find(
            (call) => call.type === "camera_optics/camera_groups/save",
          ),
        ),
      )
      .toMatchObject({
        group_id: "provider:two",
        scope_id: "frigate:one",
        name: "Entrances",
        entity_ids: ["camera.two"],
      });
    await editor.getByRole("tab", { name: "Settings", exact: true }).click();
    await expect(cameras).toHaveAttribute("data-retained", "yes");
    await expect(cameras.locator("details")).toHaveAttribute("open", "");
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { groupEditorCapture: { changes: number } })
            .groupEditorCapture.changes,
      ),
    ).toBe(0);
  });
