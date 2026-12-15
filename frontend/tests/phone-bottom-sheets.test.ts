import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/core/client-profile", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../src/core/client-profile")>();
  return {
    ...original,
    CLIENT_PROFILE: { ...original.CLIENT_PROFILE, isPhone: true },
  };
});

import {
  ACTIVITY_CALENDAR_TAG,
  ACTIVITY_FILTER_TAG,
  CAMERA_SUSPEND_DIALOG_TAG,
  EXPORT_FILTER_TAG,
  REVIEW_ANALYSIS_CLOSE_EVENT,
  REVIEW_ANALYSIS_DIALOG_TAG,
  REVIEW_TRACKING_DIALOG_TAG,
} from "../src/core/constants";
import "../src/stage/activity";
import "../src/stage/camera-presentation/suspend-dialog";
import "../src/stage/export-filter";
import "../src/stage/activity/review-collection/review-analysis-dialog";
import "../src/stage/activity/review-collection/review-tracking-dialog";
import type { ReviewAnalysisDialog } from "../src/stage/activity/review-collection/review-analysis-dialog";
import type { ReviewTrackingDialog } from "../src/stage/activity/review-collection/review-tracking-dialog";

describe("physical-phone bottom sheets", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("presents calendar and filters as modal sheets with close controls", async () => {
    for (const tag of [
      ACTIVITY_CALENDAR_TAG,
      ACTIVITY_FILTER_TAG,
      EXPORT_FILTER_TAG,
    ]) {
      const element = document.createElement(tag) as HTMLElement & {
        updateComplete: Promise<boolean>;
      };
      document.body.append(element);
      await element.updateComplete;
      element.shadowRoot
        ?.querySelector<HTMLButtonElement>("button[aria-haspopup='dialog']")
        ?.click();
      await element.updateComplete;

      const dialog = element.shadowRoot?.querySelector("dialog.popover");
      expect(dialog?.classList.contains("wzc-phone-bottom-sheet")).toBe(true);
      expect(dialog?.hasAttribute("open")).toBe(true);
      expect(dialog?.querySelector(".wzc-bottom-sheet-handle")).not.toBeNull();
      expect(
        dialog?.querySelector<HTMLButtonElement>('button[aria-label="Close"]'),
      ).not.toBeNull();

      element.remove();
    }
  });

  it("presents suspend, AI analysis, and tracking information as sheets", async () => {
    const suspend = document.createElement(CAMERA_SUSPEND_DIALOG_TAG);
    suspend.active = true;
    document.body.append(suspend);
    await suspend.updateComplete;

    const analysis = document.createElement(
      REVIEW_ANALYSIS_DIALOG_TAG,
    ) as ReviewAnalysisDialog;
    analysis.analysis = {
      concerns: [],
      description: "A person entered the driveway.",
      title: "Driveway activity",
    };
    document.body.append(analysis);
    await analysis.updateComplete;

    const tracking = document.createElement(
      REVIEW_TRACKING_DIALOG_TAG,
    ) as ReviewTrackingDialog;
    tracking.model = {
      cameraBadgeLabel: "Front",
      classification: "alert",
      endTime: 20,
      failed: false,
      loading: false,
      objectLabels: ["person"],
      startTime: 10,
      typeBadge: undefined,
    };
    document.body.append(tracking);
    await tracking.updateComplete;

    for (const element of [suspend, analysis, tracking]) {
      const dialog = element.shadowRoot?.querySelector("dialog");
      expect(dialog?.classList.contains("wzc-phone-bottom-sheet")).toBe(true);
      expect(dialog?.querySelector(".wzc-bottom-sheet-handle")).not.toBeNull();
      expect(dialog?.querySelector("button[aria-label]")).not.toBeNull();
    }

    const closed = vi.fn();
    analysis.addEventListener(REVIEW_ANALYSIS_CLOSE_EVENT, closed);
    analysis.shadowRoot
      ?.querySelector<HTMLButtonElement>(
        'button[aria-label="Close AI analysis"]',
      )
      ?.click();
    await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce());
  });
});
