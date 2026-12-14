import { expect, test } from "@playwright/test";

for (const width of [390, 1100]) {
  test(`Camera Only settings preserve draft, preview and Save at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("camera-optics-card"));
    await page.evaluate(async () => {
      type Editor = HTMLElement & {
        setConfig(value: unknown): void;
        updateComplete: Promise<boolean>;
      };
      type CardConstructor = CustomElementConstructor & {
        getConfigElement(): Promise<Editor>;
      };
      const ctor = customElements.get("camera-optics-card") as CardConstructor;
      const capture = {
        changes: 0,
        writes: [] as unknown[],
        preview: document.querySelector("camera-optics-card"),
      };
      Object.assign(window, { cameraOnlyEditorCapture: capture });
      document.addEventListener("context-request", (event) => {
        const request = event as Event & {
          context?: string;
          callback?: (value: { setState(value: unknown): void }) => void;
        };
        if (request.context === "dirtyState")
          request.callback?.({
            setState: (value) => capture.writes.push(value),
          });
      });
      const config = {
        type: "custom:camera-optics-card",
        stage_type: "camera_only",
      };
      const preview = capture.preview as HTMLElement & {
        preview: boolean;
        setConfig(value: unknown): void;
      };
      preview.preview = true;
      preview.setConfig(config);
      const editor = await ctor.getConfigElement();
      editor.id = "camera-only-editor";
      editor.setConfig(config);
      editor.addEventListener("config-changed", () => capture.changes++);
      const dialog = document.createElement(
        "hui-dialog-edit-card",
      ) as HTMLElement & { _cardConfig: unknown; _updateDirtyState(): void };
      dialog.id = "camera-only-dialog";
      dialog._cardConfig = config;
      dialog._updateDirtyState = () => undefined;
      const save = document.createElement("button");
      save.textContent = "Save";
      save.slot = "primaryAction";
      dialog.attachShadow({ mode: "open" }).append(editor, save);
      document.body.append(dialog);
      await editor.updateComplete;
    });
    const editor = page.locator("#camera-only-editor");
    const headers = await editor
      .locator("[data-s] > wzc-accordion-item")
      .evaluateAll((items) =>
        items.map((item) => item.getAttribute("item-key")),
      );
    expect(headers[headers.indexOf("stage-management") + 1]).toBe(
      "camera-only-configuration",
    );
    await expect(editor.locator('[item-key="preview-page"]')).toHaveCount(0);
    const section = editor.locator('[item-key="camera-only-configuration"]');
    await section.locator("summary").click();
    const activity = section.locator(
      '[data-setting="camera-only-activity-carousel"]',
    );
    const alerts = section.locator(
      '[data-setting="camera-only-recent-alerts"]',
    );
    const thumbnails = section.locator(
      '[data-setting="camera-only-recent-alert-highlight"]',
    );
    await expect(activity.getByRole("radio")).toHaveText([
      "None",
      "Overlay Camera",
      "Open Outside",
    ]);
    await expect(activity.locator('[data-value="overlay"]')).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(section).toContainText("not enough room beside the card");
    await expect(thumbnails).toHaveCount(0);
    await activity
      .getByRole("radio", { name: "Open Outside", exact: true })
      .click();
    await alerts
      .getByRole("radio", { name: "Active Camera", exact: true })
      .click();
    await thumbnails
      .getByRole("radio", { name: "Alerts", exact: true })
      .click();
    await expect(section).not.toContainText("loop automatically");
    await alerts.getByRole("radio", { name: "None", exact: true }).click();
    await expect(thumbnails).toHaveCount(0);
    await alerts
      .getByRole("radio", { name: "All Cameras", exact: true })
      .click();
    await expect(thumbnails.locator('[data-value="alerts"]')).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page
      .locator("#camera-only-dialog")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    expect(
      await page
        .locator("#camera-only-dialog")
        .evaluate(
          (element) =>
            (element as HTMLElement & { _cardConfig: unknown })._cardConfig,
        ),
    ).toEqual({
      type: "custom:camera-optics-card",
      stage_type: "camera_only",
      camera_only: {
        activity_carousel: "outside",
        recent_alerts: "all",
        recent_alert_highlight: "alerts",
      },
    });
    const state = await page.evaluate(() => {
      const capture = (
        window as unknown as {
          cameraOnlyEditorCapture: { changes: number; preview: Element };
        }
      ).cameraOnlyEditorCapture;
      return {
        changes: capture.changes,
        samePreview:
          capture.preview === document.querySelector("camera-optics-card"),
      };
    });
    expect(state).toEqual({ changes: 0, samePreview: true });
    await thumbnails.getByRole("radio", { name: "Both", exact: true }).click();
    await alerts.getByRole("radio", { name: "None", exact: true }).click();
    await activity
      .getByRole("radio", { name: "Overlay Camera", exact: true })
      .click();
    await page
      .locator("#camera-only-dialog")
      .getByRole("button", { name: "Save", exact: true })
      .click();
    expect(
      await page
        .locator("#camera-only-dialog")
        .evaluate(
          (element) =>
            (element as HTMLElement & { _cardConfig: unknown })._cardConfig,
        ),
    ).toEqual({ type: "custom:camera-optics-card", stage_type: "camera_only" });
  });
}

test("Reviews classification commits separately from Camera Only thumbnail policies", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const ctor = customElements.get(
      "camera-optics-card",
    ) as CustomElementConstructor & {
      getConfigElement(): Promise<
        HTMLElement & { setConfig(value: unknown): void }
      >;
    };
    const editor = await ctor.getConfigElement();
    editor.id = "classification-editor";
    editor.setConfig({
      type: "custom:camera-optics-card",
      stage_type: "camera_only",
      camera_only: {
        recent_alerts: "all",
        recent_activity: "detections",
        recent_alert_highlight: "alerts",
      },
    });
    const dialog = document.createElement(
      "hui-dialog-edit-card",
    ) as HTMLElement & { _cardConfig: unknown; _updateDirtyState(): void };
    dialog.id = "classification-dialog";
    Object.assign(dialog, {
      _cardConfig: {
        type: "custom:camera-optics-card",
        stage_type: "camera_only",
        camera_only: {
          recent_alerts: "all",
          recent_activity: "detections",
          recent_alert_highlight: "alerts",
        },
      },
    });
    dialog._updateDirtyState = () => undefined;
    const save = document.createElement("button");
    save.slot = "primaryAction";
    save.textContent = "Save";
    dialog.attachShadow({ mode: "open" }).append(editor, save);
    document.body.append(dialog);
  });
  const editor = page.locator("#classification-editor");
  await editor.locator('[item-key="reviews"] summary').click();
  const control = editor.locator('[data-setting="review-display"]');
  await expect(control.getByRole("radio")).toHaveText([
    "Alerts",
    "Detections",
    "Both",
  ]);
  await expect(control.locator('[data-value="both"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await control.getByRole("radio", { name: "Alerts", exact: true }).click();
  await page
    .locator("#classification-dialog")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  const config = await page
    .locator("#classification-dialog")
    .evaluate(
      (element) =>
        (element as HTMLElement & { _cardConfig: unknown })._cardConfig,
    );
  expect(config).toMatchObject({
    review_display: "alerts",
    camera_only: {
      recent_activity: "detections",
      recent_alert_highlight: "alerts",
    },
  });
  await editor
    .locator('[item-key="camera-only-configuration"] summary')
    .click();
  await expect(
    editor.locator(
      '[data-setting="camera-only-recent-activity"] [data-value="detections"]',
    ),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    editor.locator(
      '[data-setting="camera-only-recent-alert-highlight"] [data-value="alerts"]',
    ),
  ).toHaveAttribute("aria-checked", "true");
});
