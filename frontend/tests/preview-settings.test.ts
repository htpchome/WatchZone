import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "lit";
import { renderPreviewPageSettings } from "../src/editor/settings-sections";
import { normalizeCardConfig } from "../src/core/config";
import { englishLocalize } from "../src/core/localization";
import type { CameraGroup } from "../src/api/camera-groups";

const groups: readonly CameraGroup[] = [
  {
    id: "custom:one",
    name: "Front",
    source: "custom",
    entity_ids: ["camera.front"],
    unmapped_count: 0,
    can_edit: true,
  },
  {
    id: "provider:two",
    name: "Back",
    source: "provider",
    provider_name: "Frigate",
    scope_name: "Home NVR",
    entity_ids: ["camera.back"],
    unmapped_count: 0,
    can_edit: true,
  },
];
function setup(
  camera_groups: readonly string[] | null = null,
  groupsLoading = false,
) {
  const container = document.createElement("div");
  document.body.append(container);
  const changed = vi.fn();
  const retry = vi.fn();
  render(
    renderPreviewPageSettings({
      config: normalizeCardConfig({ preview_page: { camera_groups } }),
      localize: englishLocalize,
      groups,
      groupsLoading,
      groupsFailed: false,
      onRetryGroups: retry,
      onPreviewChange: changed,
    }),
    container,
  );
  const selector = container.querySelector(
    '[data-setting="preview-camera-groups"]',
  ) as HTMLElement & {
    value: string[];
    disabled: boolean;
    selector: {
      select: {
        options: { value: string; label: string }[];
        multiple: boolean;
      };
    };
  };
  return { container, selector, changed, retry };
}
afterEach(() => document.body.replaceChildren());
describe("Preview settings presentation", () => {
  it("shows all backend IDs by default without marking config dirty when HA synchronizes their order", () => {
    const { selector, changed } = setup();
    expect(selector.value).toEqual(["custom:one", "provider:two"]);
    expect(selector.selector.select.multiple).toBe(true);
    expect(
      selector.selector.select.options.map((option) => option.label),
    ).toEqual(["Front", "Back (Frigate)"]);
    selector.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: ["provider:two", "custom:one"] },
      }),
    );
    expect(changed).not.toHaveBeenCalled();
    selector.dispatchEvent(
      new CustomEvent("value-changed", { detail: { value: ["custom:one"] } }),
    );
    expect(changed).toHaveBeenCalledWith("camera_groups", ["custom:one"]);
  });
  it("keeps unavailable selected IDs as removable options and writes an explicit empty selection", () => {
    const { selector, changed } = setup(["provider:missing"]);
    expect(selector.value).toEqual(["provider:missing"]);
    expect(selector.selector.select.options).toContainEqual({
      value: "provider:missing",
      label: "Unavailable group (provider:missing)",
    });
    selector.dispatchEvent(
      new CustomEvent("value-changed", { detail: { value: [] } }),
    );
    expect(changed).toHaveBeenCalledWith("camera_groups", []);
  });
  it("ignores initialization events during catalog loading", () => {
    const { selector, changed } = setup(null, true);
    expect(selector.disabled).toBe(true);
    selector.dispatchEvent(
      new CustomEvent("value-changed", { detail: { value: [] } }),
    );
    expect(changed).not.toHaveBeenCalled();
  });
  it("separates three takeover classifications from the default-off start switch", () => {
    const { container, changed } = setup();
    const takeover = container.querySelector(
      '[data-setting="preview-takeover"]',
    ) as HTMLElement & {
      options: { value: string; label: string }[];
      value: string;
    };
    expect(takeover.options).toEqual([
      { label: "Alerts", value: "alerts" },
      { label: "Detections", value: "detections" },
      { label: "Both", value: "both" },
    ]);
    expect(takeover.value).toBe("both");
    const start = container.querySelector(
      '[data-setting="preview-start-alert-takeover-on"]',
    ) as HTMLElement & { checked: boolean };
    expect(start.checked).toBe(false);
    start.checked = true;
    start.dispatchEvent(new Event("change"));
    expect(changed).toHaveBeenCalledWith("start_alert_takeover_on", true);
  });

  it("uses one shared heading and one short explanation for each Preview option", () => {
    const { container } = setup();
    const sections = [...container.querySelectorAll(".segmented-setting")];
    expect(sections).toHaveLength(6);
    expect(
      sections.map((section) =>
        section.querySelector(".segmented-setting-label")!.textContent?.trim(),
      ),
    ).toEqual([
      "Camera Groups",
      "Camera Live",
      "Alert and Detection Highlight",
      "Alert and Detection Takeover",
      "Show Meta Information",
      "Snapshot Update Frequency",
    ]);
    for (const section of sections)
      expect(
        section.querySelectorAll(".segmented-setting-description"),
      ).toHaveLength(1);
    expect(container.querySelector(".editor-guidance")).toBeNull();
    expect(
      container.querySelector('a[href="/camera_optics-settings"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-setting="preview-include-groups"]'),
    ).toBeNull();
  });
});
