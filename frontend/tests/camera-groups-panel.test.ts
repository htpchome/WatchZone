import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureCameraGroupsPanel } from "../src/features/administration/camera-groups";
import type { CameraGroupsPanel } from "../src/features/administration/camera-groups";
import english from "../src/locales/administration/en.json";
import { localizeAdditionalCatalog } from "../src/core/localization";
import type { CameraGroupListResult } from "../src/api/camera-groups";
import type {
  HomeAssistant,
  HomeAssistantApi,
  HomeAssistantMessage,
} from "../src/core/home-assistant";
import {
  CAMERA_GROUPS_PANEL_TAG,
  SORTABLE_REORDER_EVENT,
} from "../src/core/constants";

function harness(canManage = true) {
  let result: CameraGroupListResult = {
    revision: 3,
    can_manage: canManage,
    groups: [
      {
        id: "custom:yard",
        name: "Yard",
        source: "custom",
        entity_ids: ["camera.one"],
        unmapped_count: 0,
        can_edit: canManage,
      },
      {
        id: "provider:doors",
        name: "Doors",
        source: "provider",
        provider_name: "Frigate",
        scope_id: "scope:one",
        scope_name: "Security",
        entity_ids: ["camera.two"],
        unmapped_count: 1,
        can_edit: canManage,
      },
    ],
    scopes: [
      {
        id: "scope:one",
        name: "Security",
        entity_id: "camera.two",
        entity_ids: ["camera.two", "camera.three"],
        can_manage: canManage,
      },
    ],
  };
  const callWS = vi.fn(
    async (message: HomeAssistantMessage): Promise<unknown> => {
      if (message.type.endsWith("/list")) return result;
      result = { ...result, revision: result.revision + 1 };
      return { revision: result.revision, id: message.id ?? "custom:new" };
    },
  );
  const connection = { subscribeMessage: async () => () => undefined };
  const api: HomeAssistantApi = {
    identity: connection,
    callWS: callWS as HomeAssistantApi["callWS"],
    resolveUrl: (path) => path,
    subscribeMessage: connection.subscribeMessage,
  };
  const hass: HomeAssistant = {
    connection,
    callWS: callWS as HomeAssistant["callWS"],
    callService: async () => undefined as never,
    hassUrl: (path) => path,
    states: Object.fromEntries(
      ["one", "two", "three"].map((name) => [
        `camera.${name}`,
        {
          entity_id: `camera.${name}`,
          state: "idle",
          attributes: { friendly_name: name },
        },
      ]),
    ),
  };
  return { api, hass, callWS };
}
async function mount(canManage = true) {
  const fixture = harness(canManage);
  const panel = document.createElement(
    CAMERA_GROUPS_PANEL_TAG,
  ) as CameraGroupsPanel;
  panel.localize = localizeAdditionalCatalog(english, "en");
  panel.api = fixture.api;
  panel.hass = fixture.hass;
  panel.entityIds = ["camera.one", "camera.two"];
  document.body.append(panel);
  await vi.waitFor(() =>
    expect(panel.shadowRoot?.querySelectorAll(".group-tile")).toHaveLength(2),
  );
  return { ...fixture, panel };
}
function action(
  panel: CameraGroupsPanel,
  label: string,
): HTMLElement & { disabled: boolean } {
  const element = [
    ...panel.shadowRoot!.querySelectorAll<HTMLElement>("button.wzc-button"),
  ].find((node) => node.textContent?.trim() === label);
  expect(element, `action ${label}`).toBeDefined();
  return element as HTMLElement & { disabled: boolean };
}
async function setName(panel: CameraGroupsPanel, name: string) {
  const input = panel.shadowRoot!.querySelector(
    "input[type=text]",
  ) as HTMLElement & {
    value: string;
  };
  input.value = name;
  input.dispatchEvent(new Event("input"));
  await panel.updateComplete;
}
async function setMembers(panel: CameraGroupsPanel, ids: string[]) {
  const current = [
    ...panel.shadowRoot!.querySelectorAll("[data-members] wzc-sortable-tile"),
  ].map((tile) => tile.getAttribute("item-key")!);
  for (const id of current.filter((id) => !ids.includes(id))) {
    (
      panel.shadowRoot!.querySelector(
        `[data-members] [item-key="${id}"] button`,
      ) as HTMLButtonElement
    ).click();
    await panel.updateComplete;
  }
  for (const id of ids.filter((id) => !current.includes(id))) {
    const select = panel.shadowRoot!.querySelector<HTMLSelectElement>(
      "[data-member-picker]",
    )!;
    select.value = id;
    select.dispatchEvent(new Event("change"));
    await panel.updateComplete;
    action(panel, "Add camera").click();
    await panel.updateComplete;
  }
}

