import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  EXPORT_NAME_CONFIRM_EVENT,
  EXPORT_NAME_DIALOG_TAG,
  EXPORTS_CHANGED_EVENT,
  EXPORTS_TAG,
  RECORDED_MEDIA_OPEN_EVENT,
} from "../src/core/constants";
import type { ExportItem } from "../src/api/exports";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { RecordedMediaRequest } from "../src/core/recorded-media";
import {
  type ExportNameConfirmation,
  type ExportNameDialog,
  startExportJob,
} from "../src/features/exports";
import "../src/features/exports/export-name-dialog";
import { CameraSelectionContext } from "../src/stage/camera-selection-context";
import { ExportFilterContext } from "../src/stage/export-filter-context";
import type { ExportsModule } from "../src/stage/modules/exports/exports";
import "../src/stage/modules/exports/exports";
import { ExportsController } from "../src/stage/modules/exports/exports.controller";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (): void {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (): void {
    this.removeAttribute("open");
  };
});

const readyExport = {
  camera: "front",
  case_id: null,
  case_scope_id: "frigate:entry-1",
  created_time: 1_794_352_800,
  download_path: "/api/camera_optics/exports/front-1/video?download=true",
  entity_id: "camera.front",
  id: "front-1",
  in_progress: false,
  name: "Front visitor",
  provider_name: "Frigate",
  revision: "one",
  thumbnail_path: "/api/camera_optics/exports/front-1/thumbnail?authSig=one",
  video_path: "/api/camera_optics/exports/front-1/video",
};

const caseScope = {
  entity_id: "camera.front",
  id: "frigate:entry-1",
  name: "Frigate",
};

const evidenceCase = {
  created_time: 1_794_352_700,
  description: "Front entrance evidence",
  download_path:
    "/api/camera_optics/cases/archive/camera.front/case-1?download=true",
  entity_id: "camera.front",
  id: "case-1",
  name: "Front entrance",
  scope_id: caseScope.id,
  scope_name: caseScope.name,
  updated_time: 1_794_352_900,
};

const processingExport = {
  ...readyExport,
  camera: "driveway",
  created_time: Date.now() / 1_000,
  entity_id: "camera.driveway",
  id: "driveway-1",
  in_progress: true,
  name: "Driveway vehicle",
  revision: "two",
};

const stalledExport = {
  ...processingExport,
  created_time: 0,
  id: "driveway-stalled",
  name: "Stalled driveway vehicle",
};

