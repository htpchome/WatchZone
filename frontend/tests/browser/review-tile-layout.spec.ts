import { expect, test, type Page } from "@playwright/test";
import type {
  ActivityListItem,
  ActivityListPresentation,
} from "../../src/ui/activity-list";
import { installRecordings } from "./recording-history-fixture";

test("Panel view keeps Review thumbnails at 16:9 with Home Assistant's unitless border", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1330, height: 1000 });
  await installRecordings(page, { dark: false, reviewCount: 4 });
  await page
    .getByRole("navigation", { name: "Activity modules", exact: true })
    .getByRole("button", { name: "Reviews", exact: true })
    .click();
  const card = page.locator("camera-optics-card");
  const tile = page.locator("wzc-reviews .tile").first();
  await expect(tile).toBeVisible();
  await card.evaluate((element) => {
    const panel = document.createElement("hui-panel-view");
    panel.style.display = "block";
    document.body.append(panel);
    panel.append(element);
    element.style.setProperty("--ha-card-border-width", "0");
  });

  for (const width of [1280, 245]) {
    await card.evaluate((element, width) => {
      element.parentElement!.style.width = `${width}px`;
    }, width);
    for (const border of ["0", "thin"]) {
      await card.evaluate((element, border) => {
        element.style.setProperty("--ha-card-border-width", border);
      }, border);
      await expect
        .poll(async () => {
          const thumbnail = (await tile
            .locator(".thumbnail-wrap")
            .boundingBox())!;
          return thumbnail.width / thumbnail.height;
        })
        .toBeCloseTo(16 / 9, 2);
      const thumbnail = (await tile.locator(".thumbnail-wrap").boundingBox())!;
      const footer = (await tile.locator(".review-footer").boundingBox())!;
      expect(footer.x).toBeGreaterThanOrEqual(
        thumbnail.x + thumbnail.width - 1,
      );
      expect(footer.x - thumbnail.x - thumbnail.width).toBeLessThan(12);
      if (width > 480) {
        const row = (await tile.boundingBox())!;
        const actions = (await tile.locator(".actions").boundingBox())!;
        expect(row.x + row.width - actions.x - actions.width).toBeLessThan(20);
      }
    }
  }
});

async function mountActivity(
  page: Page,
  width: number,
  presentation: ActivityListPresentation,
  border: number,
) {
  await page.setViewportSize({ width: width + 32, height: 700 });
  await page.route("**/review-tile-still.svg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#567"/></svg>',
    }),
  );
  await page.goto("/");
  await page.waitForFunction(() => !!customElements.get("camera-optics-card"));
  await page.evaluate(
    async ({ width, presentation, border }) => {
      const activityPath = "/src/ui/activity-list/index.ts";
      const tokensPath = "/src/styles/theme-tokens.ts";
      const constantsPath = "/src/core/constants.ts";
      await import(activityPath);
      const { themeTokens } = await import(tokensPath);
      const { ACTIVITY_LIST_INTENT_EVENT } = await import(constantsPath);
      const host = document.createElement("div");
      const root = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent =
        themeTokens.cssText +
        `:host{display:block;inline-size:${width}px;block-size:430px;font:16px Arial;--wzc-event-tile-border-width:${border}px;--wzc-activity-list-min-block-size:0px;--wzc-activity-list-max-block-size:none;}`;
      const list = document.createElement(
        "wzc-activity-list",
      ) as HTMLElement & {
        listKey: string;
        reviewTiles: boolean;
        presentation: ActivityListPresentation;
        items: readonly ActivityListItem[];
      };
      list.id = "review-sizing-list";
      list.listKey = "reviews.list";
      list.reviewTiles = true;
      list.presentation = presentation;
      list.items = Array.from({ length: 50 }, (_, index) => ({
        id: `item-${index}`,
        revision: "1",
        cameraLabel: "Front porch",
        cameraBadgeLabel: "Front porch",
        classification: "alert",
        thumbnailOutline: "alert",
        clipUrl: "/recording.mp4",
        downloadUrl: "/recording.mp4",
        snapshotUrl: "/review-tile-still.svg",
        thumbnailUrl: "/review-tile-still.svg",
        endTime: 1796486400 - index * 60 + 30,
        startTime: 1796486400 - index * 60,
        objectLabels: [
          "person",
          "Resident",
          "DeliveryDriver",
          "car",
          "dog",
          "cat",
        ],
        playbackSources: [],
        playable: true,
        preferredTransport: "hls",
        reviewed: false,
        trackingAvailable: true,
        exportable: true,
        zones: ["on_front_porch"],
        analysisTitle: "Package delivered",
        analysisDescription: "A package was delivered at the front porch",
        typeBadge: { label: "Alert", variant: "alert" },
      }));
      const intents: string[] = [];
      list.addEventListener(ACTIVITY_LIST_INTENT_EVENT, (event) =>
        intents.push((event as CustomEvent<{ kind: string }>).detail.kind),
      );
      Object.assign(window, {
        reviewLayoutFixture: { items: list.items, intents },
      });
      root.append(style, list);
      document.body.replaceChildren(host);
    },
    { width, presentation, border },
  );
  const list = page.locator("#review-sizing-list");
  await expect(list.locator('[data-activity-id="item-0"]')).toBeVisible();
  return list;
}

