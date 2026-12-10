import { expect, test, type Page } from "@playwright/test";
import { writeFileSync } from "node:fs";
import type { TalkConnection } from "../../src/providers/talk-source-resolver";

async function installTalk(
  page: Page,
  stageType: "full" | "camera_only" = "full",
) {
  await page.goto("/");
  await page.waitForFunction(() => !!customElements.get("camera-optics-card"));
  await page.locator("camera-optics-card").evaluate((element, stageType) => {
    const card = element as HTMLElement & {
      hass: unknown;
      setConfig(config: unknown): void;
    };
    card.setConfig({
      type: "custom:camera-optics-card",
      stage_type: stageType,
      card_height_mode: "fit_viewport",
      camera_switcher_overlay: true,
      cameras: [
        {
          entity_id: "camera.front",
          two_way_talk_enabled: true,
          lights: [{ entity_id: "light.porch" }],
        },
        { entity_id: "camera.back" },
      ],
    });
    card.hass = {
      states: {
        "camera.front": {
          entity_id: "camera.front",
          state: "streaming",
          attributes: { friendly_name: "Front" },
        },
        "camera.back": {
          entity_id: "camera.back",
          state: "streaming",
          attributes: { friendly_name: "Back" },
        },
        "light.porch": {
          entity_id: "light.porch",
          state: "on",
          attributes: { friendly_name: "Porch", brightness: 128 },
        },
      },
      connection: { subscribeMessage: async () => () => undefined },
      hassUrl: (path: string) => path,
      callService: async () => undefined,
      callWS: async (message: { type: string }) => {
        if (message.type === "camera_optics/live/camera/ready")
          return { ready: false };
        if (message.type === "camera_optics/talk/capability")
          return { supported: true };
        if (message.type === "camera_optics/reviews/dates")
          return { dates: [] };
        if (message.type.endsWith("/list")) return { items: [] };
        return undefined;
      },
    };
  }, stageType);
  await page
    .locator("wzc-camera .swiper-slide-active wzc-camera-live .viewport")
    .first()
    .hover();
  await expect(
    page.locator("wzc-two-way-talk-controls .inactive"),
  ).toBeVisible();
  await expect(
    page.locator("wzc-two-way-talk-controls .inactive"),
  ).toBeEnabled();
  await page.evaluate(async () => {
    const path = "/src/features/persistent-talk/index.ts";
    const { getPersistentTalkSession } = await import(path);
    const session = getPersistentTalkSession() as unknown as {
      _resolver: { connect(): Promise<TalkConnection> };
    };
    const fixture = {
      resolve: undefined as undefined | (() => void),
      reject: undefined as undefined | (() => void),
      closed: 0,
    };
    session._resolver.connect = () =>
      new Promise<TalkConnection>((resolve, reject) => {
        fixture.resolve = () =>
          resolve({
            localStream: new MediaStream(),
            close: () => {
              fixture.closed++;
            },
            setMicrophoneMuted: () => undefined,
          });
        fixture.reject = () =>
          reject(new Error("Deliberate talk fixture failure"));
      });
    (
      window as unknown as { talkGeometryFixture: typeof fixture }
    ).talkGeometryFixture = fixture;
  });
}

async function geometry(page: Page) {
  return page.locator("camera-optics-card").evaluate((element) => {
    function find(
      root: Document | ShadowRoot | Element,
      selector: string,
    ): Element | undefined {
      const direct = root.querySelector(selector);
      if (direct) return direct;
      for (const child of root.querySelectorAll("*")) {
        if (child.shadowRoot) {
          const nested = find(child.shadowRoot, selector);
          if (nested) return nested;
        }
      }
      return undefined;
    }
    const root = element.shadowRoot!;
    const selectors = {
      stage: ".stage-grid",
      camera: ".camera-carousel",
      navigation: "wzc-camera-navigation",
      toolbar: "wzc-toolbar",
      activity: "wzc-activity-stack-navigation",
      light: "wzc-light-control",
      lightButton: ".light-trigger",
      talk: "wzc-two-way-talk",
      controls: "wzc-two-way-talk-controls",
      reviews: "wzc-reviews",
    };
    return Object.fromEntries(
      Object.entries(selectors).map(([key, selector]) => {
        const node = find(root, selector);
        if (!node) throw Error(`Missing ${selector}`);
        const box = node.getBoundingClientRect();
        return [
          key,
          { x: box.x, y: box.y, width: box.width, height: box.height },
        ];
      }),
    );
  });
}

