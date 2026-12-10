import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "lit";
import { describe, expect, it, vi } from "vitest";
import {
  stageNodes,
  stageLayoutProfile,
  validateStageDesign,
  type StageDesignDocument,
} from "../src/stage/layout";
import { LayoutRuntime } from "../src/stage/layout-runtime";
import { PlaceableLoader } from "../src/stage/placeable-loader";
import type {
  ModuleDefinition,
  PlaceableLoaderMap,
  PlaceableRuntimeContext,
} from "../src/stage/placeable";
import type {
  ModuleStackNavigationContext,
  ModuleStackNavigationState,
} from "../src/stage/module-stack-navigation-context";

function nestedDesign(): StageDesignDocument {
  return validateStageDesign(
    JSON.parse(
      readFileSync(
        resolve("../tests/fixtures/stage-design-nested-stacks.json"),
        "utf8",
      ),
    ),
  );
}

function fixture() {
  const design = nestedDesign();
  const nodes = stageNodes(design.variants.default!.root.children);
  const loads = new Map<string, ReturnType<typeof vi.fn>>();
  let navigation: ModuleStackNavigationContext | undefined;
  const contexts = new Map<
    string,
    PlaceableRuntimeContext<"moduleStackNavigation" | "mediaDate">
  >();
  const registrations: Record<string, PlaceableLoaderMap[string]> = {};
  for (const node of nodes) {
    if (node.kind !== "module") continue;
    const type = node.moduleType;
    const load = vi.fn(
      async (): Promise<
        ModuleDefinition<unknown, "moduleStackNavigation" | "mediaDate">
      > => ({
        contextKeys: ["moduleStackNavigation", "mediaDate"],
        type,
        define: async () => undefined,
        createElement: () => {
          const element = document.createElement("article");
          element.dataset.type = type;
          return element;
        },
        getEntityIds: () => [],
        validateConfig: (value) => value,
        updateElement: (_element, _config, context) => {
          navigation = context.moduleStackNavigation;
          contexts.set(type, context);
        },
      }),
    );
    loads.set(type, load);
    registrations[type] = {
      load,
      navigation: {
        icon: "movie",
        labelKey:
          type === "recording-hourly"
            ? "recordings.hourly"
            : type === "recording-timeline"
              ? "recordings.timeline"
              : type === "recording-details"
                ? "recordings.details"
                : "navigation.events",
      },
      stackAccessories: () => ({
        dayNavigation: type.startsWith("recording-"),
        calendar:
          type === "reviews" || type === "recording-events"
            ? "activity"
            : "recordings",
        filter: type === "recording-hourly" ? "none" : "activity",
        targetModuleId: "camera-module",
      }),
    };
  }
  const host = {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  };
  const runtime = new LayoutRuntime(host, new PlaceableLoader(registrations));
  runtime.hostConnected();
  runtime.setLayoutProfile(stageLayoutProfile(1100, 900));
  runtime.setStageSet([design], { default: [design.id], phone: [design.id] });
  const container = document.createElement("div");
  document.body.append(container);
  const draw = () => {
    render(runtime.render(), container);
    runtime.hostUpdated();
  };
  const cleanup = () => {
    runtime.clearStageSet();
    render(runtime.render(), container);
    runtime.hostDisconnected();
    container.remove();
  };
  return {
    container,
    design,
    draw,
    loads,
    contexts,
    runtime,
    navigation: () => navigation!,
    cleanup,
  };
}

