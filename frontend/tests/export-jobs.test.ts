import { describe, expect, it, vi } from "vitest";

import type { HomeAssistantApi } from "../src/core/home-assistant";
import {
  startExportJob,
  subscribeExportJobs,
  type ExportJob,
} from "../src/features/exports";

describe("export job workflow", () => {
  it("publishes failure when provider creation is rejected", async () => {
    const api = {
      callWS: vi.fn().mockRejectedValue(new Error("export rejected")),
      identity: {},
    } as unknown as HomeAssistantApi;
    let jobs: readonly ExportJob[] = [];
    const unsubscribe = subscribeExportJobs(api, (next) => {
      jobs = next;
    });

    startExportJob(api, {
      camera: "Front",
      name: "Visitor",
      range: { entity_id: "camera.front", start_time: 100, end_time: 120 },
      sourceId: "review-1",
    });

    await vi.waitFor(() => expect(jobs[0]?.status).toBe("failed"));
    unsubscribe();
  });

  it("falls back to library reconciliation when native job status is unavailable", async () => {
    const item = {
      camera: "front",
      case_id: null,
      case_scope_id: null,
      created_time: 120,
      download_path: "/download",
      entity_id: "camera.front",
      id: "export-1",
      in_progress: false,
      name: "Visitor",
      revision: "one",
      thumbnail_path: null,
      video_path: "/video",
    };
    const api = {
      callWS: vi.fn(async (message: { type: string }) => {
        if (message.type === "camera_optics/exports/create") {
          return { export_id: item.id };
        }
        if (message.type === "camera_optics/exports/job_status") {
          throw new Error("unknown command");
        }
        return { items: [item] };
      }),
      identity: {},
    } as unknown as HomeAssistantApi;
    let jobs: readonly ExportJob[] = [];
    const unsubscribe = subscribeExportJobs(api, (next) => {
      jobs = next;
    });

    startExportJob(api, {
      camera: "Front",
      name: "Visitor",
      range: { entity_id: "camera.front", start_time: 100, end_time: 120 },
      sourceId: "review-1",
    });

    await vi.waitFor(() => expect(jobs[0]?.status).toBe("success"));
    expect(jobs[0]?.completedItem).toEqual(item);
    unsubscribe();
  });
});
