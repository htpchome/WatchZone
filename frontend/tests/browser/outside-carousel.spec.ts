import { expect, test } from "@playwright/test";

test("outside carousel mirrors its frame, retains content and falls back inside when space disappears", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const source = "/src/ui/carousel-frame.ts";
    const themeSource = "/src/styles/theme-tokens.ts";
    await import(source);
    const { themeTokens } = await import(themeSource);
    const clip = document.createElement("div");
    clip.id = "anchor";
    clip.style.cssText =
      "position:relative;margin-left:380px;margin-top:40px;width:480px;height:320px;overflow:hidden;clip-path:inset(0 round 12px)";
    const frame = document.createElement(
      "wzc-carousel-frame",
    ) as HTMLElement & {
      placement: string;
      open: boolean;
      activeId: string;
      items: unknown[];
      handleVisible: boolean;
      label: string;
      openLabel: string;
      closeLabel: string;
    };
    frame.placement = "outside";
    frame.handleVisible = true;
    frame.label = "Activity";
    frame.openLabel = "Open activity";
    frame.closeLabel = "Close activity";
    frame.activeId = "reviews";
    frame.items = [
      { id: "reviews", label: "Reviews" },
      { id: "recordings", label: "Recordings" },
      { id: "exports", label: "Exports" },
    ];
    frame.style.cssText = "width:100%;height:100%;border-radius:12px";
    frame.addEventListener("wzc-carousel-frame-change", (event) => {
      const { open, id } = (event as CustomEvent).detail;
      frame.open = open;
      if (id) frame.activeId = id;
    });
    const content = document.createElement("div");
    content.id = "retained-content";
    content.style.cssText = "height:100%;background:#111;";
    const tile = document.createElement("button");
    tile.textContent = "Review tile";
    tile.style.cssText = "width:100%;height:60px;pointer-events:auto";
    tile.onclick = () => {
      Object.assign(window, { tileClicks: 1 });
    };
    content.append(tile);
    frame.append(content);
    clip.append(frame);
    document.body.replaceChildren(clip);
    const style = document.createElement("style");
    style.textContent = themeTokens.cssText;
    frame.shadowRoot!.append(style);
    Object.assign(window, { retainedContent: content, documentClicks: 0 });
    document.addEventListener("click", () => {
      (window as unknown as { documentClicks: number }).documentClicks++;
    });
  });
  const frame = page.locator("wzc-carousel-frame");
  await expect(frame).toHaveAttribute("outside", "");
  await expect(frame.locator(".frame")).toHaveAttribute("popover", "manual");
  await expect
    .poll(() =>
      frame.locator(".frame").evaluate((node) => node.matches(":popover-open")),
    )
    .toBe(true);
  const anchor = (await page.locator("#anchor").boundingBox())!;
  const closed = (await frame.locator(".handle").boundingBox())!;
  expect(closed.x).toBeCloseTo(anchor.x, 1);
  expect(closed.x + closed.width).toBeLessThan(anchor.x + anchor.width);
  await frame
    .getByRole("button", { name: "Open activity", exact: true })
    .click();
  const panel = (await frame.locator(".panel").boundingBox())!;
  expect(panel.x + panel.width).toBeCloseTo(anchor.x, 1);
  expect(panel.y).toBeCloseTo(anchor.y, 1);
  expect(panel.height).toBeCloseTo(anchor.height, 1);
  expect(
    await frame.locator(".panel").evaluate((node) => {
      const style = getComputedStyle(node);
      return [
        style.borderTopLeftRadius,
        style.borderTopRightRadius,
        style.borderBottomRightRadius,
        style.borderBottomLeftRadius,
      ];
    }),
  ).toEqual(["0px", "0px", "0px", "12px"]);
  const tab = (await frame
    .getByRole("tab", { name: "Reviews", exact: true })
    .boundingBox())!;
  expect(tab.x + tab.width).toBeCloseTo(panel.x, 1);
  expect(
    await frame
      .getByRole("tab", { name: "Reviews", exact: true })
      .evaluate((node) => getComputedStyle(node).transform),
  ).toBe("none");
  await frame.getByRole("button", { name: "Review tile", exact: true }).click();
  expect(
    await page.evaluate(
      () => (window as unknown as { tileClicks: number }).tileClicks,
    ),
  ).toBe(1);
  expect(
    await page.evaluate(
      () => (window as unknown as { documentClicks: number }).documentClicks,
    ),
  ).toBe(0);
  await frame.evaluate((node) => {
    node.style.setProperty("--wzc-carousel-frame-width", "24rem");
    window.dispatchEvent(new Event("resize"));
  });
  await expect(frame).not.toHaveAttribute("outside", "");
  await frame.evaluate((node) => {
    node.style.setProperty("--wzc-carousel-frame-width", "12rem");
    window.dispatchEvent(new Event("resize"));
  });
  await expect(frame).toHaveAttribute("outside", "");
  const rem = await page.evaluate(() =>
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
  );
  expect((await frame.locator(".panel").boundingBox())!.width).toBeCloseTo(
    12 * rem,
    1,
  );
  await frame.evaluate((node) => {
    node.style.setProperty("--wzc-carousel-frame-width", "calc(25% + 24px)");
    window.dispatchEvent(new Event("resize"));
  });
  await expect
    .poll(async () => (await frame.locator(".panel").boundingBox())!.width)
    .toBeCloseTo(anchor.width * 0.25 + 24, 1);
  await page.locator("#anchor").evaluate((node) => {
    (node as HTMLElement).style.width = "640px";
  });
  await expect
    .poll(async () => (await frame.locator(".panel").boundingBox())!.width)
    .toBeCloseTo(640 * 0.25 + 24, 1);
  await page.evaluate(() => {
    document.body.style.minHeight = "1800px";
    window.scrollTo(0, 60);
  });
  await expect
    .poll(async () =>
      Math.abs(
        (await frame.locator(".panel").boundingBox())!.y -
          (await page.locator("#anchor").boundingBox())!.y,
      ),
    )
    .toBeLessThan(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator("#anchor").evaluate((node) => {
    (node as HTMLElement).style.marginLeft = "40px";
    window.dispatchEvent(new Event("resize"));
  });
  await expect(frame).not.toHaveAttribute("outside", "");
  await expect
    .poll(() =>
      frame.locator(".frame").evaluate((node) => node.matches(":popover-open")),
    )
    .toBe(false);
  expect((await frame.locator(".panel").boundingBox())!.x).toBeCloseTo(
    (await page.locator("#anchor").boundingBox())!.x,
    1,
  );
  expect(
    await page
      .locator("#retained-content")
      .evaluate(
        (node) =>
          node ===
          (window as unknown as { retainedContent: Element }).retainedContent,
      ),
  ).toBe(true);
  await page.locator("#anchor").evaluate((node) => {
    (node as HTMLElement).style.marginLeft = "380px";
    window.dispatchEvent(new Event("resize"));
  });
  await expect(frame).toHaveAttribute("outside", "");
  await frame
    .getByRole("button", { name: "Close activity", exact: true })
    .click();
  await expect(frame.locator(".panel")).toBeHidden();
  expect(
    await page
      .locator("#retained-content")
      .evaluate(
        (node) =>
          node ===
          (window as unknown as { retainedContent: Element }).retainedContent,
      ),
  ).toBe(true);
  await frame.evaluate((node) => node.remove());
  expect(await page.locator("[popover]:popover-open").count()).toBe(0);
});
