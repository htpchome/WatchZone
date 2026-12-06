import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const recording = readFileSync(
  new URL("./fixtures/live-presentation.mp4", import.meta.url),
);

test("Catalyst export-only experiment starts, seeks and closes native MP4 without managed engines", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", {
      configurable: true,
      value: { platform: "macOS", mobile: false },
    });
    Object.defineProperty(navigator, "platform", {
      configurable: true,
      value: "MacIntel",
    });
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 0,
    });
    Object.defineProperty(window, "externalAppV2", {
      configurable: true,
      value: {},
    });
  });
  const managedRequests: string[] = [];
  page.on("request", (request) => {
    if (/hls[._]|media-network\/.*worker/.test(request.url()))
      managedRequests.push(request.url());
  });
  let mediaRequests = 0;
  await page.route("**/native-export.mp4*", async (route) => {
    expect(new URL(route.request().url()).searchParams.get("authSig")).toBe(
      "synthetic",
    );
    mediaRequests++;
    const range = route
      .request()
      .headers()
      .range?.match(/^bytes=(\d+)-(\d*)$/);
    const start = range ? Number(range[1]) : 0;
    const end = Math.min(
      recording.length - 1,
      range?.[2] ? Number(range[2]) : recording.length - 1,
    );
    await route.fulfill({
      status: range ? 206 : 200,
      contentType: "video/mp4",
      body: recording.subarray(start, end + 1),
      headers: {
        "Accept-Ranges": "bytes",
        ...(range
          ? { "Content-Range": `bytes ${start}-${end}/${recording.length}` }
          : {}),
      },
    });
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const controllerPath =
      "/src/features/media-viewer/recorded-media-playback.controller.ts";
    const profilePath = "/src/core/client-profile.ts";
    const { RecordedMediaPlaybackController } = await import(controllerPath);
    const { detectClientProfile } = await import(profilePath);
    if (!detectClientProfile().isCatalyst)
      throw new Error("Catalyst policy was not selected");
    const video = document.createElement("video");
    video.playsInline = true;
    video.muted = true;
    document.body.replaceChildren(video);
    const controller = new RecordedMediaPlaybackController(
      () => ({
        callWS: async ({ path }: { path: string }) => ({
          path: `${path}?authSig=synthetic`,
        }),
        resolveUrl: (path: string) => new URL(path, location.href).href,
      }),
      () => {
        throw new Error("Native export playback failed");
      },
      () => undefined,
    );
    (window as unknown as { stopNativeExport: () => void }).stopNativeExport =
      () => controller.stop(video);
    await controller.load(video, {
      id: "native-export",
      kind: "video",
      presentation: "export",
      title: "Export",
      preferredTransport: "file",
      sources: [
        {
          transport: "file",
          content_type: "video/mp4",
          url: "/native-export.mp4",
        },
      ],
    });
  });
  const video = page.locator("video");
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.readyState),
    )
    .toBeGreaterThanOrEqual(2);
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.currentTime),
    )
    .toBeGreaterThan(0);
  await video.evaluate((element: HTMLVideoElement) => {
    element.currentTime = 2;
  });
  await expect
    .poll(() =>
      video.evaluate(
        (element: HTMLVideoElement) =>
          !element.seeking &&
          element.currentTime >= 2 &&
          element.readyState >= 2,
      ),
    )
    .toBe(true);
  expect(mediaRequests).toBeGreaterThan(0);
  expect(managedRequests).toEqual([]);
  await page.evaluate(() =>
    (window as unknown as { stopNativeExport: () => void }).stopNativeExport(),
  );
  await expect(video).not.toHaveAttribute("src");
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.networkState),
    )
    .toBe(0);
});
