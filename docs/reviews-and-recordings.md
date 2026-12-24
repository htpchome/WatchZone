# Reviews and recordings

For the built-in Full Stage, select a camera and use the **Reviews** or
**Recordings** tab. The Camera Only activity carousel includes Reviews and
hourly recordings when enabled. Use Full Stage to access Timeline, Details,
and Events. Available footage and controls depend on the camera's provider.

## Recorded media folders

CameraOptics can discover the archive for cameras added through Home Assistant's
Reolink integration. To choose folders manually, open **CameraOptics →
Configure → Recorded Media Folders** and select the camera.

Assign **Low resolution**, **High resolution**, or both. A single folder plays
directly at that quality. With both assigned, the viewer can switch quality
when a matching clip is available. Clear both fields and save to restore
automatic discovery. The setting applies to every CameraOptics card using
that camera.

Choose the camera's own storage or **Browse My media** to use copied Reolink
MP4 files. Keep their original filenames so CameraOptics can read the capture
time and event type. Place the files directly in the selected folder or in
one level of date folders named `YYYY-MM-DD`. Event clips appear in
**Reviews** and scheduled clips appear in **Recordings**.

## Reviews

1. Select the camera you want to inspect.
2. Open **Reviews**. Use the calendar to choose a day or the activity filter to
   narrow the list by criteria such as classification, objects, zones, or
   reviewed status.
3. Select a tile to open the clip. Use the tile's snapshot action to view a
   still when one is available.

Opening a completed clip marks it as reviewed if you have permission. You can
change the state using the tile's **Reviewed** or **Not reviewed** control.
Tracking details and AI analysis appear when the provider supplies them.

A Review marked **In progress** may show a preview or still while footage is
being finalized. Open the tile again when the recording is available.

## Recordings

| View | Use it to |
| --- | --- |
| **Hourly** | Open available footage within a clock hour. The scrubber shows the hour and marks gaps where footage is unavailable. |
| **Timeline** | Scrub to a point in time and play it in the main camera view. Select **Live** (the eye button) to return to live video. |
| **Details** | Browse Reviews for the selected day and open video with the associated tracking details. |
| **Events** | Browse and play individual events for the selected day. |

Use the calendar or the previous and next day controls to find retained
recordings. The **Days of Reviews to Display** setting controls the activity
list's history window. Frigate's recording retention determines which footage
you can find in Recordings.

## Play, seek, and save footage

The standard recording viewer opens muted. Use its playback controls to seek
or enable audio. In Timeline, use the timeline rail to seek. On supported
clients, the viewer's **More** menu exposes additional playback options.

For a clip you want to keep beyond normal recording retention, use **Export
review** on a Review or select a specific time range in an hourly recording.
[Exports and Cases](exports-and-cases.md)
