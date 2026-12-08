import { expect, test, type Page } from "@playwright/test";

async function openGroupsEditor(
  page: Page,
  width: number,
  selected: readonly string[] | null = null,
) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => !!customElements.get("camera-optics-card"));
  await page.addScriptTag({
    type: "module",
    url: "/src/editor/camera-optics-card-editor.ts",
  });
  await page.evaluate((selected) => {
    const baseline = {
      type: "custom:camera-optics-card",
      cameras: [{ entity_id: "camera.one" }, { entity_id: "camera.two" }],
      ...(selected === null
        ? {}
        : { preview_page: { camera_groups: selected } }),
    };
    const captured = {
      calls: [] as Record<string, unknown>[],
      changes: 0,
      writes: [] as unknown[],
      baseline,
    };
    Object.assign(window, { groupEditorCapture: captured });
    document.addEventListener("context-request", (event) => {
      const request = event as Event & {
        context?: string;
        callback?: (value: { setState: (value: unknown) => void }) => void;
      };
      if (request.context === "dirtyState")
        request.callback?.({
          setState: (value) => captured.writes.push(value),
        });
    });
    const editor = document.createElement(
      "camera-optics-card-editor",
    ) as HTMLElement & { setConfig(config: unknown): void; hass: unknown };
    editor.id = "shared-groups-editor";
    editor.setConfig(baseline);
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
                provider_name: "Frigate",
                scope_id: "frigate:one",
                scope_name: "Home NVR",
                entity_ids: ["camera.two"],
                unmapped_count: 0,
                can_edit: true,
              },
            ],
            scopes: [],
          };
        return { revision: 5 };
      },
    };
    editor.addEventListener("config-changed", () => captured.changes++);
    const dialog = document.createElement(
      "hui-dialog-edit-card",
    ) as HTMLElement & { _cardConfig: unknown; _updateDirtyState(): void };
    dialog.id = "group-editor-dialog";
    dialog._cardConfig = baseline;
    dialog._updateDirtyState = () => undefined;
    const root = dialog.attachShadow({ mode: "open" });
    const save = document.createElement("button");
    save.textContent = "Save";
    save.slot = "primaryAction";
    const cancel = document.createElement("button");
    cancel.textContent = "Cancel";
    cancel.onclick = () => dialog.remove();
    root.append(editor, save, cancel);
    document.body.replaceChildren(dialog);
  }, selected);
  const editor = page.locator("#shared-groups-editor");
  return {
    editor,
    dialog: page.locator("#group-editor-dialog"),
    section: editor.locator('wzc-accordion-item[item-key="preview-page"]'),
  };
}

