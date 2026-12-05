import { expect, test, type Page } from "@playwright/test";

async function installTimeline(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width: width + 20, height: 600 });
  await page.goto("/");
  await page.evaluate(async (width) => {
    const source = "/src/ui/timeline/index.ts";
    const { TIMELINE_TAG, TIMELINE_CHANGE_EVENT } = await import(source);
    const timeline = document.createElement(TIMELINE_TAG);
    Object.assign(timeline, {
      startTime: 0,
      endTime: 86400,
      timestamp: 43200,
      liveAvailable: true,
      visibleDuration: 3600,
      contextKey: "camera:day",
      label: "Recording timeline",
      liveLabel: "Live",
      formatTime: (timestamp: number) =>
        new Intl.DateTimeFormat("en", {
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
          timeZone: "UTC",
        }).format(new Date(timestamp * 1000)),
      spans: [
        { startTime: 0, endTime: 42000 },
        { startTime: 42600, endTime: 86400 },
      ],
      motion: Array.from({ length: 86401 }, (_, timestamp) => ({
        timestamp,
        value: (timestamp % 10) / 10,
      })),
      markers: [
        {
          id: "person",
          timestamp: 43300,
          endTime: 43500,
          icon: "account",
          label: "Person",
          classification: "alert",
        },
        {
          id: "car",
          timestamp: 42800,
          endTime: 43000,
          icon: "car",
          label: "Car",
          classification: "detection",
        },
      ],
    });
    timeline.style.cssText = `display:block;width:${width}px;height:400px;margin:10px;--wzc-color-primary:#03a9f4;--wzc-color-on-primary:#fff;--wzc-color-text-1:#222;--wzc-color-text-2:#555;--wzc-color-text-3:#888;--wzc-color-border:#ccc;--wzc-activity-detection-color:#ffa600;--wzc-activity-alert-color:#db4437;--wzc-font-family:Arial,sans-serif;`;
    const events: { phase: string; timestamp: number; live: boolean }[] = [];
    (window as unknown as { timelineEvents: typeof events }).timelineEvents =
      events;
    timeline.addEventListener(TIMELINE_CHANGE_EVENT, (event: Event) =>
      events.push((event as CustomEvent).detail),
    );
    document.body.style.cssText = "margin:0;background:#fff";
    document.body.replaceChildren(timeline);
  }, width);
  await expect(
    page.getByRole("slider", { name: "Recording timeline" }),
  ).toBeVisible();
}

for (const width of [320, 900]) {
  test(`fixed playhead supports hand drag, wheel, keys and zoom at ${width}px`, async ({
    page,
  }) => {
    await installTimeline(page, width);
    const slider = page.getByRole("slider", { name: "Recording timeline" });
    const box = (await slider.boundingBox())!;
    await expect(slider).toHaveAttribute("aria-valuenow", "43200");
    const initial = await page.locator("wzc-timeline .playhead").boundingBox();

    await page.mouse.move(box.x + box.width / 2, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 300, { steps: 8 });
    await expect(slider).toHaveAttribute("aria-valuenow", "44100");
    await page.mouse.up();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              window as unknown as { timelineEvents: { phase: string }[] }
            ).timelineEvents.at(-1)?.phase,
        ),
      )
      .toBe("commit");

    await page.mouse.wheel(0, 100);
    await expect(slider).toHaveAttribute("aria-valuenow", "43200");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              window as unknown as { timelineEvents: { phase: string }[] }
            ).timelineEvents.at(-1)?.phase,
        ),
      )
      .toBe("commit");

    await slider.focus();
    await page.keyboard.press("Home");
    await expect(slider).toHaveAttribute("aria-valuetext", "Live");
    await page.keyboard.press("ArrowDown");
    await expect(slider).toHaveAttribute("aria-valuenow", "86399");
    await expect(slider).not.toHaveAttribute("aria-valuetext", "Live");
    await page.locator("wzc-timeline").evaluate((element) => {
      (element as HTMLElement & { visibleDuration: number }).visibleDuration =
        7200;
    });
    await expect(slider).toHaveAttribute("aria-valuenow", "86399");

    const final = await page.locator("wzc-timeline .playhead").boundingBox();
    expect(
      Math.abs(final!.y + final!.height / 2 - initial!.y - initial!.height / 2),
    ).toBeLessThan(1);
    const geometry = await slider.evaluate((element) => ({
      width: element.clientWidth,
      scrollWidth: element.scrollWidth,
      bars: element.querySelectorAll(".motion-bar").length,
    }));
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width);
    expect(geometry.bars).toBeLessThan(125);
  });
}

test.describe("touch timeline", () => {
  test.use({ hasTouch: true });

  test("accepts a real touch tap and cancels a touch-pointer drag without stale commit", async ({
    page,
  }) => {
    await installTimeline(page, 320);
    const slider = page.getByRole("slider", { name: "Recording timeline" });
    await slider.tap({ position: { x: 180, y: 300 } });
    await expect(slider).toHaveAttribute("aria-valuenow", "42300");
    await slider.evaluate((surface) => {
      // Playwright's portable touchscreen API supplies taps; model the drag's
      // pointer sequence separately without claiming hardware gesture coverage.
      const captures = new Set<number>();
      surface.setPointerCapture = (id: number) => {
        captures.add(id);
      };
      surface.hasPointerCapture = (id: number) => captures.has(id);
      surface.releasePointerCapture = (id: number) => {
        captures.delete(id);
      };
      surface.dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerId: 20,
          pointerType: "touch",
          button: 0,
          clientY: 200,
        }),
      );
      surface.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerId: 20,
          pointerType: "touch",
          clientY: 250,
        }),
      );
    });
    await expect(slider).toHaveAttribute("aria-valuenow", "42750");
    await slider.dispatchEvent("pointercancel", {
      pointerId: 20,
      pointerType: "touch",
    });
    await expect(slider).toHaveAttribute("aria-valuenow", "42300");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              window as unknown as { timelineEvents: { phase: string }[] }
            ).timelineEvents.at(-1)?.phase,
        ),
      )
      .toBe("cancel");
  });
});
