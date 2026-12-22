import { expect, test, type Page } from "@playwright/test";

async function installSlideshow(page: Page, grouped = false) {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  const card = page.locator("camera-optics-card");
  await card.evaluate((element, grouped) => {
    const card = element as HTMLElement & {
      hass: Record<string, unknown>;
      setConfig(config: unknown): void;
    };
    const entities = ["camera.front", "camera.paused", "camera.back"];
    if (grouped) entities.push("camera.missing");
    const cameraState = (entity_id: string) => ({
      entity_id,
      state: "idle",
      attributes: {},
    });
    const listeners = new Map<string, Set<(value: unknown) => void>>();
    const suspended = new Set([grouped ? "camera.missing" : "camera.paused"]);
    const states = Object.fromEntries(
      entities.map((id) => [id, cameraState(id)]),
    );
    const snapshot = (entity_id: string) => ({
      entity_id,
      available: entity_id in states,
      missing: !(entity_id in states),
      suspended: suspended.has(entity_id),
      provider: null,
      resume_at: null,
      supported: false,
    });
    const hass = {
      config: { components: ["camera_optics"] },
      states: { ...states },
      hassUrl: (path: string) => path,
      callWS: async () => undefined,
      callService: async () => undefined,
      connection: {
        subscribeMessage: async (
          callback: (value: unknown) => void,
          message: { type: string; entity_id: string },
        ) => {
          if (message.type !== "camera_optics/camera/runtime/subscribe")
            return () => undefined;
          const id = message.entity_id;
          const subscribers = listeners.get(id) ?? new Set();
          listeners.set(id, subscribers);
          subscribers.add(callback);
          callback(snapshot(id));
          return () => subscribers.delete(callback);
        },
      },
    };
    card.hass = hass;
    const publish = (id: string) => {
      for (const listener of listeners.get(id) ?? []) listener(snapshot(id));
    };
    card.addEventListener("test-restore-cameras", () => {
      states["camera.missing"] = cameraState("camera.missing");
      card.hass = { ...hass, states: { ...states } };
      suspended.clear();
      for (const id of ["camera.missing", "camera.paused"]) publish(id);
    });
    card.addEventListener("test-suspend-first-feed", () => {
      suspended.add("camera.paused");
      publish("camera.paused");
    });
    card.addEventListener("test-restore-second-feed", () => {
      suspended.delete("camera.missing");
      publish("camera.missing");
    });
    card.setConfig({
      type: "custom:camera-optics-card",
      slide_advance_time: 5,
      slide_transition: "none",
      cameras: [
        { entity_id: "camera.front" },
        grouped
          ? {
              entity_id: "camera.paused",
              title: "Group A/B",
              additional_camera: {
                entity_id: "camera.missing",
                layout: "side_by_side",
              },
            }
          : { entity_id: "camera.paused" },
        { entity_id: "camera.missing" },
        { entity_id: "camera.back" },
      ],
    });
  }, grouped);
  return card;
}

test("slideshow skips suspended and missing cameras and includes them again after recovery", async ({
  page,
}) => {
  const card = await installSlideshow(page);
  const camera = (id: string) =>
    card.locator(`wzc-camera-navigation button[data-value="camera.${id}"]`);
  const toggle = card.locator("wzc-activity-slideshow-toggle button");
  await expect(camera("front")).toHaveAttribute("aria-selected", "true");
  await page.clock.install();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  await page.clock.fastForward(5_100);
  await expect(camera("back")).toHaveAttribute("aria-selected", "true");
  await page.clock.fastForward(5_100);
  await expect(camera("front")).toHaveAttribute("aria-selected", "true");

  await camera("paused").click();
  await expect(camera("paused")).toHaveAttribute("aria-selected", "true");
  await camera("missing").click();
  await expect(camera("missing")).toHaveAttribute("aria-selected", "true");
  await page.clock.fastForward(5_100);
  await expect(camera("back")).toHaveAttribute("aria-selected", "true");

  await card.dispatchEvent("test-restore-cameras");
  await page.clock.fastForward(5_100);
  await expect(camera("front")).toHaveAttribute("aria-selected", "true");
  await page.clock.fastForward(5_100);
  await expect(camera("paused")).toHaveAttribute("aria-selected", "true");
  await page.clock.fastForward(5_100);
  await expect(camera("missing")).toHaveAttribute("aria-selected", "true");
});

test("slideshow includes a combined camera if either feed is eligible", async ({
  page,
}) => {
  const card = await installSlideshow(page, true);
  const group = card.getByRole("tab", { name: "Group A/B" });
  const front = card.getByRole("tab", { name: "Front" });
  const back = card.getByRole("tab", { name: "Back" });
  await expect(front).toHaveAttribute("aria-selected", "true");
  await page.clock.install();
  await card.locator("wzc-activity-slideshow-toggle button").click();
  const advance = () => page.clock.fastForward(5_100);

  await advance();
  await expect(group).toHaveAttribute("aria-selected", "true");
  await expect(
    card.locator(".swiper-slide-active wzc-camera-group-view .feed"),
  ).toHaveCount(2);
  await card.dispatchEvent("test-suspend-first-feed");
  await advance();
  await expect(back).toHaveAttribute("aria-selected", "true");
  await advance();
  await expect(front).toHaveAttribute("aria-selected", "true");
  await advance();
  await expect(back).toHaveAttribute("aria-selected", "true");

  await card.dispatchEvent("test-restore-second-feed");
  await advance();
  await expect(front).toHaveAttribute("aria-selected", "true");
  await advance();
  await expect(group).toHaveAttribute("aria-selected", "true");
});