describe("exports module", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("keeps playback and export actions separate in thumbnail presentation", async () => {
    const callWS = vi.fn(async (message: { type: string }) =>
      message.type === "camera_optics/cases/list"
        ? { items: [], scopes: [] }
        : { items: [readyExport] },
    );
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    const selection = new CameraSelectionContext();
    Object.assign(module, {
      api: { callWS, identity: {}, resolveUrl: (path: string) => path },
      cameraSelection: selection,
      placeableId: "exports-module",
      presentation: "thumbnail",
      targetModuleId: "camera-module",
    });
    const opened = vi.fn();
    module.addEventListener(RECORDED_MEDIA_OPEN_EVENT, opened);
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelector(".tile")).not.toBeNull(),
    );
    expect(
      module.shadowRoot?.querySelector(".viewport.thumbnail-presentation"),
    ).not.toBeNull();
    expect(module.shadowRoot?.querySelector(".layout-toggle")).toBeNull();
    const actions =
      module.shadowRoot?.querySelector<HTMLElement>(".tile > .actions");
    expect(actions?.querySelectorAll("button")).toHaveLength(4);
    expect(module.shadowRoot?.querySelector("details, summary")).toBeNull();
    expect(opened).not.toHaveBeenCalled();
    actions
      ?.querySelector<HTMLButtonElement>('button[aria-label="Edit title"]')
      ?.click();
    await module.updateComplete;
    expect(module.shadowRoot?.querySelector("dialog input")).not.toBeNull();
    expect(opened).not.toHaveBeenCalled();
    module.shadowRoot
      ?.querySelector<HTMLButtonElement>(".tile-player")
      ?.click();
    expect(opened).toHaveBeenCalledOnce();
    expect((opened.mock.calls[0]![0] as CustomEvent).detail).toMatchObject({
      presentation: "export",
      title: readyExport.name,
    });
  });

  it("keeps case navigation and case actions in thumbnail presentation", async () => {
    const callWS = vi.fn(async (message: { type: string }) =>
      message.type === "camera_optics/cases/list"
        ? { items: [evidenceCase], scopes: [caseScope] }
        : { items: [{ ...readyExport, case_id: evidenceCase.id }] },
    );
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    const selection = new CameraSelectionContext();
    Object.assign(module, {
      api: { callWS, identity: {}, resolveUrl: (path: string) => path },
      cameraSelection: selection,
      placeableId: "exports-module",
      presentation: "thumbnail",
      targetModuleId: "camera-module",
    });
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    await vi.waitFor(() =>
      expect(
        module.shadowRoot?.querySelectorAll('.case-tabs [role="tab"]'),
      ).toHaveLength(2),
    );
    const cases = module.shadowRoot?.querySelectorAll<HTMLButtonElement>(
      '.case-tabs [role="tab"]',
    )[1];
    cases?.click();
    await module.updateComplete;
    const tile = module.shadowRoot?.querySelector(".case-tile");
    expect(tile?.querySelector(".title")?.textContent).toBe(evidenceCase.name);
    expect(tile?.querySelectorAll(".case-item-actions button")).toHaveLength(3);
    expect(tile?.querySelector("details, summary")).toBeNull();
    expect(module.shadowRoot?.querySelector(".case-summary")).toBeNull();
    tile?.querySelector<HTMLButtonElement>(".case-tile-open")?.click();
    await module.updateComplete;
    expect(
      module.shadowRoot?.querySelector(".case-summary")?.textContent,
    ).toContain(evidenceCase.name);
    expect(
      module.shadowRoot?.querySelectorAll(".collection .tile"),
    ).toHaveLength(1);
  });

  it("clears stale Top visibility when the retained module reconnects", async () => {
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    document.body.append(module);
    await module.updateComplete;
    const scroller = module.shadowRoot?.querySelector<HTMLElement>(".scroller");
    if (!scroller) throw new Error("Expected exports scroller.");
    const tile = document.createElement("div");
    tile.className = "tile";
    tile.getBoundingClientRect = () => ({ height: 80 }) as DOMRect;
    scroller.append(tile);
    Object.defineProperties(scroller, {
      clientHeight: { configurable: true, value: 200 },
      scrollHeight: { configurable: true, value: 800 },
      scrollTop: { configurable: true, value: 200, writable: true },
    });
    scroller.dispatchEvent(new Event("scroll"));
    await module.updateComplete;
    expect(
      module.shadowRoot
        ?.querySelector("wzc-scroll-top")
        ?.hasAttribute("hidden"),
    ).toBe(false);

    module.remove();
    scroller.scrollTop = 0;
    document.body.append(module);
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    await module.updateComplete;

    expect(
      module.shadowRoot
        ?.querySelector("wzc-scroll-top")
        ?.hasAttribute("hidden"),
    ).toBe(true);
  });

  it("confirms an edited export name from the primary button", async () => {
    const dialog = document.createElement(
      EXPORT_NAME_DIALOG_TAG,
    ) as ExportNameDialog;
    dialog.variant = "segment";
    document.body.append(dialog);
    await dialog.updateComplete;
    const nativeDialog = dialog.shadowRoot?.querySelector("dialog");
    if (!nativeDialog) throw new Error("Expected export dialog.");
    nativeDialog.showModal = vi.fn(() => {
      nativeDialog.open = true;
    });
    nativeDialog.close = vi.fn(() => {
      nativeDialog.open = false;
    });
    dialog.draft = { name: "Front selected recording" };
    await dialog.updateComplete;
    const input = dialog.shadowRoot?.querySelector<HTMLInputElement>("input");
    if (!input) throw new Error("Expected export title input.");
    input.value = "Front porch visitor";
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    let confirmation: ExportNameConfirmation | undefined;
    dialog.addEventListener(EXPORT_NAME_CONFIRM_EVENT, (event) => {
      confirmation = event.detail;
    });

    dialog.shadowRoot
      ?.querySelector<HTMLButtonElement>("button.primary")
      ?.click();

    expect(confirmation).toEqual({ name: "Front porch visitor" });
  });

  it("shows a mixed-camera library, filters it, and opens ready video", async () => {
    const callWS = vi.fn(async () => ({
      items: [readyExport, processingExport],
    }));
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "UTC" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const exportFilter = new ExportFilterContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.exportFilter = exportFilter;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      {
        items: [
          { entityId: "camera.front", label: "Front Door" },
          { entityId: "camera.driveway", label: "Driveway" },
        ],
      },
      vi.fn(),
    );

    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(2),
    );
    expect(module.shadowRoot?.querySelector("wzc-media-day-header")).toBeNull();
    const layoutToggle =
      module.shadowRoot?.querySelector<HTMLButtonElement>(".layout-toggle");
    const collection = module.shadowRoot?.querySelector("#exports-collection");
    expect(layoutToggle?.title).toBe("Show exports as grid");
    expect(layoutToggle?.getAttribute("aria-pressed")).toBe("false");
    expect(layoutToggle?.querySelector("svg path")?.getAttribute("d")).toBe(
      "M3 3h8v8H3V3m10 0h8v8h-8V3M3 13h8v8H3v-8m10 0h8v8h-8v-8Z",
    );
    expect(collection?.classList.contains("list")).toBe(true);
    layoutToggle?.click();
    await module.updateComplete;
    expect(layoutToggle?.title).toBe("Show exports as list");
    expect(layoutToggle?.getAttribute("aria-pressed")).toBe("true");
    expect(layoutToggle?.querySelector("svg path")?.getAttribute("d")).toBe(
      "M3 5H21V9H3V5M3 10H21V14H3V10M3 15H21V19H3V15Z",
    );
    expect(collection?.classList.contains("grid")).toBe(true);
    layoutToggle?.click();
    await module.updateComplete;
    expect(module.shadowRoot?.textContent).toContain("Front Door");
    const processing = [
      ...(module.shadowRoot?.querySelectorAll<HTMLElement>(".tile") ?? []),
    ].find((tile) => tile.textContent?.includes("Driveway vehicle"));
    expect(processing?.querySelectorAll("button:disabled")).toHaveLength(4);

    exportFilter.setSortDirection("exports-module", "ascending");
    await module.updateComplete;
    expect(
      [
        ...(module.shadowRoot?.querySelectorAll<HTMLElement>(".title") ?? []),
      ].map((title) => title.textContent),
    ).toEqual(["Front visitor", "Driveway vehicle"]);

    exportFilter.setSortDirection("exports-module", "descending");
    await module.updateComplete;
    expect(
      [
        ...(module.shadowRoot?.querySelectorAll<HTMLElement>(".title") ?? []),
      ].map((title) => title.textContent),
    ).toEqual(["Driveway vehicle", "Front visitor"]);

    exportFilter.toggleCamera("exports-module", "camera.front");
    await module.updateComplete;
    expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(1);

    let opened: RecordedMediaRequest | undefined;
    module.addEventListener(RECORDED_MEDIA_OPEN_EVENT, (event) => {
      opened = (event as CustomEvent<RecordedMediaRequest>).detail;
    });
    module.shadowRoot
      ?.querySelector<HTMLButtonElement>(".tile-player")
      ?.click();
    expect(opened).toMatchObject({
      id: "camera.front:front-1",
      presentation: "export",
      title: "Front visitor",
    });
    opened = undefined;
    const listTile = module.shadowRoot?.querySelector<HTMLElement>(".tile");
    listTile?.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        isPrimary: true,
        pointerId: 7,
        pointerType: "touch",
      }),
    );
    listTile?.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        isPrimary: true,
        pointerId: 7,
        pointerType: "touch",
      }),
    );
    listTile?.click();
    expect(opened).toMatchObject({
      id: "camera.front:front-1",
      presentation: "export",
      title: "Front visitor",
    });

    layoutToggle?.click();
    await module.updateComplete;
    opened = undefined;
    module.shadowRoot?.querySelector<HTMLElement>(".tile")?.click();
    expect(opened).toMatchObject({
      id: "camera.front:front-1",
      presentation: "export",
      title: "Front visitor",
    });

    opened = undefined;
    module.shadowRoot
      ?.querySelector<HTMLButtonElement>(".actions .action")
      ?.click();
    expect(opened).toBeUndefined();
    module.remove();
  });

  it("stops the export hover preview before opening the media viewer", async () => {
    const callWS = vi.fn(async (message: { type: string }) =>
      message.type === "camera_optics/exports/list"
        ? { items: [readyExport] }
        : { path: "/signed/front-1.mp4" },
    );
    const api = {
      callWS,
      identity: {},
      resolveUrl: (path: string) => `https://ha.local${path}`,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      { items: [{ entityId: "camera.front", label: "Front" }] },
      vi.fn(),
    );

    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelector(".tile")).not.toBeNull(),
    );
    const tile = module.shadowRoot?.querySelector<HTMLElement>(".tile");
    const thumbnail = tile?.querySelector<HTMLElement>(".thumbnail");
    if (!tile || !thumbnail) throw new Error("Expected export tile.");
    vi.spyOn(thumbnail, "getBoundingClientRect").mockReturnValue({
      bottom: 100,
      height: 100,
      left: 0,
      right: 100,
      top: 0,
      width: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    tile.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        clientX: 20,
        clientY: 20,
        pointerType: "mouse",
      }),
    );
    await vi.waitFor(() =>
      expect(
        module.shadowRoot?.querySelector("video.hover-preview"),
      ).not.toBeNull(),
    );

    module.shadowRoot
      ?.querySelector<HTMLButtonElement>(".tile-player")
      ?.click();
    await module.updateComplete;

    expect(module.shadowRoot?.querySelector("video.hover-preview")).toBeNull();

    const requestsAfterOpen = callWS.mock.calls.length;
    tile.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        clientX: 20,
        clientY: 20,
        pointerType: "mouse",
      }),
    );
    await module.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(requestsAfterOpen);
    expect(module.shadowRoot?.querySelector("video.hover-preview")).toBeNull();

    tile.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        clientX: 21,
        clientY: 20,
        pointerType: "mouse",
      }),
    );
    await vi.waitFor(() =>
      expect(
        module.shadowRoot?.querySelector("video.hover-preview"),
      ).not.toBeNull(),
    );
    module.remove();
  });

  it("hides Add to Case when the export's Frigate instance has no Cases", async () => {
    const api = {
      callWS: vi.fn(async () => ({ items: [readyExport] })),
      identity: {},
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      { items: [{ entityId: "camera.front", label: "Front" }] },
      vi.fn(),
    );

    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(1),
    );
    expect(
      module.shadowRoot?.querySelector<HTMLButtonElement>(
        'button[title="Add to case"]',
      )?.disabled,
    ).toBe(true);
    module.remove();
  });

  it("keeps Frigate 0.17 exports while omitting case controls", async () => {
    const callWS = vi.fn(async (message: { type: string }) =>
      message.type === "camera_optics/cases/list"
        ? { items: [], scopes: [] }
        : { items: [readyExport] },
    );
    const api = {
      callWS,
      identity: {},
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      { items: [{ entityId: "camera.front", label: "Front" }] },
      vi.fn(),
    );

    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(1),
    );
    expect(module.shadowRoot?.querySelector(".case-navigation")).not.toBeNull();
    expect(module.shadowRoot?.querySelector("[role=tablist]")).toBeNull();
    expect(module.shadowRoot?.querySelector('[title="Add Case"]')).toBeNull();
    expect(module.shadowRoot?.querySelector(".layout-toggle")).not.toBeNull();
    module.remove();
  });

  it("offers case creation on Frigate 0.18 before any cases exist", async () => {
    const callWS = vi.fn(async (message: { type: string }) =>
      message.type === "camera_optics/cases/list"
        ? { items: [], scopes: [caseScope] }
        : { items: [readyExport] },
    );
    const api = {
      callWS,
      identity: {},
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      { items: [{ entityId: "camera.front", label: "Front" }] },
      vi.fn(),
    );

    await vi.waitFor(() =>
      expect(
        module.shadowRoot?.querySelector('[title="Add Case"]'),
      ).not.toBeNull(),
    );
    expect(module.shadowRoot?.querySelector("[role=tablist]")).toBeNull();
    expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(1);
    module.remove();
  });

  it("assigns only within the export's Frigate 18 instance", async () => {
    const legacy = {
      ...readyExport,
      case_scope_id: "frigate:legacy",
      entity_id: "camera.legacy",
      id: "legacy-export",
      name: "Legacy export",
      provider_name: "Legacy Frigate",
    };
    const current = {
      ...readyExport,
      entity_id: "camera.front",
      id: "current-export",
      name: "Current export",
      provider_name: "House Frigate",
    };
    const other = {
      ...readyExport,
      case_scope_id: "frigate:entry-2",
      entity_id: "camera.shop",
      id: "other-export",
      name: "Other export",
      provider_name: "Shop Frigate",
    };
    const callWS = vi.fn(async (message: { type: string }) => {
      if (message.type === "camera_optics/cases/list") {
        return {
          scopes: [
            caseScope,
            {
              entity_id: "camera.shop",
              id: "frigate:entry-2",
              name: "Shop Frigate",
            },
          ],
          items: [
            evidenceCase,
            {
              ...evidenceCase,
              entity_id: "camera.shop",
              name: "Shop case",
              scope_id: "frigate:entry-2",
              scope_name: "Shop Frigate",
            },
          ],
        };
      }
      if (message.type === "camera_optics/exports/list") {
        return { items: [legacy, current, other] };
      }
      if (message.type === "camera_optics/cases/create") {
        return {
          item: {
            ...evidenceCase,
            id: "case-new",
            name: "New shop case",
            entity_id: "camera.shop",
            scope_id: "frigate:entry-2",
            scope_name: "Shop Frigate",
          },
        };
      }
      return { success: true };
    });
    const api = {
      callWS,
      identity: {},
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      {
        items: [
          { entityId: "camera.legacy", label: "Legacy" },
          { entityId: "camera.front", label: "Front" },
          { entityId: "camera.shop", label: "Shop" },
        ],
      },
      vi.fn(),
    );

    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(3),
    );
    const tiles = [...(module.shadowRoot?.querySelectorAll(".tile") ?? [])];
    const legacyTile = tiles.find((tile) =>
      tile.textContent?.includes("Legacy export"),
    );
    const currentTile = tiles.find((tile) =>
      tile.textContent?.includes("Current export"),
    );
    expect(
      legacyTile?.querySelector<HTMLButtonElement>('[title="Add to case"]')
        ?.disabled,
    ).toBe(true);
    currentTile
      ?.querySelector<HTMLButtonElement>('[title="Add to case"]')
      ?.click();
    await module.updateComplete;
    const caseSelect = module.shadowRoot?.querySelector<HTMLSelectElement>(
      'select[name="case"]',
    );
    expect(
      [...caseSelect!.options].map((option) => option.textContent?.trim()),
    ).toEqual(["Front entrance", "Create new case"]);
    module.shadowRoot
      ?.querySelector<HTMLFormElement>("dialog form")
      ?.dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/exports/assign_case",
        entity_id: "camera.front",
        export_id: "current-export",
        case_id: "case-1",
      }),
    );

    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelector("dialog")).toBeNull(),
    );
    const otherTile = [
      ...(module.shadowRoot?.querySelectorAll(".tile") ?? []),
    ].find((tile) => tile.textContent?.includes("Other export"));
    otherTile
      ?.querySelector<HTMLButtonElement>('[title="Add to case"]')
      ?.click();
    await module.updateComplete;
    const caseSelection = module.shadowRoot?.querySelector<HTMLSelectElement>(
      'select[name="case"]',
    );
    if (!caseSelection) throw new Error("Expected case selector.");
    caseSelection.value = "__new__";
    caseSelection.dispatchEvent(new Event("change", { bubbles: true }));
    await module.updateComplete;
    const name = module.shadowRoot?.querySelector<HTMLInputElement>(
      'dialog input[name="name"]',
    );
    if (!name) throw new Error("Expected new case name input.");
    name.value = "New shop case";
    name.dispatchEvent(new InputEvent("input", { bubbles: true }));
    module.shadowRoot
      ?.querySelector<HTMLFormElement>("dialog form")
      ?.dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/cases/create",
        entity_id: "camera.shop",
        name: "New shop case",
        description: null,
      }),
    );
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/exports/assign_case",
        entity_id: "camera.shop",
        export_id: "other-export",
        case_id: "case-new",
      }),
    );
    module.remove();
  });

  it("shows Frigate 0.18 cases and creates a new provider-owned case", async () => {
    const createdCase = {
      ...evidenceCase,
      id: "case-2",
      name: "Driveway incident",
    };
    const assignedExport = {
      ...readyExport,
      case_id: evidenceCase.id,
      case_scope_id: evidenceCase.scope_id,
    };
    const callWS = vi.fn(async (message: { type: string }) => {
      if (message.type === "camera_optics/cases/list") {
        return { items: [evidenceCase], scopes: [caseScope] };
      }
      if (message.type === "camera_optics/cases/create") {
        return { item: createdCase };
      }
      if (message.type === "auth/sign_path") {
        return { path: "/signed-case-video.mp4" };
      }
      return { items: [assignedExport] };
    });
    const api = {
      callWS,
      identity: {},
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      { items: [{ entityId: "camera.front", label: "Front" }] },
      vi.fn(),
    );

    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelectorAll("[role=tab]")).toHaveLength(2),
    );
    expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(0);

    module.shadowRoot
      ?.querySelectorAll<HTMLButtonElement>("[role=tab]")[1]
      ?.click();
    await module.updateComplete;
    expect(
      module.shadowRoot?.querySelector(".case-tile")?.textContent,
    ).toContain("Front entrance");
    expect(
      module.shadowRoot?.querySelector(".case-tile")?.textContent,
    ).toContain("1 export");
    expect(
      module.shadowRoot?.querySelector(".case-tile")?.textContent,
    ).toContain("1 camera");
    const thumbnail = module.shadowRoot?.querySelector<HTMLImageElement>(
      ".case-thumbnail img",
    );
    expect(thumbnail).not.toBeNull();
    expect(
      callWS.mock.calls.some(([message]) => message.type === "auth/sign_path"),
    ).toBe(false);
    thumbnail?.dispatchEvent(new Event("error"));
    await vi.waitFor(() =>
      expect(
        module.shadowRoot?.querySelector(".case-thumbnail video"),
      ).not.toBeNull(),
    );
    expect(module.shadowRoot?.querySelector(".case-thumbnail img")).toBeNull();
    const fallback = module.shadowRoot?.querySelector<HTMLVideoElement>(
      ".case-thumbnail video",
    );
    expect(fallback?.getAttribute("src")).toBe("/signed-case-video.mp4");
    expect(fallback?.muted).toBe(true);
    expect(fallback?.autoplay).toBe(false);
    if (fallback) {
      Object.defineProperty(fallback, "duration", {
        configurable: true,
        value: 60,
      });
      fallback.dispatchEvent(new Event("loadedmetadata"));
      expect(fallback.currentTime).toBe(0.001);
    }
    fallback?.dispatchEvent(new Event("error"));
    await module.updateComplete;
    expect(
      module.shadowRoot?.querySelector(".case-thumbnail video"),
    ).toBeNull();
    expect(
      module.shadowRoot?.querySelector(".case-thumbnail svg"),
    ).not.toBeNull();

    module.shadowRoot
      ?.querySelector<HTMLButtonElement>(".case-tile-open")
      ?.click();
    await module.updateComplete;
    expect(module.shadowRoot?.querySelector(".case-back")).not.toBeNull();
    expect(
      module.shadowRoot?.querySelector(".case-detail .tile")?.textContent,
    ).toContain("Front visitor");
    module.shadowRoot?.querySelector<HTMLButtonElement>(".case-back")?.click();
    await module.updateComplete;

    module.shadowRoot
      ?.querySelector<HTMLButtonElement>('[title="Add Case"]')
      ?.click();
    await module.updateComplete;
    const name =
      module.shadowRoot?.querySelector<HTMLInputElement>('input[name="name"]');
    if (!name) throw new Error("Expected case name input.");
    name.value = "  Driveway\u0000\n incident  ";
    name.dispatchEvent(new InputEvent("input", { bubbles: true }));
    module.shadowRoot
      ?.querySelector<HTMLFormElement>("form")
      ?.dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );

    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/cases/create",
        entity_id: "camera.front",
        name: "Driveway incident",
        description: null,
      }),
    );
    await vi.waitFor(() =>
      expect(module.shadowRoot?.textContent).toContain("Driveway incident"),
    );
    module.remove();
  });

  async function mountCaseLibrary(
    callWS: (message: Record<string, unknown>) => Promise<unknown>,
  ): Promise<ExportsModule> {
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = {
      callWS,
      identity: {},
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      {
        items: [
          { entityId: "camera.front", label: "Front" },
          { entityId: "camera.shop", label: "Shop" },
        ],
      },
      vi.fn(),
    );
    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelectorAll("[role=tab]")).toHaveLength(2),
    );
    module.shadowRoot
      ?.querySelectorAll<HTMLButtonElement>("[role=tab]")[1]
      ?.click();
    await module.updateComplete;
    return module;
  }

  it("edits a case in its own scope and refreshes an open detail title", async () => {
    const callWS = vi.fn(async (message: Record<string, unknown>) => {
      if (message.type === "camera_optics/cases/list")
        return { items: [evidenceCase], scopes: [caseScope] };
      if (message.type === "camera_optics/exports/list")
        return { items: [{ ...readyExport, case_id: evidenceCase.id }] };
      if (message.type === "camera_optics/cases/update")
        return {
          item: { ...evidenceCase, name: "Updated case", description: null },
        };
      return { success: true };
    });
    const module = await mountCaseLibrary(callWS);
    expect(module.shadowRoot?.querySelector("wzc-media-day-header")).toBeNull();
    module.shadowRoot
      ?.querySelector<HTMLButtonElement>(".case-tile-open")
      ?.click();
    await module.updateComplete;
    expect(module.shadowRoot?.querySelector(".case-title")?.textContent).toBe(
      evidenceCase.name,
    );
    module.shadowRoot?.querySelector<HTMLButtonElement>(".case-edit")?.click();
    await module.updateComplete;
    const name =
      module.shadowRoot?.querySelector<HTMLInputElement>('input[name="name"]');
    const description = module.shadowRoot?.querySelector<HTMLTextAreaElement>(
      'textarea[name="description"]',
    );
    expect(name?.value).toBe(evidenceCase.name);
    expect(description?.value).toBe(evidenceCase.description);
    if (!name || !description) throw new Error("Expected edit form");
    name.value = " Updated case ";
    name.dispatchEvent(new InputEvent("input", { bubbles: true }));
    description.value = "";
    description.dispatchEvent(new InputEvent("input", { bubbles: true }));
    module.shadowRoot
      ?.querySelector("form")
      ?.dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );
    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelector("dialog")).toBeNull(),
    );
    expect(callWS).toHaveBeenCalledWith({
      type: "camera_optics/cases/update",
      entity_id: "camera.front",
      case_id: evidenceCase.id,
      name: "Updated case",
      description: null,
    });
    expect(module.shadowRoot?.querySelector(".case-title")?.textContent).toBe(
      "Updated case",
    );
    expect(module.shadowRoot?.querySelector(".case-description")).toBeNull();
    module.remove();
  });

  it("removes only the selected instance's case and restores its exports without deleting media", async () => {
    const otherCase = {
      ...evidenceCase,
      scope_id: "frigate:shop",
      scope_name: "Shop Frigate",
      entity_id: "camera.shop",
      name: "Shop case",
    };
    let resolveDelete: (() => void) | undefined;
    const deleting = new Promise<void>((resolve) => {
      resolveDelete = resolve;
    });
    const callWS = vi.fn(async (message: Record<string, unknown>) => {
      if (message.type === "camera_optics/cases/list")
        return {
          items: [evidenceCase, otherCase],
          scopes: [
            caseScope,
            {
              id: otherCase.scope_id,
              name: otherCase.scope_name,
              entity_id: otherCase.entity_id,
            },
          ],
        };
      if (message.type === "camera_optics/exports/list")
        return {
          items: [
            { ...readyExport, case_id: evidenceCase.id },
            {
              ...readyExport,
              id: "shop-export",
              name: "Shop evidence",
              entity_id: "camera.shop",
              case_id: otherCase.id,
              case_scope_id: otherCase.scope_id,
            },
          ],
        };
      if (message.type === "camera_optics/cases/delete") {
        await deleting;
        return { success: true };
      }
      return {};
    });
    const module = await mountCaseLibrary(callWS);
    module.shadowRoot
      ?.querySelector<HTMLButtonElement>(".case-remove")
      ?.click();
    await module.updateComplete;
    expect(module.shadowRoot?.querySelector(".case-detail")).toBeNull();
    expect(module.shadowRoot?.querySelector("dialog")?.textContent).toContain(
      "No exports or videos will be deleted",
    );
    const confirm =
      module.shadowRoot?.querySelector<HTMLButtonElement>("button.danger");
    confirm?.click();
    await module.updateComplete;
    expect(confirm?.disabled).toBe(true);
    expect(module.shadowRoot?.querySelectorAll(".case-tile")).toHaveLength(2);
    resolveDelete?.();
    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelector("dialog")).toBeNull(),
    );
    expect(callWS).toHaveBeenCalledWith({
      type: "camera_optics/cases/delete",
      entity_id: "camera.front",
      case_id: evidenceCase.id,
    });
    expect(
      callWS.mock.calls.some(
        ([message]) => message.type === "camera_optics/exports/delete",
      ),
    ).toBe(false);
    expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(1);
    expect(module.shadowRoot?.querySelector(".tile")?.textContent).toContain(
      "Front visitor",
    );
    module.shadowRoot
      ?.querySelectorAll<HTMLButtonElement>("[role=tab]")[1]
      ?.click();
    await module.updateComplete;
    expect(module.shadowRoot?.querySelectorAll(".case-tile")).toHaveLength(1);
    expect(
      module.shadowRoot?.querySelector(".case-tile")?.textContent,
    ).toContain("Shop case");
    module.shadowRoot
      ?.querySelector<HTMLButtonElement>(".case-tile-open")
      ?.click();
    await module.updateComplete;
    expect(module.shadowRoot?.querySelector(".tile")?.textContent).toContain(
      "Shop evidence",
    );
    module.remove();
  });

  it.each(["update", "delete"])(
    "keeps the case and its exports after a failed %s",
    async (operation) => {
      const callWS = vi.fn(async (message: Record<string, unknown>) => {
        if (message.type === "camera_optics/cases/list")
          return { items: [evidenceCase], scopes: [caseScope] };
        if (message.type === "camera_optics/exports/list")
          return { items: [{ ...readyExport, case_id: evidenceCase.id }] };
        if (message.type === `camera_optics/cases/${operation}`)
          throw new Error("Provider unavailable");
        return {};
      });
      const module = await mountCaseLibrary(callWS);
      module.shadowRoot
        ?.querySelector<HTMLButtonElement>(
          operation === "update" ? ".case-edit" : ".case-remove",
        )
        ?.click();
      await module.updateComplete;
      if (operation === "update")
        module.shadowRoot
          ?.querySelector("form")
          ?.dispatchEvent(
            new SubmitEvent("submit", { bubbles: true, cancelable: true }),
          );
      else
        module.shadowRoot
          ?.querySelector<HTMLButtonElement>("button.danger")
          ?.click();
      await vi.waitFor(() =>
        expect(callWS).toHaveBeenCalledWith(
          expect.objectContaining({ type: `camera_optics/cases/${operation}` }),
        ),
      );
      await vi.waitFor(() =>
        expect(
          module.shadowRoot?.querySelector<HTMLButtonElement>(
            "dialog button[type=submit], dialog button.danger",
          )?.disabled,
        ).toBe(false),
      );
      expect(module.shadowRoot?.querySelector("dialog")).not.toBeNull();
      expect(
        module.shadowRoot?.querySelector(".case-tile")?.textContent,
      ).toContain(evidenceCase.name);
      expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(0);
      module.remove();
    },
  );

  it.each(["update", "delete"])(
    "does not let an older library load overwrite a successful case %s",
    async (operation) => {
      let pending = false;
      let resolveLoad: ((value: { items: ExportItem[] }) => void) | undefined;
      const delayed = new Promise<{ items: ExportItem[] }>((resolve) => {
        resolveLoad = resolve;
      });
      const callWS = vi.fn(async (message: Record<string, unknown>) => {
        if (message.type === "camera_optics/cases/list")
          return { items: [evidenceCase], scopes: [caseScope] };
        return pending
          ? delayed
          : { items: [{ ...readyExport, case_id: evidenceCase.id }] };
      });
      const cameraSelection = new CameraSelectionContext();
      // Keep one stable API identity across reactive updates.
      const api = { callWS, identity: {} } as unknown as HomeAssistantApi;
      const owned = new ExportsController(
        { addController: vi.fn(), requestUpdate: vi.fn() } as never,
        () => ({
          api,
          cameraSelection,
          placeableId: "exports",
          targetModuleId: "camera",
        }),
        vi.fn(),
      );
      cameraSelection.publish(
        "camera",
        {},
        { items: [{ entityId: "camera.front", label: "Front" }] },
        vi.fn(),
      );
      owned.hostConnected();
      await vi.waitFor(() => expect(owned.items).toHaveLength(1));
      pending = true;
      owned.refresh();
      if (operation === "update")
        owned.addCase({ ...evidenceCase, name: "New case name" });
      else owned.removeCase(evidenceCase);
      resolveLoad?.({
        items: [{ ...readyExport, case_id: evidenceCase.id }],
      });
      await Promise.resolve();
      await Promise.resolve();
      expect(owned.loading).toBe(false);
      if (operation === "update")
        expect(owned.cases[0]?.name).toBe("New case name");
      else {
        expect(owned.cases).toHaveLength(0);
        expect(owned.items[0]?.case_id).toBeNull();
      }
      owned.hostDisconnected();
    },
  );

  it("marks stale Frigate jobs as stalled and allows removal", async () => {
    const api = {
      callWS: vi.fn(async () => ({ items: [stalledExport] })),
      identity: {},
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      { items: [{ entityId: "camera.driveway", label: "Driveway" }] },
      vi.fn(),
    );

    await vi.waitFor(() =>
      expect(module.shadowRoot?.textContent).toContain(
        "Export stalled in Frigate",
      ),
    );
    expect(
      module.shadowRoot?.querySelector<HTMLButtonElement>(
        'button[title="Remove export"]',
      )?.disabled,
    ).toBe(false);
    module.remove();
  });

  it("reloads the library when another workflow creates an export", async () => {
    const callWS = vi.fn(async () => ({ items: [readyExport] }));
    const api = {
      callWS,
      identity: {},
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      { items: [{ entityId: "camera.front", label: "Front" }] },
      vi.fn(),
    );
    await vi.waitFor(() => expect(callWS).toHaveBeenCalled());
    const initialCalls = callWS.mock.calls.length;

    window.dispatchEvent(new CustomEvent(EXPORTS_CHANGED_EVENT));

    await vi.waitFor(() =>
      expect(callWS.mock.calls.length).toBeGreaterThan(initialCalls),
    );
    module.remove();
  });

  it("replaces a review export draft with the completed provider item", async () => {
    let resolveCreate: ((value: { export_id: string }) => void) | undefined;
    const create = new Promise<{ export_id: string }>((resolve) => {
      resolveCreate = resolve;
    });
    let created = false;
    const callWS = vi.fn(async (message: { type: string }) => {
      if (message.type === "camera_optics/exports/create") return create;
      if (message.type === "camera_optics/exports/list") {
        return { items: created ? [readyExport] : [] };
      }
      return {};
    });
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "UTC" },
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      { items: [{ entityId: "camera.front", label: "Front Door" }] },
      vi.fn(),
    );
    await vi.waitFor(() => expect(callWS).toHaveBeenCalled());

    startExportJob(api, {
      camera: "front",
      name: "  Front\u0000\n visitor  ",
      range: { entity_id: "camera.front", start_time: 100, end_time: 120 },
      sourceId: "review-1",
    });
    await vi.waitFor(() => {
      expect(module.shadowRoot?.querySelector(".tile.draft")).not.toBeNull();
      expect(module.shadowRoot?.querySelector("ha-spinner")).not.toBeNull();
      expect(callWS).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Front visitor",
          type: "camera_optics/exports/create",
        }),
      );
    });

    created = true;
    resolveCreate?.({ export_id: readyExport.id });
    await vi.waitFor(() => {
      expect(module.shadowRoot?.querySelector(".tile.draft")).toBeNull();
      expect(module.shadowRoot?.querySelector(".title")?.textContent).toBe(
        "Front visitor",
      );
    });
    module.shadowRoot
      ?.querySelector<HTMLButtonElement>('[title="Edit title"]')
      ?.click();
    await module.updateComplete;
    const titleInput = module.shadowRoot?.querySelector<HTMLInputElement>(
      'input[name="title"]',
    );
    if (!titleInput) throw new Error("Expected completed export edit form");
    titleInput.value = "Authoritative updated title";
    titleInput.dispatchEvent(new InputEvent("input", { bubbles: true }));
    module.shadowRoot
      ?.querySelector("form")
      ?.dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );
    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelector("dialog")).toBeNull(),
    );
    expect(module.shadowRoot?.querySelector(".title")?.textContent).toBe(
      "Authoritative updated title",
    );
    module.remove();
  });

  it("renames and confirms removal through separate mutations", async () => {
    const callWS = vi.fn(async (message: { type: string }) =>
      message.type === "camera_optics/exports/list"
        ? { items: [readyExport] }
        : { success: true },
    );
    const api = {
      callWS,
      identity: {},
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const cameraSelection = new CameraSelectionContext();
    const module = document.createElement(EXPORTS_TAG) as ExportsModule;
    module.api = api;
    module.cameraSelection = cameraSelection;
    module.placeableId = "exports-module";
    module.targetModuleId = "camera-module";
    document.body.append(module);
    cameraSelection.publish(
      "camera-module",
      {},
      { items: [{ entityId: "camera.front", label: "Front" }] },
      vi.fn(),
    );
    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(1),
    );

    module.shadowRoot
      ?.querySelector<HTMLButtonElement>('button[title="Edit title"]')
      ?.click();
    await module.updateComplete;
    const input = module.shadowRoot?.querySelector<HTMLInputElement>("input");
    if (!input) throw new Error("Expected the export title input.");
    input.value = "  Renamed\u0000\n visitor  ";
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    module.shadowRoot
      ?.querySelector<HTMLFormElement>("form")
      ?.dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/exports/rename",
        entity_id: "camera.front",
        export_id: "front-1",
        name: "Renamed visitor",
      }),
    );
    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelector("dialog")).toBeNull(),
    );
    expect(module.shadowRoot?.querySelector(".title")?.textContent).toBe(
      "Renamed visitor",
    );
    expect(
      module.shadowRoot
        ?.querySelector<HTMLButtonElement>(".tile-player")
        ?.getAttribute("aria-label"),
    ).toBe("Play Renamed visitor");

    module.shadowRoot
      ?.querySelector<HTMLButtonElement>('button[title="Remove export"]')
      ?.click();
    await module.updateComplete;
    expect(module.shadowRoot?.querySelector("dialog")?.textContent).toContain(
      "Are you sure",
    );
    module.shadowRoot
      ?.querySelector<HTMLButtonElement>("button.danger")
      ?.click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/exports/delete",
        entity_id: "camera.front",
        export_id: "front-1",
      }),
    );
    await vi.waitFor(() =>
      expect(module.shadowRoot?.querySelectorAll(".tile")).toHaveLength(0),
    );
    module.remove();
  });
});
