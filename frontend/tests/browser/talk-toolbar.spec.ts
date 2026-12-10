import { expect, test } from "@playwright/test";
import type { TwoWayTalkControls } from "../../src/ui/two-way-talk/controls";

for (const touch of [false, true]) {
  test(`toolbar talk floats two full-width meters below its stable button, touch=${touch}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      hasTouch: touch,
      viewport: { width: 1100, height: 800 },
    });
    const page = await context.newPage();
    try {
      await page.goto("/");
      await page.waitForFunction(() =>
        customElements.get("camera-optics-card"),
      );
      await page.evaluate(async () => {
        const controlPath = "/src/ui/two-way-talk/controls.ts";
        const tokenPath = "/src/styles/theme-tokens.ts";
        const constantPath = "/src/core/constants.ts";
        await import(controlPath);
        const { themeTokens } = await import(tokenPath);
        const constants = await import(constantPath);
        const host = document.createElement("div");
        host.id = "toolbar-talk-fixture";
        host.style.cssText =
          "position:absolute;left:calc(50% - 66px);top:160px;width:132px;height:38px;overflow:hidden";
        const root = host.attachShadow({ mode: "open" });
        const style = document.createElement("style");
        style.textContent = themeTokens.cssText;
        const controls = document.createElement(
          "wzc-two-way-talk-controls",
        ) as TwoWayTalkControls;
        controls.presentation = "toolbar";
        controls.outgoingStream = new MediaStream();
        controls.incomingStream = new MediaStream();
        controls.addEventListener(constants.TWO_WAY_TALK_CONNECT_EVENT, () => {
          controls.status = "connected";
        });
        controls.addEventListener(constants.TWO_WAY_TALK_STOP_EVENT, () => {
          controls.status = "ready";
        });
        controls.addEventListener(
          constants.TWO_WAY_TALK_MICROPHONE_EVENT,
          () => {
            controls.microphoneMuted = !controls.microphoneMuted;
          },
        );
        controls.addEventListener(constants.TWO_WAY_TALK_SPEAKER_EVENT, () => {
          controls.speakerMuted = !controls.speakerMuted;
        });
        const paths = new WeakMap<
          CanvasRenderingContext2D,
          { start: number; end: number }
        >();
        const strokes: { start: number; end: number; width: number }[] = [];
        const prototype = CanvasRenderingContext2D.prototype;
        const move = prototype.moveTo,
          line = prototype.lineTo,
          stroke = prototype.stroke;
        prototype.moveTo = function (x, y) {
          paths.set(this, { start: x, end: x });
          move.call(this, x, y);
        };
        prototype.lineTo = function (x, y) {
          const path = paths.get(this);
          if (path) path.end = x;
          line.call(this, x, y);
        };
        prototype.stroke = function () {
          const path = paths.get(this);
          if (path && this.canvas.getRootNode() === controls.shadowRoot) {
            strokes.push({ ...path, width: this.canvas.width });
            if (strokes.length > 4) strokes.shift();
          }
          Reflect.apply(stroke, this, []);
        };
        const covered = document.createElement("button");
        covered.id = "covered-talk-content";
        covered.textContent = "Covered content";
        let coveredClicks = 0;
        covered.addEventListener("click", () => coveredClicks++);
        root.append(style, controls);
        document.body.append(host, covered);
        document.body.style.minHeight = "2000px";
        Object.assign(window, {
          toolbarTalkFixture: {
            strokes,
            get coveredClicks() {
              return coveredClicks;
            },
          },
        });
      });
      const controls = page.locator(
        "#toolbar-talk-fixture wzc-two-way-talk-controls",
      );
      const primary = controls.locator(
        '[data-talk-action="connect"], [data-talk-action="stop"]',
      );
      const original = await primary.elementHandle();
      const baseline = (await primary.boundingBox())!;
      expect(baseline.width).toBe(38);
      if (touch) await primary.tap();
      else await primary.press("Enter");
      const panel = controls.locator(".talk-controls");
      await expect(panel).toBeVisible();
      await expect(panel).toHaveAttribute("popover", "manual");
      await expect(primary).toHaveAttribute("aria-expanded", "true");
      expect(
        await primary.evaluate(
          (button, original) => button === original,
          original,
        ),
      ).toBe(true);
      if (!touch) await expect(primary).toBeFocused();
      const checkPosition = async () => {
        await expect
          .poll(async () => {
            const button = (await primary.boundingBox())!,
              box = (await panel.boundingBox())!;
            return [
              box.width,
              box.height,
              box.y - button.y - button.height,
              box.x + box.width / 2 - button.x - button.width / 2,
            ];
          })
          .toEqual([76, 38, 4, 0]);
      };
      await checkPosition();
      expect(await primary.boundingBox()).toEqual(baseline);
      const surface = async () =>
        panel.evaluate((element) => {
          const style = getComputedStyle(element);
          const probe = document.createElement("canvas");
          probe.width = probe.height = 1;
          const context = probe.getContext("2d")!;
          context.fillStyle = style.backgroundColor;
          context.fillRect(0, 0, 1, 1);
          return {
            outline: style.boxShadow,
            alpha: context.getImageData(0, 0, 1, 1).data[3],
            opacity: style.opacity,
            waveOpacity: getComputedStyle(element.querySelector("canvas")!)
              .opacity,
          };
        });
      const toolbarSurface = await surface();
      expect(toolbarSurface.outline).toContain("1px");
      expect(toolbarSurface.outline).toContain("inset");
      expect(toolbarSurface.alpha).toBeGreaterThan(235);
      expect(toolbarSurface.opacity).toBe("1");
      expect(toolbarSurface.waveOpacity).toBe("1");
      expect(toolbarSurface.alpha).toBeLessThan(255);
      const box = (await panel.boundingBox())!;
      await page.locator("#covered-talk-content").evaluate((button, box) => {
        button.style.cssText = `position:fixed;left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px;z-index:2147483647`;
      }, box);
      for (const action of ["microphone", "speaker"]) {
        const button = controls.locator(`[data-talk-action="${action}"]`);
        const bounds = (await button.boundingBox())!;
        expect(bounds.width).toBe(38);
        expect(bounds.height).toBe(38);
        if (touch) await button.tap();
        else await button.press("Enter");
      }
      await expect(primary).toHaveClass(/muted/);
      await expect
        .poll(() =>
          page.evaluate(() => {
            const fixture = (
              window as unknown as {
                toolbarTalkFixture: {
                  strokes: { start: number; end: number; width: number }[];
                  coveredClicks: number;
                };
              }
            ).toolbarTalkFixture;
            return {
              coveredClicks: fixture.coveredClicks,
              fullWidth:
                fixture.strokes.length >= 2 &&
                fixture.strokes.every(
                  (path) => path.start === 0 && path.end === path.width,
                ),
            };
          }),
        )
        .toEqual({ coveredClicks: 0, fullWidth: true });
      await page.setViewportSize({ width: 1000, height: 800 });
      await checkPosition();
      await page
        .locator("#toolbar-talk-fixture")
        .evaluate((host) => document.body.append(host));
      await expect(panel).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 80));
      await checkPosition();
      if (touch) await primary.tap();
      else await primary.press("Enter");
      await expect(panel).toHaveCount(0);
      await expect(primary).toHaveAttribute("aria-expanded", "false");
      if (!touch) await expect(primary).toBeFocused();

      // The other presentations keep their original horizontal three-control pill.
      for (const presentation of ["overlay", "persistent"] as const) {
        await controls.evaluate((element, presentation) => {
          const control = element as TwoWayTalkControls;
          control.presentation = presentation;
          control.status = "connected";
        }, presentation);
        await expect(panel).toBeVisible();
        expect(await surface()).toEqual(toolbarSurface);
        expect((await panel.boundingBox())!.width).toBe(132);
        expect((await controls.locator(".center").boundingBox())!.width).toBe(
          44,
        );
        await expect(panel.locator("button")).toHaveCount(3);
        await expect
          .poll(() =>
            page.evaluate(() => {
              const paths = (
                window as unknown as {
                  toolbarTalkFixture: {
                    strokes: { start: number; end: number; width: number }[];
                  };
                }
              ).toolbarTalkFixture.strokes.slice(-2);
              return (
                paths.length === 2 &&
                paths[0].start === 0 &&
                paths[0].end === paths[0].width / 2 &&
                paths[1].start === paths[1].width / 2 &&
                paths[1].end === paths[1].width
              );
            }),
          )
          .toBe(true);
      }
    } finally {
      await context.close();
    }
  });
}