for (const width of [390, 1100]) {
  test(`talk keeps Stage and neighbor bounds stable through its lifecycle at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await installTalk(page);
    const talk = page.locator("wzc-two-way-talk"),
      controls = talk.locator("wzc-two-way-talk-controls");
    const baseline = await geometry(page);
    const readyButton = (await controls.locator(".inactive").boundingBox())!;
    expect(readyButton.width).toBe(38);
    expect(readyButton.height).toBe(38);
    expect(baseline.controls.width).toBe(132);
    expect(baseline.controls.height).toBe(38);
    const phases: Record<string, Awaited<ReturnType<typeof geometry>>> = {
      ready: baseline,
    };
    const check = async (name: string) => {
      const snapshot = await geometry(page);
      phases[name] = snapshot;
      for (const [key, bounds] of Object.entries(snapshot))
        for (const metric of ["x", "y", "width", "height"] as const)
          expect(
            Math.abs(bounds[metric] - baseline[key][metric]),
            `${name}: ${key}.${metric}`,
          ).toBeLessThan(0.6);
    };
    await controls.locator(".inactive").click();
    await expect(controls).toHaveAttribute("status", "connecting");
    await check("connecting");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            typeof (
              window as unknown as {
                talkGeometryFixture: { resolve?: () => void };
              }
            ).talkGeometryFixture.resolve,
        ),
      )
      .toBe("function");
    await page.evaluate(() =>
      (
        window as unknown as { talkGeometryFixture: { resolve: () => void } }
      ).talkGeometryFixture.resolve(),
    );
    await expect(controls).toHaveAttribute("status", "connected");
    await expect(controls.locator("canvas")).toBeVisible();
    await check("connected");
    const connected = phases.connected;
    expect(connected.controls.x + connected.controls.width / 2).toBeCloseTo(
      connected.toolbar.x + connected.toolbar.width / 2,
      1,
    );
    const centerButton = (await controls.locator(".center").boundingBox())!;
    expect(
      Math.abs(
        centerButton.x +
          centerButton.width / 2 -
          readyButton.x -
          readyButton.width / 2,
      ),
    ).toBeLessThan(0.6);
    expect(
      Math.abs(
        centerButton.y +
          centerButton.height / 2 -
          readyButton.y -
          readyButton.height / 2,
      ),
    ).toBeLessThan(0.6);
    for (const button of await controls.getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBe(38);
      expect(box.height).toBe(38);
    }

    await controls.locator('[data-talk-action="microphone"]').click();
    await expect(controls.locator(".center")).toHaveClass(/muted/);
    await check("microphone-muted");
    await controls.locator('[data-talk-action="speaker"]').click();
    await check("speaker-muted");
    await controls.locator('[data-talk-action="stop"]').click();
    await expect(controls).toHaveAttribute("status", "ready");
    await check("closed");
    await controls.locator(".inactive").click();
    await expect(controls).toHaveAttribute("status", "connecting");
    await page.evaluate(() =>
      (
        window as unknown as { talkGeometryFixture: { reject: () => void } }
      ).talkGeometryFixture.reject(),
    );
    await expect(controls).toHaveAttribute("status", "ready");
    await expect(talk.locator("wzc-toast-region")).toContainText(
      "Two-way talk failed to connect",
    );
    await check("failed");
    const output = testInfo.outputPath("talk-geometry.json");
    writeFileSync(output, JSON.stringify(phases, null, 2));
    await testInfo.attach("talk-geometry", {
      path: output,
      contentType: "application/json",
    });
  });
}

for (const client of [
  { os: "ios", companion: true, tablet: false, stageType: "full" },
  { os: "android", companion: true, tablet: false, stageType: "full" },
  { os: "ios", companion: false, tablet: false, stageType: "full" },
  { os: "ios", companion: true, tablet: true, stageType: "full" },
  { os: "ios", companion: true, tablet: false, stageType: "camera_only" },
] as const) {
  test(`Talk placement and connection survive both rotations: ${JSON.stringify(client)}`, async ({
    page,
  }) => {
    await page.addInitScript((client) => {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          client.os === "android"
            ? "Mozilla/5.0 (Linux; Android 16; Phone) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36"
            : `Mozilla/5.0 (${client.tablet ? "iPad" : "iPhone"}; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1`,
      });
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: {
          mobile: !client.tablet,
          platform: client.os === "android" ? "Android" : "iOS",
        },
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 5,
      });
      if (client.companion) Object.assign(window, { externalApp: {} });
    }, client);
    const portrait = client.tablet
      ? { width: 768, height: 1024 }
      : { width: 390, height: 844 };
    const landscape = client.tablet
      ? { width: 1024, height: 768 }
      : { width: 844, height: 390 };
    await page.setViewportSize(portrait);
    await installTalk(page, client.stageType);
    const talk = page.locator("wzc-two-way-talk");
    const controls = talk.locator("wzc-two-way-talk-controls");
    const original = await talk.elementHandle();
    await controls.locator(".inactive").click();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            typeof (
              window as unknown as {
                talkGeometryFixture: { resolve?: () => void };
              }
            ).talkGeometryFixture.resolve,
        ),
      )
      .toBe("function");
    await page.evaluate(() =>
      (
        window as unknown as { talkGeometryFixture: { resolve: () => void } }
      ).talkGeometryFixture.resolve(),
    );
    for (const [index, size] of [portrait, landscape, portrait].entries()) {
      await page.setViewportSize(size);
      const overlay =
        client.stageType === "camera_only" ||
        (client.companion && !client.tablet && index === 1);
      await expect(talk).toHaveAttribute(
        "presentation",
        overlay ? "overlay" : "standard",
      );
      await expect(controls).toHaveAttribute(
        "presentation",
        overlay ? "overlay" : "toolbar",
      );
      await expect(controls).toHaveAttribute("status", "connected");
      await expect(
        page.locator(
          overlay
            ? "wzc-camera wzc-two-way-talk"
            : "wzc-toolbar wzc-two-way-talk",
        ),
      ).toHaveCount(1);
      expect(
        await talk.evaluate(
          (element, original) => element === original,
          original,
        ),
      ).toBe(true);
      expect(
        await page.evaluate(
          () =>
            (window as unknown as { talkGeometryFixture: { closed: number } })
              .talkGeometryFixture.closed,
        ),
      ).toBe(0);
      const panel = controls.locator(".talk-controls");
      await expect(panel).toBeVisible();
      expect((await panel.boundingBox())!.width).toBe(overlay ? 132 : 76);
    }
    await controls.locator('[data-talk-action="stop"]').click();
    await expect(controls).toHaveAttribute("status", "ready");
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { talkGeometryFixture: { closed: number } })
            .talkGeometryFixture.closed,
      ),
    ).toBe(1);
  });
}
