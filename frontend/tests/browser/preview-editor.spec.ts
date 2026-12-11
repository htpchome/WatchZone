import { expect, test } from "@playwright/test";

test("Preview editor saves an independent policy and restores defaults without replacing preview", async ({
  page,
}) => {
  const settingsRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/editor/settings-sections.ts"))
      settingsRequests.push(request.url());
  });
  await page.goto("/");
  await page.waitForFunction(() => !!customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    interface Editor extends HTMLElement {
      setConfig(config: unknown): void;
      updateComplete: Promise<boolean>;
    }
    type Constructor = CustomElementConstructor & {
      getConfigElement(): Promise<Editor>;
    };
    const constructor = customElements.get("camera-optics-card") as Constructor;
    const capture = {
      changes: 0,
      writes: [] as unknown[],
      preview: document.querySelector("camera-optics-card"),
    };
    Object.assign(window, { previewEditorCapture: capture });
    document.addEventListener("context-request", (event) => {
      const request = event as Event & {
        context?: string;
        callback?: (context: { setState(value: unknown): void }) => void;
      };
      if (request.context === "dirtyState") {
        request.callback?.({ setState: (value) => capture.writes.push(value) });
      }
    });
    const config = {
      type: "custom:camera-optics-card",
      title: "Preview editor",
      cameras: [{ entity_id: "camera.front" }],
    };
    const preview = capture.preview as HTMLElement & {
      preview: boolean;
      setConfig(config: unknown): void;
    };
    preview.preview = true;
    preview.setConfig(config);
    const editor = await constructor.getConfigElement();
    editor.id = "preview-policy-editor";
    editor.setConfig(config);
    editor.addEventListener("config-changed", () => {
      capture.changes += 1;
    });
    const dialog = document.createElement(
      "hui-dialog-edit-card",
    ) as HTMLElement & {
      _cardConfig: unknown;
      _updateDirtyState(): void;
    };
    dialog.id = "preview-policy-dialog";
    dialog._cardConfig = config;
    dialog._updateDirtyState = () => undefined;
    const root = dialog.attachShadow({ mode: "open" });
    const save = document.createElement("button");
    save.textContent = "Save";
    save.slot = "primaryAction";
    root.append(editor, save);
    document.body.append(dialog);
    await editor.updateComplete;
  });

  expect(settingsRequests).toHaveLength(0);
  const editor = page.locator("#preview-policy-editor");
  const section = editor.locator('wzc-accordion-item[item-key="preview-page"]');
  await section.locator("summary").click();
  const live = section.locator('[data-setting="preview-live"]');
  await expect.poll(() => settingsRequests.length).toBe(1);
  await expect(live.locator("button")).toHaveText([
    "With Detection",
    "With Alert",
    "Both",
    "Always",
  ]);
  await expect(live.locator('button[data-value="alert"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(
    section.locator('[data-setting="preview-highlight"] button'),
  ).toHaveText(["Off", "Alerts Only", "Detections Only", "Both"]);
  const takeover = section.locator('[data-setting="preview-takeover"]');
  const start = section.locator(
    '[data-setting="preview-start-alert-takeover-on"]',
  );
  await expect(takeover.locator("button")).toHaveText([
    "Alerts",
    "Detections",
    "Both",
  ]);
  await expect(takeover.locator('[data-value="both"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(start).toHaveJSProperty("checked", false);
  await start.evaluate((element) => {
    (element as HTMLElement & { checked: boolean }).checked = true;
    element.dispatchEvent(new Event("change"));
  });
  await live.locator('button[data-value="both"]').click();
  await section
    .locator('[data-setting="preview-highlight"] button[data-value="alerts"]')
    .click();
  await section
    .locator(
      '[data-setting="preview-takeover"] button[data-value="detections"]',
    )
    .click();
  await section
    .locator(
      '[data-setting="preview-snapshot-interval"] button[data-value="30"]',
    )
    .click();
  await section
    .locator('[data-setting="preview-show-meta"]')
    .evaluate((element) => {
      (element as HTMLElement & { checked: boolean }).checked = false;
      element.dispatchEvent(new Event("change"));
    });

  await expect
    .poll(() =>
      page.evaluate(() => {
        const capture = (
          window as unknown as {
            previewEditorCapture: {
              changes: number;
              writes: unknown[];
              preview: Element;
            };
          }
        ).previewEditorCapture;
        return {
          changes: capture.changes,
          writes: capture.writes.length,
          samePreview:
            capture.preview === document.querySelector("camera-optics-card"),
        };
      }),
    )
    .toEqual({ changes: 0, writes: 7, samePreview: true });
  await page
    .locator("#preview-policy-dialog button[slot=primaryAction]")
    .click();
  const saved = await page
    .locator("#preview-policy-dialog")
    .evaluate(
      (element) =>
        (element as HTMLElement & { _cardConfig: Record<string, unknown> })
          ._cardConfig,
    );
  expect(saved.preview_page).toEqual({
    live: "both",
    highlight: "alerts",
    takeover: "detections",
    start_alert_takeover_on: true,
    show_meta: false,
    snapshot_interval: 30,
  });

  await page.locator("#preview-policy-dialog").evaluate(async (element) => {
    const dialog = element as HTMLElement & { _cardConfig: unknown };
    const editor = dialog.shadowRoot?.querySelector(
      "#preview-policy-editor",
    ) as HTMLElement & {
      setConfig(config: unknown): void;
      updateComplete: Promise<boolean>;
    };
    editor.remove();
    const constructor = customElements.get(
      "camera-optics-card",
    ) as CustomElementConstructor & {
      getConfigElement(): Promise<typeof editor>;
    };
    const reopened = await constructor.getConfigElement();
    reopened.id = "preview-policy-editor";
    reopened.setConfig(dialog._cardConfig);
    dialog.shadowRoot?.prepend(reopened);
    await reopened.updateComplete;
  });
  await section.locator("summary").click();
  await expect(live.locator('button[data-value="both"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(
    section.locator('[data-setting="preview-show-meta"]'),
  ).toHaveJSProperty("checked", false);
  await live.locator('button[data-value="alert"]').click();
  await section
    .locator('[data-setting="preview-highlight"] button[data-value="both"]')
    .click();
  await section
    .locator('[data-setting="preview-takeover"] button[data-value="both"]')
    .click();
  await section
    .locator(
      '[data-setting="preview-snapshot-interval"] button[data-value="10"]',
    )
    .click();
  await section
    .locator('[data-setting="preview-show-meta"]')
    .evaluate((element) => {
      (element as HTMLElement & { checked: boolean }).checked = true;
      element.dispatchEvent(new Event("change"));
    });
  await start.evaluate((element) => {
    (element as HTMLElement & { checked: boolean }).checked = false;
    element.dispatchEvent(new Event("change"));
  });
  await page
    .locator("#preview-policy-dialog button[slot=primaryAction]")
    .click();
  expect(
    await page
      .locator("#preview-policy-dialog")
      .evaluate(
        (element) =>
          (element as HTMLElement & { _cardConfig: Record<string, unknown> })
            ._cardConfig.preview_page,
      ),
  ).toBeUndefined();
});