test("a newly pushed in-progress Review remains visible at the top", async ({
  page,
}) => {
  const list = await mountActivity(page, 600, "standard", 1);
  await expect(list.locator(".scroller")).toHaveJSProperty("scrollTop", 0);
  await list.evaluate(async (element) => {
    const activity = element as HTMLElement & {
      items: readonly ActivityListItem[];
      updateComplete: Promise<boolean>;
    };
    const first = activity.items[0]!;
    activity.items = [
      {
        ...first,
        id: "new-recording-review",
        revision: "push:new:alert:draft",
        startTime: first.startTime + 60,
        endTime: null,
        inProgress: true,
        objectLabels: ["on_demand"],
        playbackSources: [],
        clipUrl: null,
        snapshotUrl: null,
      },
      ...activity.items,
    ];
    await activity.updateComplete;
  });
  const draft = list.locator('[data-activity-id="new-recording-review"]');
  await expect(draft).toBeVisible();
  await expect(list.locator(".scroller")).toHaveJSProperty("scrollTop", 0);
  await expect(draft.locator(".in-progress")).toBeVisible();
});

for (const scenario of [
  { width: 1100, presentation: "standard", border: 0 },
  { width: 600, presentation: "standard", border: 1 },
  { width: 481, presentation: "standard", border: 1 },
  { width: 350, presentation: "standard", border: 1 },
  { width: 390, presentation: "standard", border: 1 },
  { width: 319, presentation: "standard", border: 1 },
  { width: 390, presentation: "compact", border: 1 },
  { width: 1100, presentation: "compact-dense", border: 1 },
  { width: 319, presentation: "compact-dense", border: 1 },
] as const)
  test(`Review dimensions and metadata remain bounded in ${scenario.presentation} at ${scenario.width}px`, async ({
    page,
    browserName,
  }) => {
    const list = await mountActivity(
      page,
      scenario.width,
      scenario.presentation,
      scenario.border,
    );
    const tile = list.locator('[data-activity-id="item-0"]');
    const dense = scenario.presentation === "compact-dense";
    if (!dense && scenario.width > 600) {
      await expect(tile.locator(".analysis-title span")).toBeVisible();
      await expect(tile.locator(".analysis-title span")).toHaveText(
        "Package delivered",
      );
      expect(
        (await tile.locator(".analysis-title").boundingBox())!.width,
      ).toBeGreaterThan(44);
    } else {
      await expect(tile.locator(".analysis-title span")).toBeHidden();
    }
    const expectedHeight = (dense ? 5.4 : 6.3) * 16;
    const box = (await tile.boundingBox())!;
    expect(box.height).toBeCloseTo(expectedHeight, 1);
    const thumbnail = (await tile.locator(".thumbnail-wrap").boundingBox())!;
    if (browserName === "chromium")
      await page.screenshot({
        path: `/tmp/reviews162-${scenario.presentation}-${scenario.width}.png`,
      });
    if (dense) expect(thumbnail.width).toBeCloseTo(9.6 * 16, 1);
    else expect(thumbnail.width / thumbnail.height).toBeCloseTo(16 / 9, 2);
    if (dense) {
      await expect(tile.locator(".timestamp")).toHaveCount(0);
      const rows = tile.locator(".details > .metadata:not(.zone)");
      await expect(rows).toHaveCount(2);
      expect((await rows.nth(1).boundingBox())!.y).toBeGreaterThan(
        (await rows.first().boundingBox())!.y,
      );
    } else {
      await expect(tile.locator(".timestamp .metadata-icon")).toHaveCount(2);
      const time = (await tile.locator(".timestamp-time").boundingBox())!;
      const date = (await tile.locator(".timestamp-date").boundingBox())!;
      expect(time.width).toBeGreaterThan(0);
      expect(date.width).toBeGreaterThan(0);
      expect(date.y).toBeGreaterThanOrEqual(time.y + time.height);
      expect(date.x).toBeCloseTo(time.x, 0);
      const badges = tile.locator(".badges");
      await expect(badges).toHaveCSS("padding-top", "4px");
      const zone = (await tile.locator(".metadata.zone").boundingBox())!;
      const footer = (await tile.locator(".review-footer").boundingBox())!;
      expect(zone.y + zone.height).toBeLessThanOrEqual(footer.y + 1);
      expect(date.x + date.width).toBeLessThanOrEqual(box.x + box.width + 1);

      const timestampText = await tile
        .locator(
          ".timestamp-time > span:last-child, .timestamp-date > span:last-child",
        )
        .evaluateAll((elements) =>
          elements.map((element) => ({
            text: element.textContent,
            scroll: element.scrollWidth,
            client: element.clientWidth,
          })),
        );
      expect(timestampText).toHaveLength(2);
      for (const value of timestampText)
        expect(
          value.scroll,
          `Full timestamp text remains readable: ${value.text}`,
        ).toBeLessThanOrEqual(value.client + 1);
    }
    if (!dense) {
      await expect(tile.locator(".review-footer .review-state")).toHaveCount(1);
      const centers = await tile
        .locator(".review-footer button")
        .evaluateAll((controls) =>
          controls.map((control) => {
            const box = control.getBoundingClientRect();
            return box.top + box.height / 2;
          }),
        );
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(
        1,
      );
      const footer = (await tile.locator(".review-footer").boundingBox())!;
      expect(box.y + box.height - footer.y - footer.height).toBeLessThanOrEqual(
        4,
      );
    } else {
      await expect(tile.locator(".review-footer")).toHaveCount(0);
    }
    const content = await tile.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const details = element.querySelector<HTMLElement>(".details")!;
      const badgeLane = element.querySelector<HTMLElement>(".badges")!;
      const lane = badgeLane.getBoundingClientRect();
      const badges = [
        ...badgeLane.querySelectorAll<HTMLElement>("wzc-badge"),
      ].filter(
        (badge) => !badge.hidden && getComputedStyle(badge).display !== "none",
      );
      const zone = element.querySelector<HTMLElement>(".zone")!;
      return {
        overflow: element.scrollWidth - element.clientWidth,
        detailsBottom: details.getBoundingClientRect().bottom,
        bottom: box.bottom,
        badgesFit: badges.every((badge) => {
          const b = badge.getBoundingClientRect();
          return b.right <= lane.right + 1 && b.bottom <= lane.bottom + 1;
        }),
        badgeCount: badges.length,
        zoneDisplay: getComputedStyle(zone).display,
        actionsDisplay: getComputedStyle(element.querySelector(".actions")!)
          .display,
      };
    });
    expect(content.overflow).toBeLessThanOrEqual(1);
    expect(content.detailsBottom).toBeLessThanOrEqual(content.bottom + 1);
    expect(content.badgesFit).toBe(true);
    expect(content.badgeCount).toBeGreaterThan(0);
    expect(content.zoneDisplay === "none").toBe(dense);
    expect(content.actionsDisplay === "none").toBe(
      dense || scenario.presentation === "compact" || scenario.width <= 480,
    );
    if (content.actionsDisplay !== "none") {
      const actions = tile.locator(".actions .wzc-activity-action");
      await expect(actions).toHaveCount(3);
      const infoHitTop = await tile.locator(".review-info").evaluate((info) => {
        const box = info.getBoundingClientRect();
        const hitSize = parseFloat(
          getComputedStyle(info, "::before").minBlockSize,
        );
        return box.top + (box.height - hitSize) / 2;
      });
      for (const action of await actions.all()) {
        const bounds = (await action.boundingBox())!;
        expect(bounds.width).toBeCloseTo(44, 0);
        expect(bounds.height).toBeCloseTo(44, 0);
        expect(bounds.y).toBeGreaterThanOrEqual(box.y);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(box.x + box.width);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(infoHitTop);
      }
    }
    for (const selector of [
      ".review-state",
      ".review-info",
      ".analysis-title",
    ]) {
      const target = tile.locator(selector);
      const hit = await target.evaluate((element) => {
        const style = getComputedStyle(element, "::before");
        return {
          height: parseFloat(style.minBlockSize),
          width: parseFloat(style.minInlineSize),
        };
      });
      expect(hit.height).toBeGreaterThanOrEqual(44);
      if (selector !== ".analysis-title")
        expect(hit.width).toBeGreaterThanOrEqual(44);
    }
    if (!dense && scenario.width <= 390) {
      const hitboxes = await tile.evaluate((element) =>
        [".review-state", ".review-info", ".analysis-title"].map((selector) => {
          const target = element.querySelector<HTMLElement>(selector)!;
          const box = target.getBoundingClientRect();
          const style = getComputedStyle(target, "::before");
          const width = Math.max(
            box.width,
            parseFloat(style.minInlineSize) || 0,
          );
          const height = Math.max(
            box.height,
            parseFloat(style.minBlockSize) || 0,
          );
          return {
            selector,
            left: box.x + box.width / 2 - width / 2,
            right: box.x + box.width / 2 + width / 2,
            top: box.y + box.height / 2 - height / 2,
            bottom: box.y + box.height / 2 + height / 2,
          };
        }),
      );
      for (let first = 0; first < hitboxes.length; first++)
        for (let second = first + 1; second < hitboxes.length; second++) {
          const a = hitboxes[first],
            b = hitboxes[second];
          const overlapX =
            Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY =
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          expect(
            overlapX <= 1 || overlapY <= 1,
            `Independent touch targets ${JSON.stringify([a, b])}`,
          ).toBe(true);
        }
    }
    await tile.locator(".review-state").click();
    await tile.locator(".review-info").click();
    await tile.locator(".analysis-title").click();
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { reviewLayoutFixture: { intents: string[] } })
            .reviewLayoutFixture.intents,
      ),
    ).toEqual(["toggle_reviewed", "open_tracking", "open_analysis"]);
    expect((await tile.boundingBox())!.height).toBeCloseTo(expectedHeight, 1);
    await list.locator(".scroller").evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    const last = list.locator('[data-activity-id="item-49"]');
    await expect(last).toBeVisible();
    await expect(list.locator(".tile")).not.toHaveCount(50);
    const lastBox = (await last.boundingBox())!;
    const scrollBox = (await list.locator(".scroller").boundingBox())!;
    expect(lastBox.y).toBeGreaterThanOrEqual(scrollBox.y - 1);
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(
      scrollBox.y + scrollBox.height + 1,
    );
    await list.evaluate((element) => {
      const list = element as HTMLElement & {
        listKey: string;
        reviewTiles: boolean;
        items: readonly ActivityListItem[];
      };
      list.listKey = "events.list";
      list.reviewTiles = false;
      list.items = (
        window as unknown as {
          reviewLayoutFixture: { items: readonly ActivityListItem[] };
        }
      ).reviewLayoutFixture.items.map((item) => ({
        ...item,
        reviewed: undefined,
      }));
      element.shadowRoot!.querySelector(".scroller")!.scrollTop = 0;
    });
    const event = list.locator(".tile").first();
    await expect(event.locator(".timestamp")).toHaveCount(0);
    await expect
      .poll(async () => (await event.boundingBox())?.height ?? 0)
      .toBeCloseTo((dense ? 5.4 : 7.2) * 16, 1);
    expect(
      (await event.locator(".thumbnail-wrap").boundingBox())!.width,
    ).toBeCloseTo((dense ? 9.6 : 12.8) * 16, 1);
  });

