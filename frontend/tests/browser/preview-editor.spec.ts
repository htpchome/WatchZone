import { expect, test } from "@playwright/test";

test("editor saves shared activity and Preview-only settings without replacing the preview", async ({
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
    const constantsPath = "/src/core/constants.ts";
    const { EDITOR_PREVIEW_DRAFT_EVENT } = await import(constantsPath);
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
      draft: null as Record<string, unknown> | null,
    };
    Object.assign(window, { previewEditorCapture: capture });
    window.addEventListener(EDITOR_PREVIEW_DRAFT_EVENT, (event: Event) => {
      capture.draft = (
        event as CustomEvent<{ config: typeof capture.draft }>
      ).detail.config;
    });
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
    const haEditor = document.createElement(
      "hui-card-element-editor",
    ) as HTMLElement & { sectionConfig: { column_span: number } };
    haEditor.sectionConfig = { column_span: 2 };
    haEditor.append(editor);
    root.append(haEditor, save);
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
  const phoneColumns = section.getByRole("spinbutton", {
    name: "Mobile Phone",
  });
  const standardColumns = section.getByRole("spinbutton", {
    name: "PC and Tablet",
  });
  await expect(phoneColumns).toHaveValue("2");
  await expect(phoneColumns).toHaveAttribute("max", "2");
  await expect(standardColumns).toHaveValue("3");
  await expect(standardColumns).toHaveAttribute("max", "3");
  await expect(
    section.getByRole("button", { name: "Increase PC and Tablet" }),
  ).toBeDisabled();
  await expect(
    section.getByText(
      "This Sections layout limits the PC and Tablet picker to 3 columns.",
    ),
  ).toBeVisible();
  await section.getByRole("button", { name: "Decrease Mobile Phone" }).click();
  await section.getByRole("button", { name: "Decrease PC and Tablet" }).click();
  await expect(
    section.locator(
      '[data-setting="preview-highlight"], [data-setting="preview-takeover"], [data-setting="preview-start-alert-takeover-on"]',
    ),
  ).toHaveCount(0);
  await live.locator('button[data-value="both"]').click();
  const snapshot = section.locator(
    '[data-setting="preview-snapshot-interval"]',
  );
  await snapshot.locator('button[data-value="30"]').click();
  const meta = section.locator('[data-setting="preview-show-meta"]');
  await meta.evaluate((element) => {
    (element as HTMLElement & { checked: boolean }).checked = false;
    element.dispatchEvent(new Event("change"));
  });

  const reviews = editor.locator('wzc-accordion-item[item-key="reviews"]');
  await reviews.locator("summary").click();
  const outline = reviews.locator('[data-setting="alert-detection-highlight"]');
  await expect(outline).toHaveJSProperty(
    "label",
    "Alert and Detection Camera Outline",
  );
  await expect(outline.locator("button")).toHaveText([
    "Off",
    "Alerts Only",
    "Detections Only",
    "Both",
  ]);
  const takeover = reviews.locator('[data-setting="alert-detection-takeover"]');
  await expect(takeover.locator("button")).toHaveText([
    "Alerts",
    "Detections",
    "Both",
  ]);
  await expect(takeover.locator('[data-value="both"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  const start = reviews.locator('[data-config-key="start_alert_takeover_on"]');
  await expect(start).toHaveJSProperty("checked", false);
  await outline.locator('button[data-value="alerts"]').click();
  await takeover.locator('button[data-value="detections"]').click();
  await start.evaluate((element) => {
    (element as HTMLElement & { checked: boolean }).checked = true;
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
    .toEqual({ changes: 0, writes: 9, samePreview: true });
  const previewDraft = await page.evaluate(() => {
    const capture = (
      window as unknown as {
        previewEditorCapture: { draft: Record<string, unknown> | null };
      }
    ).previewEditorCapture;
    return capture.draft;
  });
  expect(previewDraft).toMatchObject({
    alert_detection_highlight: "alerts",
    alert_detection_takeover: "detections",
    start_alert_takeover_on: true,
    preview_page: {
      grid_columns: 2,
      grid_columns_phone: 1,
      live: "both",
      show_meta: false,
      snapshot_interval: 30,
    },
  });
  for (const key of ["highlight", "takeover", "start_alert_takeover_on"])
    expect(previewDraft?.preview_page).not.toHaveProperty(key);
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
  expect(saved).toMatchObject({
    alert_detection_highlight: "alerts",
    alert_detection_takeover: "detections",
    start_alert_takeover_on: true,
  });
  expect(saved.preview_page).toEqual({
    grid_columns: 2,
    grid_columns_phone: 1,
    live: "both",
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
  await expect(standardColumns).toHaveAttribute("max", "8");
  await expect(standardColumns).toHaveValue("2");
  await expect(phoneColumns).toHaveValue("1");
  await phoneColumns.fill("2");
  await standardColumns.fill("4");
  await expect(live.locator('button[data-value="both"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(
    section.locator('[data-setting="preview-show-meta"]'),
  ).toHaveJSProperty("checked", false);
  await live.locator('button[data-value="alert"]').click();
  await snapshot.locator('button[data-value="10"]').click();
  await meta.evaluate((element) => {
    (element as HTMLElement & { checked: boolean }).checked = true;
    element.dispatchEvent(new Event("change"));
  });

  await reviews.locator("summary").click();
  await expect(outline.locator('[data-value="alerts"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(takeover.locator('[data-value="detections"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(start).toHaveJSProperty("checked", true);
  await outline.locator('button[data-value="both"]').click();
  await takeover.locator('button[data-value="both"]').click();
  await start.evaluate((element) => {
    (element as HTMLElement & { checked: boolean }).checked = false;
    element.dispatchEvent(new Event("change"));
  });
  await page
    .locator("#preview-policy-dialog button[slot=primaryAction]")
    .click();
  const reset = await page
    .locator("#preview-policy-dialog")
    .evaluate(
      (element) =>
        (element as HTMLElement & { _cardConfig: Record<string, unknown> })
          ._cardConfig,
    );
  for (const key of [
    "preview_page",
    "alert_detection_highlight",
    "alert_detection_takeover",
    "start_alert_takeover_on",
  ]) {
    expect(reset).not.toHaveProperty(key);
  }
});
