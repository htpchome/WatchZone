import { afterEach, describe, expect, it, vi } from "vitest";

import { ModuleStackNavigationContext } from "../src/stage/module-stack-navigation-context";
import type { ActivityStackNavigationComponent } from "../src/stage/components/activity-stack-navigation/activity-stack-navigation";
import "../src/stage/components/activity-stack-navigation/activity-stack-navigation";

describe("activity stack navigation", () => {
  afterEach(() => document.body.replaceChildren());

  it("selects only modules owned by the activity stack", async () => {
    const selected = vi.fn();
    const navigation = new ModuleStackNavigationContext(selected);
    const element = document.createElement(
      "wzc-activity-stack-navigation",
    ) as ActivityStackNavigationComponent;
    element.navigationContext = navigation;
    element.targetStackId = "activity-stack";
    document.body.append(element);
    navigation.publish("activity-stack", {
      activeId: "reviews",
      items: [
        {
          config: {},
          icon: "reviews",
          id: "reviews",
          labelKey: "navigation.reviews",
        },
        {
          config: {},
          icon: "movie",
          id: "recordings",
          labelKey: "navigation.recordings",
        },
      ],
    });

    await element.updateComplete;
    expect(element.shadowRoot?.querySelectorAll("button")).toHaveLength(2);
    element.shadowRoot?.querySelectorAll("button")[1]?.click();
    expect(selected).toHaveBeenCalledWith("activity-stack", "recordings");
  });
});
