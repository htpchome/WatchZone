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
    timeline.style.cssText = `display:block;width:${width}px;height:400px;margin:10px;--wzc-color-primary:#03a9f4;--wzc-color-text-reversed:#fff;--wzc-color-text-1:#222;--wzc-color-text-2:#555;--wzc-color-text-3:#888;--wzc-color-border:#ccc;--wzc-activity-detection-color:#ffa600;--wzc-activity-alert-color:#db4437;--wzc-font-family:Arial,sans-serif;`;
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

for (const dark of [false, true]) {
  test(`selected time retains contrasting theme text in ${dark ? "dark" : "light"} mode`, async ({
    page,
  }) => {
    await installTimeline(page, 320);
    await page.evaluate(async (dark) => {
      const source = "/src/styles/theme-tokens.ts";
      const { themeTokens } = await import(source);
      const timeline = document.querySelector("wzc-timeline")!;
      (timeline as HTMLElement).style.cssText =
        "display:block;width:320px;height:400px;margin:10px";
      const host = document.createElement("div");
      // HA's normal on-primary role can match the solid primary color: it is
      // intended for a pale normal fill, not the playhead's solid primary fill.
      host.style.cssText = dark
        ? "--primary-color:#78c7e8;--ha-color-on-primary-normal:#78c7e8;--ha-color-on-primary-loud:#10222b;--ha-color-text-primary:#eee;color-scheme:dark"
        : "--primary-color:#008fb7;--ha-color-on-primary-normal:#008fb7;--ha-color-on-primary-loud:#fff;--ha-color-text-primary:#222;color-scheme:light";
      const root = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = themeTokens.cssText;
      root.append(style, timeline);
      document.body.replaceChildren(host);
      Object.assign(timeline, { timestamp: 0 });
    }, dark);

    const badge = page.locator("wzc-timeline .time");
    await expect(badge).toHaveText("12:00:00 AM");
    const colors = await badge.evaluate((element) => {
      const style = getComputedStyle(element);
      return { foreground: style.color, background: style.backgroundColor };
    });
    expect(colors.foreground).toBe(
      dark ? "rgb(16, 34, 43)" : "rgb(255, 255, 255)",
    );
    expect(colors.background).toBe(
      dark ? "rgb(120, 199, 232)" : "rgb(0, 143, 183)",
    );
    const bounds = (await badge.boundingBox())!;
    expect(bounds.width).toBeGreaterThan(50);
    expect(bounds.height).toBeGreaterThan(10);
    await page.getByRole("slider", { name: "Recording timeline" }).focus();
    await page.keyboard.press("Home");
    await expect(badge).toHaveText("Live");
    await expect(badge).toHaveCSS("color", colors.foreground);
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