beforeEach(async () => {
  HTMLDialogElement.prototype.showModal ??= function (): void {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (value = ""): void {
    this.returnValue = value;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  await ensureCameraGroupsPanel();
});
afterEach(() => document.body.replaceChildren());

describe("shared camera group panel", () => {
  it("loads provider scopes without mutating the enclosing card draft", async () => {
    const { panel, callWS } = await mount();
    const changed = vi.fn();
    panel.addEventListener("config-changed", changed);
    expect(callWS).toHaveBeenCalledExactlyOnceWith({
      type: "camera_optics/camera_groups/list",
      entity_ids: ["camera.one", "camera.two"],
      all_cameras: true,
    });
    expect(panel.shadowRoot!.textContent).toContain(
      "Removing a group does not remove its cameras",
    );
    action(panel, "Add camera group").click();
    await panel.updateComplete;
    await setName(panel, "Garden");
    await setMembers(panel, ["camera.one"]);
    expect(changed).not.toHaveBeenCalled();
    expect(callWS).toHaveBeenCalledTimes(1);
  });
  it("requires valid changes and an explicit destination-labelled save", async () => {
    const { panel, callWS } = await mount();
    action(panel, "Add camera group").click();
    await panel.updateComplete;
    expect(action(panel, "Save custom group").disabled).toBe(true);
    await setName(panel, "Garden");
    await setMembers(panel, ["camera.one"]);
    expect(action(panel, "Save custom group").disabled).toBe(false);
    action(panel, "Save custom group").click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/camera_groups/save",
        revision: 3,
        name: "Garden",
        entity_ids: ["camera.one"],
      }),
    );
    await vi.waitFor(() =>
      expect(panel.shadowRoot!.querySelector("form")).toBeNull(),
    );
    expect(
      callWS.mock.calls.filter(([message]) => message.type.endsWith("/list")),
    ).toHaveLength(2);
  });
  it("keeps native source fixed and limits membership to authorized source cameras", async () => {
    const { panel, callWS } = await mount();
    (
      panel.shadowRoot!.querySelector(
        '[aria-label="Edit Doors (Frigate)"]',
      ) as HTMLButtonElement
    ).click();
    await panel.updateComplete;
    expect(action(panel, "Save to Security").disabled).toBe(true);
    expect(panel.shadowRoot!.textContent).toContain("will be preserved");
    const source = panel.shadowRoot!.querySelector(
      "[data-source-picker]",
    ) as HTMLElement & { disabled: boolean };
    expect(source.disabled).toBe(true);
    await setName(panel, "Entrances");
    await setMembers(panel, ["camera.one", "camera.two", "camera.three"]);
    action(panel, "Save to Security").click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/camera_groups/save",
        revision: 3,
        group_id: "provider:doors",
        scope_id: "scope:one",
        name: "Entrances",
        entity_ids: ["camera.two", "camera.three"],
      }),
    );
  });
  it("disables management for read-only users and exposes no global sorter", async () => {
    const { panel, callWS } = await mount(false);
    expect(panel.shadowRoot!.querySelector("wzc-sortable-list")).toBeNull();
    expect(action(panel, "Add camera group").hasAttribute("disabled")).toBe(
      true,
    );
    expect(
      panel.shadowRoot!.querySelector('[aria-label="Edit Yard"]'),
    ).toHaveProperty("disabled", true);
    action(panel, "Add camera group").click();
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelector("form")).toBeNull();
    expect(callWS).toHaveBeenCalledTimes(1);
  });

  it("requires confirmation before removing a group", async () => {
    const { panel, callWS } = await mount();
    (
      panel.shadowRoot!.querySelector(
        '[aria-label="Remove Yard"]',
      ) as HTMLButtonElement
    ).click();
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelector("dialog")?.open).toBe(true);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(
      panel.shadowRoot!.querySelector(".source-removal-warning"),
    ).toBeNull();
    action(panel, "Remove group").click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/camera_groups/delete",
        revision: 3,
        group_id: "custom:yard",
      }),
    );
  });
  it("warns that native deletion removes the source group before submitting it", async () => {
    const { panel, callWS } = await mount();
    (
      panel.shadowRoot!.querySelector(
        '[aria-label="Remove Doors (Frigate)"]',
      ) as HTMLButtonElement
    ).click();
    await panel.updateComplete;
    expect(
      panel.shadowRoot!.querySelector(".source-removal-warning")?.textContent,
    ).toContain("This also removes the group from Frigate (Security).");
    expect(callWS).toHaveBeenCalledTimes(1);
    action(panel, "Cancel").click();
    await panel.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(panel.shadowRoot!.querySelector("dialog")?.open).toBe(false);
    (
      panel.shadowRoot!.querySelector(
        '[aria-label="Remove Doors (Frigate)"]',
      ) as HTMLButtonElement
    ).click();
    await panel.updateComplete;
    action(panel, "Remove group").click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/camera_groups/delete",
        revision: 3,
        group_id: "provider:doors",
      }),
    );
  });

  it("retains the editable draft and centralizes failed-save errors", async () => {
    const { panel, callWS } = await mount();
    callWS.mockImplementation(async (message) => {
      if (message.type.endsWith("/save")) throw new Error("signed URL secret");
      return { revision: 3, can_manage: true, groups: [], scopes: [] };
    });
    action(panel, "Add camera group").click();
    await panel.updateComplete;
    await setName(panel, "Garden");
    await setMembers(panel, ["camera.one"]);
    action(panel, "Save custom group").click();
    await vi.waitFor(() =>
      expect(
        panel.shadowRoot!.querySelector("wzc-toast-region"),
      ).toHaveProperty(
        "notices",
        expect.arrayContaining([
          expect.objectContaining({
            severity: "error",
            message:
              "Unable to save camera groups. Reload the groups and try again.",
          }),
        ]),
      ),
    );
    expect(panel.shadowRoot!.querySelector("form")).not.toBeNull();
    expect(panel.shadowRoot!.textContent).not.toContain("signed URL secret");
  });
  it("discards an unsaved group when the Home Assistant connection identity changes", async () => {
    const { panel, callWS } = await mount();
    action(panel, "Add camera group").click();
    await panel.updateComplete;
    await setName(panel, "Private old-server draft");
    const next = harness(false);
    panel.api = next.api;
    panel.hass = next.hass;
    await vi.waitFor(() => expect(next.callWS).toHaveBeenCalledTimes(1));
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelector("form")).toBeNull();
    expect(panel.shadowRoot!.textContent).not.toContain(
      "Private old-server draft",
    );
    expect(callWS).toHaveBeenCalledTimes(1);
  });

  it("does not let an old connection completion unlock a new connection's pending write", async () => {
    const { panel, callWS } = await mount();
    let finishOld!: (value: unknown) => void;
    const oldSave = new Promise<unknown>((resolve) => {
      finishOld = resolve;
    });
    callWS.mockImplementation(async () => oldSave);
    action(panel, "Add camera group").click();
    await panel.updateComplete;
    await setName(panel, "Old group");
    action(panel, "Save custom group").click();
    await panel.updateComplete;
    const next = harness();
    const nextDefault = next.callWS.getMockImplementation()!;
    let finishNew!: (value: unknown) => void;
    const newSave = new Promise<unknown>((resolve) => {
      finishNew = resolve;
    });
    next.callWS.mockImplementation((message) =>
      message.type.endsWith("/save") ? newSave : nextDefault(message),
    );
    panel.api = next.api;
    panel.hass = next.hass;
    await vi.waitFor(() => expect(next.callWS).toHaveBeenCalledTimes(1));
    await panel.updateComplete;
    action(panel, "Add camera group").click();
    await panel.updateComplete;
    await setName(panel, "New group");
    action(panel, "Save custom group").click();
    await panel.updateComplete;
    finishOld({ revision: 4 });
    await Promise.resolve();
    await Promise.resolve();
    await panel.updateComplete;
    expect(action(panel, "Save custom group").disabled).toBe(true);
    finishNew({ revision: 4 });
    await vi.waitFor(() =>
      expect(panel.shadowRoot!.querySelector("form")).toBeNull(),
    );
  });

  it("defers hidden-tab discovery and refreshes only when the tab becomes active", async () => {
    const fixture = harness();
    const panel = document.createElement(
      CAMERA_GROUPS_PANEL_TAG,
    ) as CameraGroupsPanel;
    panel.active = false;
    panel.localize = localizeAdditionalCatalog(english, "en");
    panel.api = fixture.api;
    panel.hass = fixture.hass;
    panel.entityIds = ["camera.one"];
    document.body.append(panel);
    await panel.updateComplete;
    panel.entityIds = ["camera.two"];
    await panel.updateComplete;
    expect(fixture.callWS).not.toHaveBeenCalled();
    panel.active = true;
    await vi.waitFor(() => expect(fixture.callWS).toHaveBeenCalledTimes(1));
    await panel.updateComplete;
    expect(fixture.callWS).toHaveBeenLastCalledWith({
      type: "camera_optics/camera_groups/list",
      entity_ids: ["camera.two"],
      all_cameras: true,
    });
    panel.active = false;
    await panel.updateComplete;
    panel.entityIds = ["camera.one", "camera.two"];
    await panel.updateComplete;
    expect(fixture.callWS).toHaveBeenCalledTimes(1);
    panel.active = true;
    await vi.waitFor(() => expect(fixture.callWS).toHaveBeenCalledTimes(2));
  });

  it("does not rebase an old membership draft onto a refreshed revision", async () => {
    const { panel, callWS } = await mount();
    const original = callWS.getMockImplementation()!;
    const initial = (await original({
      type: "camera_optics/camera_groups/list",
    })) as CameraGroupListResult;
    (
      panel.shadowRoot!.querySelector(
        '[aria-label="Edit Doors (Frigate)"]',
      ) as HTMLButtonElement
    ).click();
    await panel.updateComplete;
    await setName(panel, "My unsaved name");
    callWS.mockImplementation(async (message) =>
      message.type.endsWith("/list")
        ? {
            ...initial,
            revision: 4,
            groups: initial.groups.map((group) =>
              group.source === "provider"
                ? { ...group, entity_ids: ["camera.three"] }
                : group,
            ),
          }
        : original(message),
    );
    action(panel, "Reload groups").click();
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(2));
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelector("input[type=text]")).toHaveProperty(
      "value",
      "My unsaved name",
    );
    expect(action(panel, "Save to Security").disabled).toBe(true);
    action(panel, "Save to Security").click();
    await panel.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(panel.shadowRoot!.textContent).toContain(
      "Groups changed after you began editing",
    );
    action(panel, "Reopen latest group").click();
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelector("input[type=text]")).toHaveProperty(
      "value",
      "Doors",
    );
    await setName(panel, "Reviewed name");
    action(panel, "Save to Security").click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/camera_groups/save",
        revision: 4,
        group_id: "provider:doors",
        scope_id: "scope:one",
        name: "Reviewed name",
        entity_ids: ["camera.three"],
      }),
    );
  });

  it("finishes an explicit write while hidden without starting another background listing", async () => {
    const { panel, callWS } = await mount();
    const original = callWS.getMockImplementation()!;
    let finish!: (value: unknown) => void;
    const saved = new Promise<unknown>((resolve) => {
      finish = resolve;
    });
    callWS.mockImplementation((message) =>
      message.type.endsWith("/save") ? saved : original(message),
    );
    action(panel, "Add camera group").click();
    await panel.updateComplete;
    await setName(panel, "Saving group");
    action(panel, "Save custom group").click();
    await panel.updateComplete;
    panel.active = false;
    await panel.updateComplete;
    finish({ revision: 4 });
    await vi.waitFor(() =>
      expect(panel.shadowRoot!.querySelector("form")).toBeNull(),
    );
    expect(callWS).toHaveBeenCalledTimes(2);
    panel.active = true;
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(3));
  });

  it("shows a concrete custom destination label and maps it to custom storage", async () => {
    const { panel, callWS } = await mount();
    action(panel, "Add camera group").click();
    await panel.updateComplete;
    const destination = panel.shadowRoot!.querySelector<HTMLSelectElement>(
      "[data-source-picker]",
    )!;
    expect(destination.value).toBe("custom");
    expect(destination.selectedOptions[0].textContent?.trim()).toBe(
      "CameraOptics custom group",
    );
    destination.value = "scope:one";
    destination.dispatchEvent(new Event("change"));
    await panel.updateComplete;
    destination.value = "custom";
    destination.dispatchEvent(new Event("change"));
    await panel.updateComplete;
    await setName(panel, "Custom again");
    action(panel, "Save custom group").click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/camera_groups/save",
        revision: 3,
        name: "Custom again",
        entity_ids: [],
      }),
    );
  });

  it("reorders short member tiles within one group and saves their exact order", async () => {
    const { panel, callWS } = await mount();
    (
      panel.shadowRoot!.querySelector(
        '[aria-label="Edit Yard"]',
      ) as HTMLButtonElement
    ).click();
    await panel.updateComplete;
    await setMembers(panel, ["camera.one", "camera.two", "camera.three"]);
    const list = panel.shadowRoot!.querySelector("[data-members]")!;
    list.dispatchEvent(
      new CustomEvent(SORTABLE_REORDER_EVENT, {
        detail: { itemKey: "camera.one", fromIndex: 0, toIndex: 2 },
        bubbles: true,
        composed: true,
      }),
    );
    await panel.updateComplete;
    expect(
      [...list.querySelectorAll("wzc-sortable-tile")].map((tile) =>
        tile.getAttribute("item-key"),
      ),
    ).toEqual(["camera.two", "camera.three", "camera.one"]);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(panel.shadowRoot!.textContent).not.toContain("Save group order");
    action(panel, "Save custom group").click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/camera_groups/save",
        revision: 3,
        group_id: "custom:yard",
        name: "Yard",
        entity_ids: ["camera.two", "camera.three", "camera.one"],
      }),
    );
  });

  it("removes membership without deleting a camera and restores the no-op save state", async () => {
    const { panel, callWS } = await mount();
    (
      panel.shadowRoot!.querySelector(
        '[aria-label="Edit Yard"]',
      ) as HTMLButtonElement
    ).click();
    await panel.updateComplete;
    await setMembers(panel, ["camera.one", "camera.two"]);
    expect(action(panel, "Save custom group").hasAttribute("disabled")).toBe(
      false,
    );
    (
      panel.shadowRoot!.querySelector(
        '[aria-label="Remove two from group"]',
      ) as HTMLButtonElement
    ).click();
    await panel.updateComplete;
    expect(action(panel, "Save custom group").hasAttribute("disabled")).toBe(
      true,
    );
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(panel.hass!.states["camera.two"]).toBeDefined();
  });
});
