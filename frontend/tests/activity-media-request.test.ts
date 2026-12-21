import { describe, expect, it } from "vitest";
import { activityRecordedMediaRequest } from "../src/core/activity-media";
import { recordedMediaVariantRequest } from "../src/core/recorded-media";

it("preserves snapshot access while allowing a fresh download signature", () => {
  const path =
    "/api/camera_optics/activity-media/camera.hall/event-1/event-snapshot.jpg";
  const signed = `${path}?v=active&authSig=example`;
  const request = activityRecordedMediaRequest(
    {
      cameraLabel: "Hall",
      id: "activity",
      startTime: 100,
      snapshotUrl: signed,
      thumbnailUrl: null,
      playbackSources: [],
      preferredTransport: "file",
    },
    "snapshot",
    "review",
  )!;

  expect(request.sources[0].url).toBe(signed);
  expect(request.actions?.variants?.snapshot?.download?.path).toBe(
    `${path}?v=active`,
  );
});

for (const presentation of ["event", "review"] as const) {
  describe(`${presentation} recovery images`, () => {
    it("keeps the snapshot and thumbnail available through a snapshot-to-video switch", () => {
      const item = {
        cameraLabel: "Hall",
        id: "activity",
        startTime: 100,
        endTime: 120,
        snapshotUrl: "/snapshot.jpg",
        thumbnailUrl: "/thumbnail.webp",
        playbackSources: [
          {
            url: "/clip.mp4",
            transport: "file" as const,
            content_type: "video/mp4",
          },
        ],
        preferredTransport: "file" as const,
      };
      const snapshot = activityRecordedMediaRequest(
        item,
        "snapshot",
        presentation,
      )!;
      const video = recordedMediaVariantRequest(snapshot, "video")!;
      expect(video.kind).toBe("video");
      expect(video.sources).toEqual(item.playbackSources);
      expect(video.fallbackImageUrls).toEqual([
        "/snapshot.jpg",
        "/thumbnail.webp",
      ]);
    });
  });
}
