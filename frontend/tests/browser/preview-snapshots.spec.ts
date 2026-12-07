import { expect, test, type Page } from "@playwright/test";

interface SnapshotHarness {
  readonly requested: number;
  readonly active: number;
  readonly maximumActive: number;
  readonly aborted: number;
  readonly created: string[];
  readonly revoked: string[];
  finish(ok: boolean): void;
}

declare global {
  interface Window {
    previewSnapshots: SnapshotHarness;
  }
}

async function installTile(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => !!customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const path = "/src/stage/modules/camera-preview/preview-tile.ts";
    await import(path);
  });
  await page.evaluate(() => {
    const nativeFetch = window.fetch.bind(window);
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    const pending: Array<(ok: boolean) => void> = [];
    const harness = {
      requested: 0,
      active: 0,
      maximumActive: 0,
      aborted: 0,
      created: [] as string[],
      revoked: [] as string[],
      finish(ok: boolean) {
        pending.shift()?.(ok);
      },
    };
    window.previewSnapshots = harness;
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      harness.created.push(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      harness.revoked.push(url);
      revoke(url);
    };
    window.fetch = (input, init) => {
      if (!String(input).includes("snapshot-test"))
        return nativeFetch(input, init);
      harness.requested++;
      harness.active++;
      harness.maximumActive = Math.max(harness.maximumActive, harness.active);
      return new Promise<Response>((resolve, reject) => {
        let settled = false;
        const settle = () => {
          if (settled) return false;
          settled = true;
          harness.active--;
          init?.signal?.removeEventListener("abort", abort);
          return true;
        };
        const abort = () => {
          if (!settle()) return;
          harness.aborted++;
          reject(new DOMException("Aborted", "AbortError"));
        };
        init?.signal?.addEventListener("abort", abort, { once: true });
        pending.push((ok) => {
          if (!settle()) return;
          resolve(
            new Response(
              '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180"/></svg>',
              {
                status: ok ? 200 : 503,
                headers: { "Content-Type": "image/svg+xml" },
              },
            ),
          );
        });
      });
    };
    const tile = document.createElement("wzc-preview-tile") as HTMLElement & {
      camera: unknown;
      hass: unknown;
      label: string;
      visible: boolean;
    };
    tile.id = "snapshot-lifecycle-tile";
    tile.camera = {
      entity_id: "camera.snapshot_test",
      connection: "home_assistant",
      low_latency_hls: true,
      lights: [],
    };
    tile.hass = {
      states: {
        "camera.snapshot_test": {
          entity_id: "camera.snapshot_test",
          state: "streaming",
          attributes: { entity_picture: "/snapshot-test.svg" },
        },
      },
      hassUrl: (path: string) => path,
    };
    tile.label = "Snapshot camera";
    tile.visible = true;
    tile.style.width = "320px";
    document.body.append(tile);
  });
  await expect
    .poll(() => page.evaluate(() => window.previewSnapshots.requested))
    .toBe(1);
}

const status = (page: Page) =>
  page.evaluate(() => {
    const { requested, active, maximumActive, aborted, created, revoked } =
      window.previewSnapshots;
    return { requested, active, maximumActive, aborted, created, revoked };
  });

async function refresh(page: Page, count = 1) {
  await page.locator("#snapshot-lifecycle-tile").evaluate((element, count) => {
    const tile = element as HTMLElement & { refreshRevision: number };
    tile.refreshRevision += count;
  }, count);
}

test("Preview snapshots serialize refreshes and retry failed fetches only on a new refresh", async ({
  page,
}) => {
  await installTile(page);
  for (let attempt = 0; attempt < 5; attempt++) await refresh(page);
  expect(await status(page)).toMatchObject({
    requested: 1,
    active: 1,
    maximumActive: 1,
  });
  await page.evaluate(() => window.previewSnapshots.finish(true));
  await expect.poll(async () => (await status(page)).created.length).toBe(1);
  await refresh(page);
  await expect.poll(async () => (await status(page)).requested).toBe(2);
  await page.evaluate(() => window.previewSnapshots.finish(false));
  await expect(page.locator("#snapshot-lifecycle-tile .status")).toHaveText(
    "Snapshot unavailable",
  );
  await page.locator("#snapshot-lifecycle-tile").evaluate(async (element) => {
    const tile = element as HTMLElement & {
      label: string;
      updateComplete: Promise<boolean>;
    };
    for (let attempt = 0; attempt < 5; attempt++) {
      tile.label = `Camera ${attempt}`;
      await tile.updateComplete;
    }
  });
  await page.waitForTimeout(150);
  expect(await status(page)).toMatchObject({
    requested: 2,
    active: 0,
    maximumActive: 1,
  });
  await refresh(page);
  await expect.poll(async () => (await status(page)).requested).toBe(3);
  await page.evaluate(() => window.previewSnapshots.finish(true));
  await expect.poll(async () => (await status(page)).created.length).toBe(2);
  const replaced = await status(page);
  expect(replaced.revoked).toEqual([replaced.created[0]]);
  await page
    .locator("#snapshot-lifecycle-tile")
    .evaluate((element) => element.remove());
  const removed = await status(page);
  expect(removed.revoked).toEqual(removed.created);
});

test("Removing a Preview tile aborts its pending snapshot and revokes its poster", async ({
  page,
}) => {
  await installTile(page);
  await page.evaluate(() => window.previewSnapshots.finish(true));
  await expect.poll(async () => (await status(page)).created.length).toBe(1);
  await refresh(page);
  await expect.poll(async () => (await status(page)).active).toBe(1);
  await page
    .locator("#snapshot-lifecycle-tile")
    .evaluate((element) => element.remove());
  await expect.poll(async () => (await status(page)).aborted).toBe(1);
  const removed = await status(page);
  expect(removed.active).toBe(0);
  expect(removed.revoked).toEqual(removed.created);
  await page.evaluate(() => window.previewSnapshots.finish(true));
  expect((await status(page)).created).toEqual(removed.created);
});

test("A stalled Preview snapshot times out and can recover on the next refresh", async ({
  page,
}) => {
  await page.clock.install();
  await installTile(page);
  await page.clock.fastForward(16_000);
  await expect.poll(async () => (await status(page)).aborted).toBe(1);
  await expect(page.locator("#snapshot-lifecycle-tile .status")).toHaveText(
    "Snapshot unavailable",
  );
  expect(await status(page)).toMatchObject({ requested: 1, active: 0 });
  await refresh(page);
  await expect.poll(async () => (await status(page)).requested).toBe(2);
  await page.evaluate(() => {
    window.previewSnapshots.finish(true);
    window.previewSnapshots.finish(true);
  });
  await expect.poll(async () => (await status(page)).created.length).toBe(1);
  await expect(page.locator("#snapshot-lifecycle-tile .status")).toHaveCount(0);
});
