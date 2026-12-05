import type { RecordingHour } from "../../../api/recordings";
import type {
  RecordedMediaRequest,
  RecordedMediaProgress,
} from "../../../core/recorded-media";
/** Maps normalized availability onto the existing finite player contract. */
export function recordingRequest(
  hour: RecordingHour,
  entityId: string,
  cameraLabel: string,
  timestamp: number,
  id: string,
  onProgress?: (progress: RecordedMediaProgress) => void,
): RecordedMediaRequest {
  return {
    id,
    kind: "video",
    presentation: "recording",
    title: cameraLabel,
    sources: hour.playback_sources,
    preferredTransport: hour.preferred_transport,
    initialTimestamp: timestamp,
    onProgress,
    timeline: {
      entityId,
      camera: hour.camera,
      startTime: hour.timeline_start_time,
      endTime: hour.timeline_end_time,
      availableStartTime: hour.start_time,
      availableEndTime: hour.end_time,
      selectionStartTime: hour.selection_start_time,
      selectionEndTime: hour.selection_end_time,
      markers: [],
      selectionSpans: hour.selection_spans.map((item) => ({
        startTime: item.start_time,
        endTime: item.end_time,
      })),
      spans: hour.spans.map((item) => ({
        startTime: item.start_time,
        endTime: item.end_time,
        mediaOffset: item.media_offset,
      })),
    },
  };
}
