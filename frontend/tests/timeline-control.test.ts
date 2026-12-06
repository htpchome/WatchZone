import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TIMELINE_CHANGE_EVENT, TIMELINE_TAG } from "../src/core/timeline";
import { TimelineControl, type TimelineChangeDetail } from "../src/ui/timeline";
import {
  timelineGeometry,
  timelineTicks,
  timelineY,
  timestampAtY,
  visibleTimelineMotion,
  visibleTimelineSpans,
} from "../src/ui/timeline/geometry";
import "../src/ui/timeline";

describe("fixed-playhead timeline geometry", () => {
  it.each([23, 24, 25])(
    "maps a %ih civil day without inventing or losing an hour",
    (hours) => {
      const geometry = timelineGeometry(
        { startTime: 0, endTime: hours * 3600 },
        hours * 1800,
        3600,
        400,
      );
      expect(timelineY(geometry.timestamp, geometry)).toBe(200);
      expect(
        timestampAtY(timelineY(geometry.timestamp + 600, geometry), geometry),
      ).toBe(geometry.timestamp + 600);
      expect(timestampAtY(-1000000, geometry)).toBe(hours * 3600);
      expect(timestampAtY(1000000, geometry)).toBe(0);
    },
  );

  it("retains real availability gaps and bounds the rendered time scale", () => {
    const geometry = timelineGeometry(
      { startTime: 0, endTime: 86400 },
      1800,
      3600,
      400,
    );
    expect(
      visibleTimelineSpans(
        [
          { startTime: 0, endTime: 900 },
          { startTime: 1800, endTime: 3600 },
          { startTime: 40000, endTime: 50000 },
        ],
        geometry,
      ),
    ).toEqual([
      { startTime: 0, endTime: 900 },
      { startTime: 1800, endTime: 3600 },
    ]);
    expect(timelineTicks(geometry).length).toBeLessThanOrEqual(16);
    expect(
      timelineTicks(geometry).every((timestamp) => timestamp <= 3960),
    ).toBe(true);
  });

  it("labels a one-hour view at five-minute intervals", () => {
    const geometry = timelineGeometry(
      { startTime: 0, endTime: 86400 },
      43200,
      3600,
      400,
    );
    const ticks = timelineTicks(geometry);
    expect(ticks.length).toBeGreaterThan(7);
    expect(
      ticks
        .slice(1)
        .every((timestamp, index) => timestamp - ticks[index] === 300),
    ).toBe(true);
    expect(ticks.length).toBeLessThanOrEqual(16);
  });

  it("shows strongest motion per visible pixel row rather than every historical sample", () => {
    const geometry = timelineGeometry(
      { startTime: 0, endTime: 86400 },
      43200,
      3600,
      400,
    );
    const samples = Array.from({ length: 86401 }, (_, timestamp) => ({
      timestamp,
      value: timestamp === 43202 ? 1 : 0.1,
    }));
    const visible = visibleTimelineMotion(samples, geometry);
    expect(visible.length).toBeLessThanOrEqual(122);
    expect(
      visible.some(
        (sample) => sample.timestamp === 43202 && sample.value === 1,
      ),
    ).toBe(true);
    expect(
      visible.every(
        (sample) => sample.timestamp >= 41040 && sample.timestamp <= 45360,
      ),
    ).toBe(true);
  });
});