test("Review status fitting restores labels after resizing, status and locale changes without oscillation", async ({
  page,
  browserName,
}) => {
  const list = await mountActivity(page, 350, "standard", 1);
  const tile = list.locator('[data-activity-id="item-0"]');
  const state = tile.locator(".review-state");
  const label = state.locator(".review-state-label");
  if (browserName === "chromium") await expect(state).toHaveClass(/icon-only/);
  const resize = async (width: number) => {
    await page.setViewportSize({ width: width + 32, height: 700 });
    await list.evaluate((element, width) => {
      (
        (element.getRootNode() as ShadowRoot).host as HTMLElement
      ).style.inlineSize = `${width}px`;
    }, width);
  };
  await resize(390);
  await expect(state).not.toHaveClass(/icon-only/);
  await expect(label).not.toHaveCSS("display", "none");
  await resize(1100);
  await expect(state).not.toHaveClass(/icon-only/);
  await resize(350);
  await list.evaluate(async (element) => {
    const path = "/src/core/localization.ts";
    const { englishLocalize } = await import(path);
    const list = element as HTMLElement & {
      localize: (key: string, values?: Record<string, unknown>) => string;
      locale: { language: string; time_format: string };
    };
    list.locale = { language: "de-DE", time_format: "24" };
    list.localize = (key, values) =>
      key === "reviews.not_reviewed"
        ? "Not yet reviewed by a person"
        : englishLocalize(key, values);
  });
  await expect(state).toHaveClass(/icon-only/);
  const stable = await state.evaluate(async (element) => {
    const states: boolean[] = [];
    for (let frame = 0; frame < 8; frame++) {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      states.push(element.classList.contains("icon-only"));
    }
    return states;
  });
  expect(stable).toEqual(Array(8).fill(true));
  await list.evaluate((element) => {
    const list = element as HTMLElement & {
      items: readonly ActivityListItem[];
    };
    list.items = list.items.map((item) => ({ ...item, reviewed: true }));
  });
  await expect(state).not.toHaveClass(/icon-only/);
  await expect(label).not.toHaveCSS("display", "none");
  await list.evaluate((element) => {
    const list = element as HTMLElement & {
      items: readonly ActivityListItem[];
    };
    list.items = list.items.map((item) => ({ ...item, reviewed: false }));
  });
  await expect(state).toHaveClass(/icon-only/);
});