describe("nested Stage stacks", () => {
  it("matches the shared Python/TypeScript schema and preserves nested module configuration", () => {
    const value = JSON.parse(
      readFileSync(
        resolve("../tests/fixtures/stage-design-nested-stacks.json"),
        "utf8",
      ),
    );
    expect(validateStageDesign(value)).toEqual(value);
    expect(
      stageNodes(nestedDesign().variants.default!.root.children).filter(
        (node) => node.kind === "module",
      ),
    ).toHaveLength(6);
  });

  it("rejects declared IDs that collide with generated stack navigation", () => {
    const value = JSON.parse(
      readFileSync(
        resolve("../tests/fixtures/stage-design-nested-stacks.json"),
        "utf8",
      ),
    );
    value.variants.default.root.children[1].node.children[1].children[0].id =
      "recordings-stack:navigation";
    expect(() => validateStageDesign(value)).toThrow("node.duplicate");
  });

  it.each([undefined, "minimal_camera", "reviews"])(
    "rejects Timeline without a compatible Camera (%s)",
    (cameraType) => {
      const design = nestedDesign();
      const root = design.variants.default!.root;
      const children = root.children as unknown as Array<{
        node: { moduleType: string };
      }>;
      if (cameraType) children[0]!.node.moduleType = cameraType;
      else children.shift();
      expect(() => validateStageDesign(design)).toThrow("timeline.camera");
    },
  );

  it("loads only active leaves, restores nested selection and publishes the selected descendant's accessories", async () => {
    const f = fixture();
    try {
      await vi.waitFor(() => {
        f.draw();
        expect(f.container.querySelector('[data-type="reviews"]')).toBeTruthy();
      });
      expect(f.loads.get("recording-hourly")).not.toHaveBeenCalled();
      const states: ModuleStackNavigationState[] = [];
      const unsubscribe = f
        .navigation()
        .subscribe("activity-stack", (state) => states.push(state));
      expect(states.at(-1)?.items[1]).toMatchObject({
        id: "recordings-stack",
        icon: "movie",
        labelKey: "navigation.recordings",
        accessories: {
          calendar: "recordings",
          filter: "none",
          dayNavigation: false,
        },
      });
      let inner: ModuleStackNavigationState | undefined;
      const stopInner = f
        .navigation()
        .subscribe("recordings-stack", (state) => {
          inner = state;
        });
      expect(inner?.items[0]?.accessories?.dayNavigation).toBe(true);
      stopInner();
      f.navigation().select("activity-stack", "recordings-stack");
      await vi.waitFor(() => {
        f.draw();
        expect(
          f.container.querySelector('[data-type="recording-hourly"]'),
        ).toBeTruthy();
      });
      const tabs = () =>
        f.container
          .querySelector(".stage-stack-navigation")
          ?.querySelector("wzc-activity-stack-navigation")
          ?.shadowRoot?.querySelectorAll<HTMLButtonElement>(
            ".stage-stack-tabs button",
          ) ?? [];
      await vi.waitFor(
        () => {
          f.draw();
          expect(tabs()).toHaveLength(4);
        },
        { timeout: 5000 },
      );
      expect([...tabs()].map((button) => button.textContent?.trim())).toEqual([
        "Hourly",
        "Timeline",
        "Details",
        "Events",
      ]);
      expect(f.loads.get("recording-timeline")).not.toHaveBeenCalled();
      tabs()[1]!.click();
      await vi.waitFor(() => {
        f.draw();
        expect(
          f.container.querySelector('[data-type="recording-timeline"]'),
        ).toBeTruthy();
      });
      const timeline = f.container.querySelector(
        '[data-type="recording-timeline"]',
      );
      expect(states.at(-1)?.items[1]?.accessories).toMatchObject({
        calendar: "recordings",
        filter: "activity",
      });
      f.navigation().select("activity-stack", "reviews");
      f.draw();
      expect(timeline?.isConnected).toBe(false);
      expect(f.container.querySelector(".stage-stack-tabs")).toBeNull();
      f.navigation().select("activity-stack", "recordings-stack");
      f.draw();
      expect(
        f.container.querySelector('[data-type="recording-timeline"]'),
      ).toBe(timeline);
      expect(tabs()[1]!.getAttribute("aria-selected")).toBe("true");
      expect(f.loads.get("recording-timeline")).toHaveBeenCalledOnce();
      expect(f.loads.get("recording-details")).not.toHaveBeenCalled();
      expect(f.loads.get("recording-events")).not.toHaveBeenCalled();
      unsubscribe();
    } finally {
      f.cleanup();
    }
  });

  it("retains a stack's temporary date during lazy child handoff and releases it on outer navigation", async () => {
    const f = fixture();
    try {
      await vi.waitFor(() => {
        f.draw();
        expect(f.contexts.get("reviews")).toBeTruthy();
      });
      const dates = f.contexts.get("reviews")!.mediaDate;
      dates.select("2026-11-08");
      f.navigation().select("activity-stack", "recordings-stack");
      await vi.waitFor(() => {
        f.draw();
        expect(f.contexts.get("recording-hourly")).toBeTruthy();
      });
      const owner = f.contexts.get("recording-hourly")!.mediaDateOwner!;
      dates.selectTemporary("camera.front", "2026-11-07", owner);
      f.runtime.hostDisconnected();
      f.runtime.hostConnected();
      await Promise.resolve();
      expect(dates.selectedDate("camera.front")).toBe("2026-11-07");
      let finish!: () => void;
      const ready = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const load = f.loads.get("recording-timeline")!;
      const original = load.getMockImplementation()! as () => Promise<
        ModuleDefinition<unknown, "moduleStackNavigation" | "mediaDate">
      >;
      load.mockImplementationOnce(async () => {
        await ready;
        return original();
      });
      f.navigation().select("recordings-stack", "timeline");
      f.draw();
      expect(dates.selectedDate("camera.front")).toBe("2026-11-07");
      finish();
      await vi.waitFor(() => {
        f.draw();
        expect(
          f.container.querySelector('[data-type="recording-timeline"]'),
        ).toBeTruthy();
      });
      expect(f.contexts.get("recording-timeline")!.mediaDateOwner).toBe(owner);
      f.navigation().select("activity-stack", "reviews");
      f.draw();
      expect(dates.selectedDate("camera.front")).toBe("2026-11-08");
      f.navigation().select("activity-stack", "recordings-stack");
      f.draw();
      expect(f.contexts.get("recording-timeline")!.mediaDateOwner).not.toBe(
        owner,
      );
    } finally {
      f.cleanup();
    }
  });

  it.each(["pending", "ready"])(
    "releases %s preparation when a nested child becomes hidden",
    async (state) => {
      const f = fixture();
      let finishPreparation!: () => void;
      let finishDefinition!: () => void;
      const release = vi.fn();
      const prepared = new Promise<{ release: () => void }>((resolve) => {
        finishPreparation = () => resolve({ release });
      });
      const defined = new Promise<void>((resolve) => {
        finishDefinition = resolve;
      });
      const prepare = vi.fn(() => prepared);
      const load = f.loads.get("recording-hourly")!;
      const original = load.getMockImplementation()! as () => Promise<
        ModuleDefinition<unknown, "moduleStackNavigation" | "mediaDate">
      >;
      load.mockImplementationOnce(async () => ({
        ...(await original()),
        prepare,
        define: () => defined,
      }));
      try {
        await vi.waitFor(() => {
          f.draw();
          expect(f.contexts.get("reviews")).toBeTruthy();
        });
        f.navigation().select("activity-stack", "recordings-stack");
        await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
        if (state === "ready") {
          finishPreparation();
          await Promise.resolve();
          await Promise.resolve();
        }
        f.navigation().select("recordings-stack", "timeline");
        if (state === "pending") finishPreparation();
        await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
      } finally {
        finishPreparation();
        finishDefinition();
        f.cleanup();
      }
    },
  );

  it("does not prepare a child whose definition finishes loading after it is hidden", async () => {
    const f = fixture();
    let finish!: () => void;
    const loaded = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const prepare = vi.fn(async () => ({ release: vi.fn() }));
    const load = f.loads.get("recording-hourly")!;
    const original = load.getMockImplementation()! as () => Promise<
      ModuleDefinition<unknown, "moduleStackNavigation" | "mediaDate">
    >;
    load.mockImplementationOnce(async () => {
      await loaded;
      return { ...(await original()), prepare };
    });
    try {
      await vi.waitFor(() => {
        f.draw();
        expect(f.contexts.get("reviews")).toBeTruthy();
      });
      f.navigation().select("activity-stack", "recordings-stack");
      f.navigation().select("recordings-stack", "timeline");
      finish();
      await vi.waitFor(() =>
        expect(f.contexts.get("recording-hourly")).toBeTruthy(),
      );
      expect(prepare).not.toHaveBeenCalled();
    } finally {
      finish();
      f.cleanup();
    }
  });

  it("initializes one shared optional context for concurrent consuming definitions", async () => {
    const source = JSON.parse(
      readFileSync(
        resolve("../tests/fixtures/stage-design-nested-stacks.json"),
        "utf8",
      ),
    );
    source.variants.default.root.children = ["first", "second"].map(
      (id, index) => ({
        grid: { column: 1, columnSpan: 1, row: index + 1, rowSpan: 1 },
        node: {
          id,
          kind: "module",
          moduleType: "context-consumer",
          config: { id },
        },
      }),
    );
    const design = validateStageDesign(source);
    const contexts = new Map<
      string,
      PlaceableRuntimeContext<
        "exportFilter" | "auxiliaryPresentation" | "activityFilter"
      >
    >();
    const definition: ModuleDefinition<
      { id: string },
      "exportFilter" | "auxiliaryPresentation" | "activityFilter"
    > = {
      contextKeys: ["exportFilter", "auxiliaryPresentation", "activityFilter"],
      type: "context-consumer",
      define: async () => undefined,
      createElement: () => document.createElement("article"),
      validateConfig: (value) => value as { id: string },
      getEntityIds: () => [],
      updateElement: (_element, config, context) => {
        contexts.set(config.id, context);
      },
    };
    const host = {
      addController: vi.fn(),
      removeController: vi.fn(),
      requestUpdate: vi.fn(),
      updateComplete: Promise.resolve(true),
    };
    const runtime = new LayoutRuntime(
      host,
      new PlaceableLoader({
        "context-consumer": { load: async () => definition },
      }),
    );
    runtime.hostConnected();
    runtime.setLayoutProfile(stageLayoutProfile(1100, 900));
    runtime.setStageSet([design], { default: [design.id], phone: [design.id] });
    try {
      await vi.waitFor(() => expect(contexts.size).toBe(2));
      const first = contexts.get("first")!,
        second = contexts.get("second")!;
      expect(first.exportFilter).toBe(second.exportFilter);
      expect(first.activityFilter).toBe(second.activityFilter);
      expect(first.auxiliaryPresentation).toBe(second.auxiliaryPresentation);
      const owner = {};
      first.auxiliaryPresentation.publish("sheet", owner, true);
      second.auxiliaryPresentation.toggle("sheet");
      expect(first.auxiliaryPresentation.anyOpen).toBe(true);
      first.auxiliaryPresentation.clear("sheet", owner);
      expect(second.auxiliaryPresentation.anyOpen).toBe(false);
      first.exportFilter.publish("exports", owner, [
        { entityId: "camera.front", label: "Front" },
      ]);
      const states: unknown[] = [];
      const unsubscribe = second.exportFilter.subscribe("exports", (state) =>
        states.push(state),
      );
      first.exportFilter.toggleCamera("exports", "camera.front");
      expect(states.at(-1)).toMatchObject({
        selectedEntityIds: ["camera.front"],
      });
      unsubscribe();
      first.exportFilter.clear("exports", owner);
    } finally {
      runtime.clearStageSet();
      runtime.hostDisconnected();
    }
  });

  it("omits internal navigation for a one-child stack", async () => {
    const f = fixture();
    try {
      const stack = stageNodes(f.design.variants.default!.root.children).find(
        (node) => node.kind === "stack" && node.id === "recordings-stack",
      )!;
      if (stack.kind !== "stack") throw new Error("Missing stack");
      (stack.children as unknown[]).splice(1);
      f.runtime.setStageSet([f.design], {
        default: [f.design.id],
        phone: [f.design.id],
      });
      await vi.waitFor(() => {
        f.draw();
        expect(f.container.querySelector('[data-type="reviews"]')).toBeTruthy();
      });
      f.navigation().select("activity-stack", "recordings-stack");
      await vi.waitFor(() => {
        f.draw();
        expect(
          f.container.querySelector('[data-type="recording-hourly"]'),
        ).toBeTruthy();
      });
      expect(f.container.querySelector(".stage-stack-tabs")).toBeNull();
    } finally {
      f.cleanup();
    }
  });
});
