import { expect, test, type Page } from "@playwright/test";

async function install(page: Page, orientation: "vertical" | "horizontal") {
  await page.goto("/");
  await page.evaluate(async (orientation) => {
    const source = "/src/ui/paged-carousel.controller.ts";
    const frameSource = "/src/ui/carousel-frame.ts";
    const styleSource = "/src/ui/paged-carousel.styles.ts";
    const themeSource = "/src/styles/theme-tokens.ts";
    const [
      { PagedCarouselController },
      ,
      { pagedCarouselStyles },
      { themeTokens },
    ] = await Promise.all([
      import(source),
      import(frameSource),
      import(styleSource),
      import(themeSource),
    ]);
    class Collection extends HTMLElement {
      controllers = new Set<{
        hostUpdated?(): void;
        hostDisconnected?(): void;
      }>();
      updateComplete = Promise.resolve(true);
      addController(controller: {
        hostUpdated?(): void;
        hostDisconnected?(): void;
      }) {
        this.controllers.add(controller);
      }
      removeController(controller: {
        hostUpdated?(): void;
        hostDisconnected?(): void;
      }) {
        this.controllers.delete(controller);
      }
      requestUpdate() {
        queueMicrotask(() =>
          this.controllers.forEach((controller) => controller.hostUpdated?.()),
        );
      }
      constructor() {
        super();
        const root = this.attachShadow({ mode: "open" });
        const style = document.createElement("style");
        style.textContent =
          themeTokens.cssText +
          pagedCarouselStyles.cssText +
          `:host{display:block;height:100%;min-height:0} .scroller{height:100%;box-sizing:border-box} .track{display:flex;flex-direction:column;gap:8px} .card{height:96px;min-height:96px;flex-shrink:0;box-sizing:border-box;border:1px solid;padding:8px} button{height:44px}`;
        const viewport = document.createElement("div");
        viewport.className = "scroller";
        viewport.setPointerCapture = () => undefined;
        viewport.releasePointerCapture = () => undefined;
        const track = document.createElement("div");
        track.className = "track";
        for (let i = 0; i < 12; i++) {
          const item = document.createElement("article");
          item.className = "card";
          item.innerHTML = `<button class="tile-player">Thumbnail ${i + 1}</button><span>Caption ${i + 1}</span>`;
          track.append(item);
        }
        viewport.append(track);
        root.append(style, viewport);
        new PagedCarouselController(this, {
          viewport: () => viewport,
          itemSelector: ".card",
          enabled: () => true,
        });
      }
      connectedCallback() {
        this.requestUpdate();
      }
      disconnectedCallback() {
        this.controllers.forEach((controller) =>
          controller.hostDisconnected?.(),
        );
      }
    }
    customElements.define("test-carousel-collection", Collection);
    const frame = document.createElement(
      "wzc-carousel-frame",
    ) as HTMLElement & {
      open: boolean;
      orientation: string;
      label: string;
      previousLabel: string;
      nextLabel: string;
      closeLabel: string;
    };
    frame.id = "pager-fixture";
    frame.open = true;
    frame.orientation = orientation;
    frame.label = "Thumbnails";
    frame.previousLabel = "Previous page";
    frame.nextLabel = "Next page";
    frame.closeLabel = "Close thumbnails";
    frame.style.cssText =
      "position:fixed;inset:30px;max-width:760px;max-height:460px;z-index:20;--wzc-carousel-frame-width:220px;";
    const collection = document.createElement("test-carousel-collection");
    frame.append(collection);
    document.body.append(frame);
    const style = document.createElement("style");
    style.textContent = themeTokens.cssText;
    frame.shadowRoot!.append(style);
  }, orientation);
  const frame = page.locator("#pager-fixture");
  await expect(frame.locator(".page.next")).toBeEnabled();
  return frame;
}

