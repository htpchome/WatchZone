import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { RecordedVideoPlayer } from "../../src/features/media-viewer/recorded-video-player";
import type { RecordedVideoViewer } from "../../src/features/media-viewer/recorded-video-viewer";

const recording = readFileSync(
  new URL("./fixtures/recording.mp4", import.meta.url),
);
const thumbnail =
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><path fill="#365" d="M0 0h640v360H0z"/></svg>';

async function mount(
  page: Page,
  mode: "player" | "draggable" | "bottom_drawer",
  alternate: boolean,
  images: boolean,
) {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(
    async ({ mode, alternate, images }) => {
      const playerPath = "/src/features/media-viewer/recorded-video-player.ts";
      const viewerPath = "/src/features/media-viewer/index.ts";
      const tokenPath = "/src/styles/theme-tokens.ts";
      await import(mode === "player" ? playerPath : viewerPath);
      const { themeTokens } = await import(tokenPath);
      const host = document.createElement("div");
      host.id = "recovery-fixture";
      host.style.cssText =
        "position:fixed;inset:0 auto auto 0;width:min(100vw,800px);z-index:1000";
      const root = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = themeTokens.cssText;
      const element = document.createElement(
        mode === "player"
          ? "wzc-recorded-video-player"
          : "wzc-recorded-video-viewer",
      ) as RecordedVideoPlayer & RecordedVideoViewer;
      if (mode !== "player") element.playerType = mode;
      element.api = {
        callWS: async (message: { path: string }) => ({ path: message.path }),
        resolveUrl: (path: string) => new URL(path, location.href).href,
      } as never;
      element.request = {
        id: "broken",
        kind: "video",
        presentation: "review",
        title: "Hall review",
        preferredTransport: "file",
        fallbackImageUrls: images
          ? ["/recovery/snapshot.svg", "/recovery/thumbnail.svg"]
          : [],
        sources: ["broken.mp4", ...(alternate ? ["healthy.mp4"] : [])].map(
          (name) => ({
            url: `/recovery/${name}`,
            content_type: "video/mp4",
            transport: "file" as const,
          }),
        ),
      };
      root.append(style, element);
      document.body.append(host);
      await element.updateComplete;
    },
    { mode, alternate, images },
  );
  return page.locator("#recovery-fixture");
}

