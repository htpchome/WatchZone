import { afterEach, describe, expect, it } from "vitest";

import { BADGE_TAG } from "../src/core/constants";
import {
  badgeColorForLabel,
  distinctBadgeColorsForLabels,
  normalizeBadgeLabel,
  OBJECT_BADGE_COLORS,
} from "../src/ui/badge/colors";
import type { Badge } from "../src/ui/badge";
import "../src/ui/badge";

describe("badge system", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("renders a configurable pill badge through the centralized tag", async () => {
    const badge = document.createElement(BADGE_TAG) as Badge;
    badge.shape = "pill";
    badge.size = "medium";
    badge.variant = "warning";
    badge.textContent = "Person";
    document.body.append(badge);
    await badge.updateComplete;

    expect(badge.tagName.toLowerCase()).toBe(BADGE_TAG);
    expect(badge.getAttribute("shape")).toBe("pill");
    expect(badge.getAttribute("size")).toBe("medium");
    expect(badge.getAttribute("variant")).toBe("warning");
    expect(badge.shadowRoot?.querySelector(".badge slot")).not.toBeNull();
    expect(badge.textContent).toBe("Person");
  });

  it("keeps known and unknown object colors deterministic", () => {
    expect(OBJECT_BADGE_COLORS.person).toBe("blue");
    expect(badgeColorForLabel("On_demand")).toBe("orange");
    expect(badgeColorForLabel("ON DEMAND")).toBe("orange");
    expect(badgeColorForLabel("Person-Verified")).toBe("indigo");
    expect(badgeColorForLabel("CAT")).toBe("pink");
    expect(badgeColorForLabel("Northern Cardinal")).toBe("red");
    expect(normalizeBadgeLabel(" Front Door ")).toBe("front_door");
    expect(badgeColorForLabel("front door")).toBe(
      badgeColorForLabel("Front-Door"),
    );
  });

  it("keeps Northern Cardinal pinned red in contextual assignments", () => {
    expect(
      distinctBadgeColorsForLabels(["cat", "Northern Cardinal"], ["green"]),
    ).toEqual(["pink", "red"]);
  });

  it("keeps ordinary object labels out of the reserved alert color family", () => {
    expect(distinctBadgeColorsForLabels(["bird"], ["amber"])).not.toContain(
      "red",
    );
    expect(distinctBadgeColorsForLabels(["bird"], ["amber"])).not.toContain(
      "rose",
    );
  });

  it("avoids duplicate and neighboring badge colors within one presentation", () => {
    const colors = distinctBadgeColorsForLabels(
      ["person", "resident"],
      ["green"],
    );
    expect(new Set([...colors, "green"]).size).toBe(3);
    expect(colors[0]).toBe("blue");
    expect(["blue", "cyan", "indigo"]).not.toContain(colors[1]);
    expect(colors).not.toContain("emerald");
    expect(colors).not.toContain("green");
  });
});