for (const orientation of ["vertical", "horizontal"] as const) {
  test(`shared ${orientation} carousel pages from the partial item with buttons and wheel bursts`, async ({
    page,
  }) => {
    const frame = await install(page, orientation);
    const scroller = frame.locator(".scroller");
    const geometry = await scroller.evaluate((viewport, orientation) => {
      const items = [...viewport.querySelectorAll<HTMLElement>(".card")];
      const first = items[0]!.getBoundingClientRect();
      const second = items[1]!.getBoundingClientRect();
      const stride =
        orientation === "vertical"
          ? second.top - first.top
          : second.left - first.left;
      const extent =
        orientation === "vertical"
          ? viewport.clientHeight
          : viewport.clientWidth;
      return {
        stride,
        visible: Math.max(1, Math.floor((extent + 8) / stride)),
        extent,
      };
    }, orientation);
    expect(geometry.extent % geometry.stride).toBeGreaterThan(1);
    const position = () =>
      scroller.evaluate(
        (element, axis) =>
          axis === "vertical" ? element.scrollTop : element.scrollLeft,
        orientation,
      );
    await frame.locator(".page.next").click();
    await expect
      .poll(position)
      .toBeCloseTo(geometry.visible * geometry.stride, 0);
    await scroller.hover();
    await page.mouse.wheel(0, 100);
    await page.mouse.wheel(0, 100);
    await page.mouse.wheel(0, 100);
    await expect
      .poll(position)
      .toBeCloseTo(2 * geometry.visible * geometry.stride, 0);
    await frame.locator(".page.previous").click();
    await expect
      .poll(position)
      .toBeCloseTo(geometry.visible * geometry.stride, 0);
    await scroller.locator("button").nth(geometry.visible).focus();
    await page.keyboard.press("Home");
    await expect.poll(position).toBe(0);
    await expect(frame.locator(".page.previous")).toBeDisabled();
    await page.keyboard.press("End");
    await expect(frame.locator(".page.next")).toBeDisabled();
  });
  test(`shared ${orientation} carousel touch swipe and cancellation settle without opening a thumbnail`, async ({
    page,
  }) => {
    const frame = await install(page, orientation);
    const viewport = frame.locator(".scroller");
    await viewport.evaluate((element) => {
      Object.assign(window, { carouselClicks: 0 });
      element.addEventListener("click", () => {
        (window as typeof window & { carouselClicks: number }).carouselClicks++;
      });
    });
    const start = await viewport.evaluate((element, orientation) => {
      const first = element.querySelector(".card")!.getBoundingClientRect();
      const second = element
        .querySelectorAll(".card")[1]!
        .getBoundingClientRect();
      const stride =
        orientation === "vertical"
          ? second.top - first.top
          : second.left - first.left;
      const extent =
        orientation === "vertical" ? element.clientHeight : element.clientWidth;
      return Math.max(1, Math.floor((extent + 8) / stride)) * stride;
    }, orientation);
    const points =
      orientation === "vertical"
        ? { clientX: 30, clientY: 180 }
        : { clientX: 180, clientY: 30 };
    await viewport.dispatchEvent("pointerdown", {
      ...points,
      pointerId: 6,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
    });
    await viewport.dispatchEvent("pointermove", {
      clientX: 30,
      clientY: 30,
      pointerId: 6,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
    });
    // A real touch transfers implicit capture from the thumbnail to the viewport.
    await viewport
      .locator(".tile-player")
      .first()
      .dispatchEvent("lostpointercapture", {
        pointerId: 6,
        pointerType: "touch",
        bubbles: true,
      });
    await viewport.dispatchEvent("pointerup", {
      clientX: 30,
      clientY: 30,
      pointerId: 6,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
    });
    await viewport.dispatchEvent("click", { detail: 1 });
    const position = () =>
      viewport.evaluate(
        (element, orientation) =>
          orientation === "vertical" ? element.scrollTop : element.scrollLeft,
        orientation,
      );
    await expect.poll(position).toBeCloseTo(start, 0);
    expect(
      await page.evaluate(
        () =>
          (window as typeof window & { carouselClicks: number }).carouselClicks,
      ),
    ).toBe(0);
    await viewport.dispatchEvent("pointerdown", {
      ...points,
      pointerId: 7,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
    });
    await viewport.dispatchEvent("pointermove", {
      clientX: 30,
      clientY: 30,
      pointerId: 7,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
    });
    await viewport.dispatchEvent("pointercancel", {
      clientX: 30,
      clientY: 30,
      pointerId: 7,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
    });
    await expect.poll(position).toBeCloseTo(start, 0);
  });
}