for (const width of [390, 1100]) {
  test(`alternate video announces recovery above the video without loading a still at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    let imageRequests = 0;
    await page.route("**/recovery/**", async (route) => {
      if (route.request().url().includes("healthy.mp4"))
        await route.fulfill({ body: recording, contentType: "video/mp4" });
      else if (route.request().url().includes(".svg")) {
        imageRequests += 1;
        await route.fulfill({ body: thumbnail, contentType: "image/svg+xml" });
      } else await route.fulfill({ status: 502 });
    });
    const fixture = await mount(page, "player", true, true);
    const player = fixture.locator("wzc-recorded-video-player");
    const notice = player.locator(".playback-notice");
    await expect(notice).toContainText("Fallback playback");
    await expect(notice).toContainText("Audio may be unavailable");
    await expect(player.locator(".loading-presentation")).toHaveCount(0);
    await expect
      .poll(() =>
        player
          .locator("video")
          .evaluate((video: HTMLVideoElement) => video.readyState),
      )
      .toBeGreaterThanOrEqual(2);
    expect(imageRequests).toBe(0);
    const video = await player.locator("video").elementHandle();
    const before = (await notice.boundingBox())!;
    const viewport = (await player.locator(".viewport").boundingBox())!;
    expect(before.y).toBeGreaterThanOrEqual(viewport.y);
    expect(before.x).toBeGreaterThanOrEqual(viewport.x);
    expect(before.x + before.width).toBeLessThanOrEqual(
      viewport.x + viewport.width + 1,
    );
    await player
      .locator(".viewport")
      .dblclick({ position: { x: 30, y: viewport.height - 30 } });
    expect(await notice.boundingBox()).toEqual(before);
    await player.evaluate((element) => {
      const player = element as RecordedVideoPlayer;
      player.request = {
        ...player.request!,
        id: "healthy",
        sources: [player.request!.sources[1]!],
      };
    });
    await expect(notice).toHaveCount(0);
    await expect(player.locator(".loading-presentation")).toHaveCount(0);
    expect(
      await player
        .locator("video")
        .evaluate((current, original) => current === original, video),
    ).toBe(true);
  });
}

for (const mode of ["draggable", "bottom_drawer"] as const) {
  test(`${mode} labels thumbnail fallback after the video and snapshot fail`, async ({
    page,
  }) => {
    const requests: string[] = [];
    await page.route("**/recovery/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      if (path.endsWith("thumbnail.svg"))
        await route.fulfill({ body: thumbnail, contentType: "image/svg+xml" });
      else await route.fulfill({ status: 404 });
    });
    const fixture = await mount(page, mode, false, true);
    const player = fixture.locator("wzc-recorded-video-player");
    const notice = player.locator(".playback-notice");
    await expect(notice).toContainText("Video unavailable");
    await expect(notice).toContainText("Showing a still image");
    await expect(player.locator("img.fallback-image.loaded")).toBeVisible();
    await expect(player.locator(".transport-row")).toHaveCount(0);
    await expect(player.locator(".loading-presentation")).toHaveCount(0);
    expect(
      requests.filter((path) => path.endsWith("snapshot.svg")),
    ).toHaveLength(1);
    expect(
      requests.filter((path) => path.endsWith("thumbnail.svg")),
    ).toHaveLength(1);
    if (mode === "bottom_drawer") {
      await expect
        .poll(() =>
          fixture.locator("dialog").evaluate((element) => {
            const transform = getComputedStyle(element).transform;
            return transform === "none"
              ? 0
              : new DOMMatrixReadOnly(transform).m42;
          }),
        )
        .toBe(0);
    }
    const box = (await notice.boundingBox())!;
    const viewport = (await player.locator(".viewport").boundingBox())!;
    await player
      .locator(".viewport")
      .dblclick({ position: { x: 30, y: viewport.height - 30 } });
    const after = (await notice.boundingBox())!;
    const afterViewport = (await player.locator(".viewport").boundingBox())!;
    expect(after.y - afterViewport.y).toBeCloseTo(box.y - viewport.y, 1);
    expect(after.width).toBeCloseTo(box.width, 1);
    await fixture.locator("button.close").click();
    await expect(player).toHaveCount(0);
  });
}

test("no usable images leaves a labeled camera placeholder without retries", async ({
  page,
}) => {
  const images: string[] = [];
  await page.route("**/recovery/**", async (route) => {
    if (route.request().url().includes(".svg"))
      images.push(route.request().url());
    await route.fulfill({ status: 404 });
  });
  const fixture = await mount(page, "player", false, true);
  await expect(fixture.locator(".playback-notice")).toContainText(
    "Video unavailable",
  );
  await expect(fixture.locator(".fallback-image")).toHaveCount(0);
  await expect(fixture.locator(".unavailable-placeholder svg")).toBeVisible();
  await expect(fixture.locator(".playback-notice")).not.toContainText(
    "Showing a still image",
  );
  await expect(fixture.locator(".loading-presentation")).toHaveCount(0);
  expect(images).toHaveLength(2);
});

test("archive playback resolves only the selected recording quality", async ({
  page,
}) => {
  await page.route("**/archive/*.mp4", (route) =>
    route.fulfill({ body: recording, contentType: "video/mp4" }),
  );
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const playerPath = "/src/features/media-viewer/recorded-video-player.ts";
    await import(playerPath);
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.id = "archive-player";
    player.dataset.resolved = "";
    player.api = {
      callWS: async (message: {
        type: string;
        quality: string;
        path: string;
      }) => {
        if (!message.type.endsWith("/resolve_clip"))
          return { path: message.path };
        player.dataset.resolved += message.quality + " ";
        return {
          url: `/archive/${message.quality}.mp4`,
          content_type: "video/mp4",
          transport: "file",
        };
      },
      resolveUrl: (path: string) => new URL(path, location.href).href,
    } as never;
    player.request = {
      id: "event",
      kind: "video",
      presentation: "review",
      title: "Baby review",
      preferredTransport: "hls",
      sources: (["low", "high"] as const).map((quality) => ({
        url: "",
        content_type: "application/vnd.apple.mpegurl",
        transport: "hls",
        archive_entity_id: "camera.baby",
        archive_clip_id: "event",
        quality,
      })),
    };
    document.body.append(player);
  });
  const player = page.locator("#archive-player");
  const quality = player.getByRole("button", { name: "Recording quality" });
  await expect(quality).toHaveText("Low");
  await expect(player).toHaveAttribute("data-resolved", "low ");
  await expect(player.locator("video")).toHaveAttribute(
    "src",
    /\/archive\/low\.mp4$/,
  );
  await quality.click();
  const menu = player.getByRole("group", { name: "Recording quality" });
  await expect(menu.getByRole("button", { name: "Low" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(quality).toBeFocused();
  await quality.click();
  await menu.getByRole("button", { name: "High" }).click();
  await expect(quality).toHaveText("High");
  await expect(player).toHaveAttribute("data-resolved", "low high ");
  await expect(player.locator("video")).toHaveAttribute(
    "src",
    /\/archive\/high\.mp4$/,
  );
});