for (const width of [390, 1100])
  test(`Card editor selects backend camera groups through its ordinary Save and Cancel draft at ${width}px`, async ({
    page,
  }) => {
    const managementRequests: string[] = [];
    page.on("request", (request) => {
      if (/\/features\/(?:administration|camera-groups)\//u.test(request.url()))
        managementRequests.push(request.url());
    });
    const { editor, dialog, section } = await openGroupsEditor(page, width);
    await expect(
      editor.getByRole("tab", { name: "Camera Groups", exact: true }),
    ).toHaveCount(0);
    await expect(editor.locator("wzc-camera-groups-panel")).toHaveCount(0);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { groupEditorCapture: { calls: unknown[] } })
            .groupEditorCapture.calls,
      ),
    ).toEqual([]);
    await section.locator("summary").click();
    const selector = section.locator('[data-setting="preview-camera-groups"]');
    await expect(selector).toHaveJSProperty("value", [
      "custom:one",
      "provider:two",
    ]);
    const options = await selector.evaluate(
      (element) =>
        (
          element as HTMLElement & {
            selector: {
              select: {
                multiple: boolean;
                options: { value: string; label: string }[];
              };
            };
          }
        ).selector.select,
    );
    expect(options.multiple).toBe(true);
    expect(options.options.map((option) => option.value)).toEqual([
      "custom:one",
      "provider:two",
    ]);
    expect(options.options.map((option) => option.label).join(" ")).toMatch(
      /Yard/,
    );
    expect(
      options.options.find((option) => option.value === "provider:two")?.label,
    ).toContain("Doors (Frigate)");
    expect(
      options.options.find((option) => option.value === "custom:one")?.label,
    ).not.toContain("Frigate");
    await expect(section.locator("#preview-groups-label")).toBeVisible();
    await expect(
      section.locator('a[href="/camera_optics-settings"]'),
    ).toBeVisible();
    const groupDescription = section
      .locator("#preview-groups-label")
      .locator("..")
      .locator(".segmented-setting-description")
      .first();
    await expect(groupDescription).toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    await expect(groupDescription).toHaveCSS("border-top-style", "none");
    await expect(
      section.locator('[data-setting="preview-include-groups"]'),
    ).toHaveCount(0);
    await selector.evaluate((element) =>
      element.dispatchEvent(
        new CustomEvent("value-changed", {
          detail: { value: ["provider:two"] },
        }),
      ),
    );
    await expect(selector).toHaveJSProperty("value", ["provider:two"]);
    expect(
      await dialog.evaluate(
        (element) =>
          (element as HTMLElement & { _cardConfig: { preview_page?: unknown } })
            ._cardConfig.preview_page,
      ),
    ).toBeUndefined();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    expect(
      await dialog.evaluate(
        (element) =>
          (
            element as HTMLElement & {
              _cardConfig: { preview_page: { camera_groups: string[] } };
            }
          )._cardConfig.preview_page.camera_groups,
      ),
    ).toEqual(["provider:two"]);
    await selector.evaluate((element) =>
      element.dispatchEvent(
        new CustomEvent("value-changed", { detail: { value: [] } }),
      ),
    );
    await expect(selector).toHaveJSProperty("value", []);
    expect(
      await dialog.evaluate(
        (element) =>
          (
            element as HTMLElement & {
              _cardConfig: { preview_page: { camera_groups: string[] } };
            }
          )._cardConfig.preview_page.camera_groups,
      ),
    ).toEqual(["provider:two"]);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    const reopened = await openGroupsEditor(page, width, ["provider:two"]);
    await reopened.section.locator("summary").click();
    await expect(
      reopened.section.locator('[data-setting="preview-camera-groups"]'),
    ).toHaveJSProperty("value", ["provider:two"]);
    await reopened.section
      .locator('[data-setting="preview-camera-groups"]')
      .evaluate((element) =>
        element.dispatchEvent(
          new CustomEvent("value-changed", { detail: { value: [] } }),
        ),
      );
    await reopened.dialog
      .getByRole("button", { name: "Save", exact: true })
      .click();
    expect(
      await reopened.dialog.evaluate(
        (element) =>
          (
            element as HTMLElement & {
              _cardConfig: { preview_page: { camera_groups: string[] } };
            }
          )._cardConfig.preview_page.camera_groups,
      ),
    ).toEqual([]);
    expect(managementRequests).toEqual([]);
    expect(
      await page.evaluate(() =>
        (
          window as unknown as {
            groupEditorCapture: { calls: { type: string }[] };
          }
        ).groupEditorCapture.calls.filter(
          (call) =>
            call.type.startsWith("camera_optics/camera_groups/") &&
            !call.type.endsWith("/list"),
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

test("Temporarily unavailable chosen camera groups survive backend catalog refresh and Save", async ({
  page,
}) => {
  const chosen = ["custom:one", "custom:temporarily_missing"];
  const { dialog, section } = await openGroupsEditor(page, 1100, chosen);
  await section.locator("summary").click();
  const selector = section.locator('[data-setting="preview-camera-groups"]');
  await expect(selector).toHaveJSProperty("value", chosen);
  await expect
    .poll(() =>
      selector.evaluate(
        (element) =>
          (
            element as HTMLElement & {
              selector: {
                select: { options: { value: string; label: string }[] };
              };
            }
          ).selector.select.options,
      ),
    )
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          value: "custom:temporarily_missing",
          label: expect.stringContaining("Unavailable"),
        }),
      ]),
    );
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  expect(
    await dialog.evaluate(
      (element) =>
        (
          element as HTMLElement & {
            _cardConfig: { preview_page: { camera_groups: string[] } };
          }
        )._cardConfig.preview_page.camera_groups,
    ),
  ).toEqual(chosen);
});
