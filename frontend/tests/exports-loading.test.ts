import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactiveControllerHost } from "lit";

import type { CasesWindow, ExportCase } from "../src/api/cases";
import type { ExportItem } from "../src/api/exports";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import {
  CameraSelectionContext,
  type CameraSelectionState,
} from "../src/stage/camera-selection-context";
import { ExportFilterContext } from "../src/stage/export-filter-context";
import { ExportsController } from "../src/stage/modules/exports/exports.controller";
import { EXPORTS_TAG } from "../src/core/constants";
import type { ExportsModule } from "../src/stage/modules/exports/exports";

const ready: ExportItem = {
  camera: "front",
  case_id: null,
  case_scope_id: null,
  created_time: 1_794_352_800,
  download_path: "/export.mp4?download=true",
  entity_id: "camera.front",
  id: "front-1",
  in_progress: false,
  name: "Front visitor",
  provider_name: "Frigate",
  revision: "one",
  thumbnail_path: null,
  video_path: "/export.mp4",
};
const cameras = [
  { entityId: "camera.front", label: "Front" },
  { entityId: "camera.back", label: "Back" },
];
const noCases: CasesWindow = { items: [], scopes: [] };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function flush(): Promise<void> {
  for (let index = 0; index < 12; index++) await Promise.resolve();
}
const owned: ExportsController[] = [];
function setup(callWS: HomeAssistantApi["callWS"]) {
  const cameraSelection = new CameraSelectionContext();
  const exportFilter = new ExportFilterContext();
  const config: {
    api?: HomeAssistantApi;
    cameraSelection: CameraSelectionContext;
    exportFilter: ExportFilterContext;
    placeableId: string;
    targetModuleId: string;
  } = {
    api: {
      identity: {},
      callWS,
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi,
    cameraSelection,
    exportFilter,
    placeableId: "exports",
    targetModuleId: "cameras",
  };
  const host = {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  } satisfies ReactiveControllerHost;
  const onError = vi.fn();
  const controller = new ExportsController(host, () => config, onError);
  owned.push(controller);
  controller.hostConnected();
  const owner = {};
  const publish = (state: CameraSelectionState) =>
    cameraSelection.publish("cameras", owner, state, () => undefined);
  return { controller, config, publish, onError, exportFilter };
}
afterEach(() => {
  for (const controller of owned.splice(0)) controller.hostDisconnected();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("export library asynchronous loading", () => {
  it("keeps its own toolbar and a loading message visible while cases are pending", async () => {
    await import("../src/stage/modules/exports/exports");
    const cases = deferred<CasesWindow>();
    const test = setup(
      vi.fn((message: { type: string }) =>
        message.type === "camera_optics/cases/list"
          ? cases.promise
          : Promise.resolve({ items: [ready] }),
      ) as HomeAssistantApi["callWS"],
    );
    const element = document.createElement(EXPORTS_TAG) as ExportsModule;
    Object.assign(element, test.config);
    document.body.append(element);
    test.publish({ items: cameras });
    await flush();
    await element.updateComplete;
    expect(element.shadowRoot?.querySelector(".layout-toggle")).not.toBeNull();
    expect(element.shadowRoot?.textContent).toMatch(
      /Loading exports|Front visitor/,
    );
    cases.resolve(noCases);
  });
  it("publishes ready exports while optional case discovery is still pending", async () => {
    const cases = deferred<CasesWindow>();
    const test = setup(
      vi.fn((message: { type: string }) =>
        message.type === "camera_optics/cases/list"
          ? cases.promise
          : Promise.resolve({ items: [ready] }),
      ) as HomeAssistantApi["callWS"],
    );
    test.publish({ items: cameras });
    await flush();
    expect({
      items: test.controller.items,
      loading: test.controller.loading,
    }).toEqual({ items: [ready], loading: false });
    cases.resolve(noCases);
    await flush();
    expect(test.onError).not.toHaveBeenCalled();
  });

  it("does not starve initial export loading when countdown and active camera change", async () => {
    const requests: ReturnType<
      typeof deferred<{ items: readonly ExportItem[] }>
    >[] = [];
    const test = setup(
      vi.fn((message: { type: string }) => {
        if (message.type === "camera_optics/cases/list")
          return Promise.resolve(noCases);
        const request = deferred<{ items: readonly ExportItem[] }>();
        requests.push(request);
        return request.promise;
      }) as HomeAssistantApi["callWS"],
    );
    test.publish({
      items: cameras,
      activeEntityId: "camera.front",
      slideshowRemainingSeconds: 60,
    });
    test.publish({
      items: cameras,
      activeEntityId: "camera.front",
      slideshowRemainingSeconds: 59,
    });
    test.publish({
      items: cameras,
      activeEntityId: "camera.back",
      slideshowRemainingSeconds: 58,
    });
    requests[0]!.resolve({ items: [ready] });
    await flush();
    expect({ requests: requests.length, items: test.controller.items }).toEqual(
      { requests: 1, items: [ready] },
    );
  });

  it.each(["cameras", "api"] as const)(
    "rejects old in-flight data after the %s scope disappears",
    async (scope) => {
      const response = deferred<{ items: readonly ExportItem[] }>();
      const test = setup(
        vi.fn((message: { type: string }) =>
          message.type === "camera_optics/cases/list"
            ? Promise.resolve(noCases)
            : response.promise,
        ) as HomeAssistantApi["callWS"],
      );
      test.publish({ items: cameras });
      if (scope === "cameras") test.publish({ items: [] });
      else {
        test.config.api = undefined;
        test.controller.hostUpdate();
      }
      response.resolve({ items: [ready] });
      await flush();
      expect(test.controller.items).toEqual([]);
      expect(test.controller.loading).toBe(false);
    },
  );

  it("waits for initial cameras and loads once they arrive", async () => {
    const calls = vi.fn((message: { type: string }) =>
      Promise.resolve(
        message.type === "camera_optics/cases/list"
          ? noCases
          : { items: [ready] },
      ),
    );
    const test = setup(calls as HomeAssistantApi["callWS"]);
    await flush();
    expect(calls).not.toHaveBeenCalled();
    test.publish({ items: cameras });
    await flush();
    expect(test.controller.items).toEqual([ready]);
    expect(test.onError).not.toHaveBeenCalled();
  });

  it("rejects the pre-disconnect response after reconnecting", async () => {
    const requests: ReturnType<
      typeof deferred<{ items: readonly ExportItem[] }>
    >[] = [];
    const test = setup(
      vi.fn((message: { type: string }) => {
        if (message.type === "camera_optics/cases/list")
          return Promise.resolve(noCases);
        const request = deferred<{ items: readonly ExportItem[] }>();
        requests.push(request);
        return request.promise;
      }) as HomeAssistantApi["callWS"],
    );
    test.publish({ items: cameras });
    test.controller.hostDisconnected();
    test.controller.hostConnected();
    requests[0]!.resolve({ items: [{ ...ready, name: "Old response" }] });
    await flush();
    expect(test.controller.items).toEqual([]);
    requests[1]!.resolve({ items: [ready] });
    await flush();
    expect(test.controller.items).toEqual([ready]);
  });

  it("keeps loaded data when a camera filter has no uncategorized exports", async () => {
    const assigned = {
      ...ready,
      case_id: "case-1",
      case_scope_id: "frigate:house",
    };
    const free = {
      ...ready,
      id: "back-1",
      entity_id: "camera.back",
      camera: "back",
    };
    const test = setup(
      vi.fn((message: { type: string }) =>
        Promise.resolve(
          message.type === "camera_optics/cases/list"
            ? noCases
            : { items: [assigned, free] },
        ),
      ) as HomeAssistantApi["callWS"],
    );
    test.publish({ items: cameras });
    await flush();
    test.exportFilter.toggleCamera("exports", "camera.front");
    expect(test.controller.items).toEqual([assigned, free]);
    expect(
      test.controller
        .filteredItems()
        .filter((item) => "case_id" in item && item.case_id == null),
    ).toEqual([]);
    expect(test.onError).not.toHaveBeenCalled();
  });

  it("coalesces optional case discovery while export refreshes continue", async () => {
    const cases = deferred<CasesWindow>();
    const calls = vi.fn((message: { type: string }) =>
      message.type === "camera_optics/cases/list"
        ? cases.promise
        : Promise.resolve({ items: [ready] }),
    );
    const test = setup(calls as HomeAssistantApi["callWS"]);
    test.publish({ items: cameras });
    await flush();
    test.controller.refresh();
    await flush();
    test.controller.refresh();
    await flush();
    expect(
      calls.mock.calls.filter(
        ([message]) => message.type === "camera_optics/cases/list",
      ),
    ).toHaveLength(1);
    expect(
      calls.mock.calls.filter(
        ([message]) => message.type === "camera_optics/exports/list",
      ),
    ).toHaveLength(3);
    expect(test.controller.items).toEqual([ready]);
    cases.resolve({
      items: [],
      scopes: [{ id: "house", name: "House", entity_id: "camera.front" }],
    });
    await flush();
    expect(test.controller.caseScopes).toHaveLength(1);
  });

  it.each(["update", "remove"] as const)(
    "does not let pending optional discovery undo a case %s",
    async (operation) => {
      const previous: ExportCase = {
        id: "case-1",
        name: "Old title",
        description: null,
        created_time: 100,
        updated_time: 100,
        download_path: "/case.zip",
        entity_id: "camera.front",
        scope_id: "house",
        scope_name: "House",
      };
      const staleWindow: CasesWindow = {
        items: [previous],
        scopes: [{ id: "house", name: "House", entity_id: "camera.front" }],
      };
      const cases = deferred<CasesWindow>();
      let caseCalls = 0;
      const test = setup(
        vi.fn((message: { type: string }) => {
          if (message.type === "camera_optics/cases/list")
            return caseCalls++ === 0
              ? Promise.resolve(staleWindow)
              : cases.promise;
          return Promise.resolve({
            items: [
              {
                ...ready,
                case_id: previous.id,
                case_scope_id: previous.scope_id,
              },
            ],
          });
        }) as HomeAssistantApi["callWS"],
      );
      test.publish({ items: cameras });
      await flush();
      test.controller.refresh();
      if (operation === "update")
        test.controller.addCase({ ...previous, name: "New title" });
      else test.controller.removeCase(previous);
      cases.resolve(staleWindow);
      await flush();
      expect(test.controller.cases).toEqual(
        operation === "update" ? [{ ...previous, name: "New title" }] : [],
      );
      if (operation === "remove")
        expect(test.controller.items[0]?.case_id).toBeNull();
    },
  );

  it("updates camera labels and facets locally without reloading reordered membership", async () => {
    const calls = vi.fn((message: { type: string }) =>
      Promise.resolve(
        message.type === "camera_optics/cases/list"
          ? noCases
          : { items: [ready] },
      ),
    );
    const test = setup(calls as HomeAssistantApi["callWS"]);
    test.publish({ items: cameras });
    await flush();
    const initialCalls = calls.mock.calls.length;
    let labels: readonly string[] = [];
    const unsubscribe = test.exportFilter.subscribe("exports", (state) => {
      labels = state.cameras.map((item) => item.label);
    });
    test.publish({
      items: [{ ...cameras[1]! }, { ...cameras[0]!, label: "New front label" }],
    });
    await flush();
    expect(calls).toHaveBeenCalledTimes(initialCalls);
    expect(test.controller.cameraLabel("camera.front", "front")).toBe(
      "New front label",
    );
    expect(labels).toEqual(["New front label"]);
    unsubscribe();
  });

  it("cancels the old polling deadline when an explicit refresh is in flight", async () => {
    vi.useFakeTimers();
    const response = deferred<{ items: readonly ExportItem[] }>();
    let exportCalls = 0;
    const test = setup(
      vi.fn((message: { type: string }) => {
        if (message.type === "camera_optics/cases/list")
          return Promise.resolve(noCases);
        return exportCalls++ === 0
          ? Promise.resolve({ items: [ready] })
          : response.promise;
      }) as HomeAssistantApi["callWS"],
    );
    test.publish({ items: cameras });
    await flush();
    test.controller.refresh();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(exportCalls).toBe(2);
    response.resolve({ items: [ready] });
    await flush();
    expect(test.controller.items).toEqual([ready]);
  });

  it.each(["cameras", "api"] as const)(
    "clears retained rows when reconnecting without its %s scope",
    async (scope) => {
      const calls = vi.fn((message: { type: string }) =>
        Promise.resolve(
          message.type === "camera_optics/cases/list"
            ? noCases
            : { items: [ready] },
        ),
      );
      const test = setup(calls as HomeAssistantApi["callWS"]);
      test.publish({ items: cameras });
      await flush();
      expect(test.controller.items).toHaveLength(1);
      test.controller.hostDisconnected();
      if (scope === "cameras") test.publish({ items: [] });
      else test.config.api = undefined;
      const before = calls.mock.calls.length;
      test.controller.hostConnected();
      await flush();
      expect(test.controller.items).toEqual([]);
      expect(test.controller.cases).toEqual([]);
      expect(test.controller.loading).toBe(false);
      expect(calls).toHaveBeenCalledTimes(before);
    },
  );

  it("allows fresh case discovery after a mutation invalidates a stuck request", async () => {
    const pending: ReturnType<typeof deferred<CasesWindow>>[] = [];
    const test = setup(
      vi.fn((message: { type: string }) => {
        if (message.type !== "camera_optics/cases/list")
          return Promise.resolve({ items: [ready] });
        const request = deferred<CasesWindow>();
        pending.push(request);
        return request.promise;
      }) as HomeAssistantApi["callWS"],
    );
    test.publish({ items: cameras });
    await flush();
    const created: ExportCase = {
      id: "case-new",
      name: "Created case",
      description: null,
      created_time: 100,
      updated_time: 100,
      download_path: "/case.zip",
      entity_id: "camera.front",
      scope_id: "house",
      scope_name: "House",
    };
    test.controller.addCase(created);
    test.controller.refresh();
    expect(pending).toHaveLength(2);
    pending[1]!.resolve({ items: [created], scopes: [] });
    await flush();
    pending[0]!.resolve(noCases);
    await flush();
    expect(test.controller.cases).toEqual([created]);
  });
});
