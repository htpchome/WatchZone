import { expect, test } from "@playwright/test";

for (const layout of ["stacked", "side_by_side"] as const) {
  test(`fade leaves only the selected ${layout} camera visible`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("camera-optics-card"));
    await page
      .locator("camera-optics-card")
      .evaluate((element, groupLayout) => {
        (
          element as HTMLElement & { setConfig(config: unknown): void }
        ).setConfig({
          type: "custom:camera-optics-card",
          slide_transition: "fade",
          cameras: [
            { entity_id: "camera.hall", title: "Hall" },
            {
              entity_id: "camera.porch",
              title: "Group",
              additional_camera: {
                entity_id: "camera.driveway",
                layout: groupLayout,
              },
            },
            { entity_id: "camera.driveway", title: "Driveway" },
            { entity_id: "camera.deck", title: "Deck" },
          ],
        });
      }, layout);
    const carousel = page.locator("wzc-camera .camera-carousel");
    await expect(carousel).toHaveClass(/swiper-fade/);
    for (const [camera, opacities] of [
      ["camera.porch", [0, 1, 0]],
      ["camera.deck", [0, 0, 1]],
      ["camera.hall", [1, 0, 0]],
      ["camera.porch", [0, 1, 0]],
    ] as const) {
      await page
        .locator(`wzc-camera-navigation button[data-value="${camera}"]`)
        .click();
      await expect(carousel).not.toHaveClass(/camera-carousel-transitioning/);
      await expect
        .poll(() =>
          carousel
            .locator(".swiper-slide")
            .evaluateAll((slides) =>
              slides.map((slide) => Number(getComputedStyle(slide).opacity)),
            ),
        )
        .toEqual(opacities);
    }
  });
}

test("fade settles from finger progress without starting an animation during drag", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.locator("camera-optics-card").evaluate((element) => {
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig({
      type: "custom:camera-optics-card",
      slide_transition: "fade",
      cameras: [{ entity_id: "camera.front" }, { entity_id: "camera.back" }],
    });
  });
  const carousel = page.locator("wzc-camera .camera-carousel");
  await expect(carousel).toHaveClass(/swiper-fade/);
  const result = await carousel.evaluate(async (element) => {
    const swiper = (
      element as HTMLElement & {
        swiper: {
          activeIndex: number;
          width: number;
          slides: HTMLElement[];
          touches: { diff: number };
          swipeDirection: string;
          emit(event: string, instance: unknown): void;
          setTranslate(value: number): void;
          updateActiveIndex(): void;
          slideTo(index: number, speed: number): void;
        };
      }
    ).swiper;
    swiper.emit("touchStart", swiper);
    swiper.emit("sliderFirstMove", swiper);
    swiper.touches.diff = -swiper.width * 0.65;
    swiper.swipeDirection = "next";
    swiper.setTranslate(-swiper.width * 0.65);
    swiper.updateActiveIndex();
    const during = swiper.slides.map((slide) =>
      Number(getComputedStyle(slide).opacity),
    );
    const draggingAnimations = swiper.slides.flatMap((slide) =>
      slide.getAnimations(),
    ).length;
    swiper.emit("touchEnd", swiper);
    swiper.slideTo(1, 0);
    await Promise.resolve();
    const settling = swiper.slides.flatMap((slide) =>
      slide.getAnimations().map((animation) => ({
        duration: animation.effect?.getTiming().duration,
        frames: (animation.effect as KeyframeEffect)
          .getKeyframes()
          .map((frame) => Number(frame.opacity)),
      })),
    );
    return { during, draggingAnimations, settling, active: swiper.activeIndex };
  });
  expect(result.active).toBe(1);
  expect(result.draggingAnimations).toBe(0);
  expect(result.during[0]).toBeCloseTo(0.35);
  expect(result.during[1]).toBeCloseTo(0.65);
  expect(result.settling).toHaveLength(2);
  for (const animation of result.settling)
    expect(Number(animation.duration)).toBeCloseTo(105);
  expect(result.settling[0].frames).toEqual([result.during[0], 0]);
  expect(result.settling[1].frames).toEqual([result.during[1], 1]);
  await expect(carousel).not.toHaveClass(/camera-carousel-transitioning/);
});