describe("fixed-playhead timeline interaction", () => {
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.set(++frameId, callback);
      return frameId;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  });

  afterEach(() => {
    document.body.replaceChildren();
    frames.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function fixture() {
    const timeline = document.createElement(TIMELINE_TAG) as TimelineControl;
    timeline.startTime = 0;
    timeline.endTime = 86400;
    timeline.timestamp = 43200;
    timeline.visibleDuration = 3600;
    timeline.liveAvailable = true;
    timeline.liveLabel = "Live";
    timeline.label = "Recording timeline";
    timeline.formatTime = (timestamp) => `Time ${timestamp}`;
    const events: TimelineChangeDetail[] = [];
    timeline.addEventListener(TIMELINE_CHANGE_EVENT, (event) =>
      events.push((event as CustomEvent<TimelineChangeDetail>).detail),
    );
    document.body.append(timeline);
    await timeline.updateComplete;
    const surface =
      timeline.shadowRoot!.querySelector<HTMLElement>(".timeline")!;
    surface.setPointerCapture = vi.fn();
    surface.hasPointerCapture = vi.fn(() => true);
    surface.releasePointerCapture = vi.fn();
    return { timeline, surface, events };
  }

  function flushFrames() {
    const queued = [...frames.values()];
    frames.clear();
    queued.forEach((callback) => callback(0));
  }

  it("updates requested time during mouse drag while keeping the playhead at center", async () => {
    const { timeline, surface, events } = await fixture();
    surface.dispatchEvent(
      new PointerEvent("pointerdown", {
        button: 0,
        pointerId: 1,
        clientY: 200,
      }),
    );
    surface.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 1, clientY: 296 }),
    );
    await timeline.updateComplete;
    expect(surface.getAttribute("aria-valuenow")).toBe("44100");
    expect(timeline.shadowRoot!.querySelector(".time")?.textContent).toBe(
      "Time 44100",
    );
    expect(
      timeline.shadowRoot!.querySelector<HTMLElement>(".playhead")?.style.top,
    ).toBe("");
    flushFrames();
    expect(events.map(({ phase }) => phase)).toEqual(["start", "change"]);
    surface.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 1, clientY: 296 }),
    );
    expect(events.at(-1)).toEqual({
      phase: "commit",
      timestamp: 44100,
      live: false,
    });
    expect(surface.releasePointerCapture).toHaveBeenCalledWith(1);
  });

  it("cancels a touch drag without committing its preview position", async () => {
    const { timeline, surface, events } = await fixture();
    surface.dispatchEvent(
      new PointerEvent("pointerdown", {
        button: 0,
        pointerId: 2,
        pointerType: "touch",
        clientY: 200,
      }),
    );
    surface.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 2,
        pointerType: "touch",
        clientY: 104,
      }),
    );
    flushFrames();
    timeline.timestamp = 42300;
    await timeline.updateComplete;
    surface.dispatchEvent(
      new PointerEvent("pointercancel", { pointerId: 2, pointerType: "touch" }),
    );
    await timeline.updateComplete;
    expect(events.at(-1)).toEqual({
      phase: "cancel",
      timestamp: 43200,
      live: false,
    });
    expect(events.some(({ phase }) => phase === "commit")).toBe(false);
    expect(surface.getAttribute("aria-valuenow")).toBe("43200");
    expect(frames.size).toBe(0);
  });

  it("normalizes wheel units and commits once scrolling settles", async () => {
    const { timeline, surface, events } = await fixture();
    surface.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 2, deltaMode: 1, cancelable: true }),
    );
    flushFrames();
    await timeline.updateComplete;
    expect(surface.getAttribute("aria-valuenow")).toBe("42900");
    vi.advanceTimersByTime(149);
    expect(events.some(({ phase }) => phase === "commit")).toBe(false);
    vi.advanceTimersByTime(1);
    expect(events.at(-1)).toEqual({
      phase: "commit",
      timestamp: 42900,
      live: false,
    });
    const count = events.length;
    surface.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 100, ctrlKey: true, cancelable: true }),
    );
    vi.advanceTimersByTime(500);
    expect(events).toHaveLength(count);
  });

  it("does not let an earlier wheel-settlement timer finish a new pointer drag", async () => {
    const { surface, events } = await fixture();
    surface.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 10, cancelable: true }),
    );
    surface.dispatchEvent(
      new PointerEvent("pointerdown", {
        button: 0,
        pointerId: 3,
        clientY: 200,
      }),
    );
    vi.advanceTimersByTime(200);
    expect(events.some(({ phase }) => phase === "commit")).toBe(false);
    surface.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 3, clientY: 296 }),
    );
    expect(events.filter(({ phase }) => phase === "commit")).toHaveLength(1);
  });

  it("supports keyboard selection and an explicit Live endpoint", async () => {
    const { timeline, surface, events } = await fixture();
    surface.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", cancelable: true }),
    );
    expect(events.at(-1)).toEqual({
      phase: "commit",
      timestamp: 43201,
      live: false,
    });
    surface.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", cancelable: true }),
    );
    await timeline.updateComplete;
    expect(events.at(-1)).toEqual({
      phase: "commit",
      timestamp: 86400,
      live: true,
    });
    expect(surface.getAttribute("aria-valuetext")).toBe("Live");
    surface.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true }),
    );
    expect(events.at(-1)).toEqual({
      phase: "commit",
      timestamp: 86399,
      live: false,
    });
  });

  it("keeps Live latched as the clock advances and ignores upward overscroll", async () => {
    const { timeline, surface, events } = await fixture();
    surface.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", cancelable: true }),
    );
    timeline.endTime += 0.01;
    await timeline.updateComplete;
    expect(surface.getAttribute("aria-valuetext")).toBe("Live");
    const count = events.length;
    for (let index = 0; index < 5; index++) {
      timeline.endTime += 0.01;
      await timeline.updateComplete;
      const wheel = new WheelEvent("wheel", { deltaY: -100, cancelable: true });
      surface.dispatchEvent(wheel);
      expect(wheel.defaultPrevented).toBe(true);
      flushFrames();
      vi.advanceTimersByTime(200);
      await timeline.updateComplete;
      expect(surface.getAttribute("aria-valuetext")).toBe("Live");
    }
    expect(events).toHaveLength(count);
    surface.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 100, cancelable: true }),
    );
    flushFrames();
    vi.advanceTimersByTime(200);
    expect(events.at(-1)?.live).toBe(false);
    expect(events.at(-1)?.timestamp).toBeLessThan(timeline.endTime);
  });

  it("keeps a dragged Live endpoint latched through settlement when its bound moves", async () => {
    const { timeline, surface, events } = await fixture();
    surface.dispatchEvent(
      new PointerEvent("pointerdown", {
        button: 0,
        pointerId: 8,
        clientY: 200,
      }),
    );
    surface.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 8, clientY: 100000 }),
    );
    flushFrames();
    timeline.endTime += 0.5;
    await timeline.updateComplete;
    surface.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 8, clientY: 100000 }),
    );
    await timeline.updateComplete;
    expect(events.at(-1)?.live).toBe(true);
    expect(surface.getAttribute("aria-valuetext")).toBe("Live");
  });

  it("preserves the selected timestamp through zoom changes and cancels work on removal", async () => {
    const { timeline, surface, events } = await fixture();
    timeline.visibleDuration = 7200;
    await timeline.updateComplete;
    expect(surface.getAttribute("aria-valuenow")).toBe("43200");
    surface.dispatchEvent(new WheelEvent("wheel", { deltaY: 10 }));
    timeline.remove();
    vi.advanceTimersByTime(500);
    expect(events.some(({ phase }) => phase === "commit")).toBe(false);
    expect(frames.size).toBe(0);
  });

  it("keeps a drag active when new recording availability advances the latest bound", async () => {
    const { timeline, surface, events } = await fixture();
    surface.dispatchEvent(
      new PointerEvent("pointerdown", {
        button: 0,
        pointerId: 4,
        clientY: 200,
      }),
    );
    timeline.endTime = 86410;
    await timeline.updateComplete;
    surface.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 4, clientY: 296 }),
    );
    flushFrames();
    expect(events.at(-1)).toEqual({
      phase: "change",
      timestamp: 44100,
      live: false,
    });
  });

  it("keeps wheel settlement active when retained availability extends into the previous day", async () => {
    const { timeline, surface, events } = await fixture();
    surface.dispatchEvent(new WheelEvent("wheel", { deltaY: 10 }));
    timeline.startTime = -86400;
    await timeline.updateComplete;
    flushFrames();
    vi.advanceTimersByTime(200);
    expect(events.at(-1)?.phase).toBe("commit");
    expect(events.at(-1)?.timestamp).toBeLessThan(43200);
  });

  it("cancels an old context's wheel work even when another camera uses the same day bounds", async () => {
    const { timeline, surface, events } = await fixture();
    surface.dispatchEvent(new WheelEvent("wheel", { deltaY: 10 }));
    timeline.contextKey = "another-camera:same-day";
    timeline.timestamp = 36000;
    await timeline.updateComplete;
    vi.advanceTimersByTime(500);
    expect(surface.getAttribute("aria-valuenow")).toBe("36000");
    expect(events.some(({ phase }) => phase === "commit")).toBe(false);
    expect(frames.size).toBe(0);
  });
});
