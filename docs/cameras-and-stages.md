# Stages and Preview

Add and configure the cameras you want on the card before choosing a Stage.
[Cameras](cameras/index.md)

## Pick a Stage type

Open **Stage Management → Stage Type** in the card editor.

| Stage | What you get |
| --- | --- |
| **Full Stage** | Live camera, navigation, and activity modules such as Reviews, Recordings, and Exports. The built-in Full Stage also provides Preview for browsing multiple cameras. |
| **Camera Only** | A camera-focused layout with full live controls. Its configuration can show the Reviews, Recordings, and Exports carousel and an optional **Latest Ribbon**. |
| **Minimal Camera** | A single-camera view with a small set of controls. It uses the first configured camera, or the main lens if that camera is an A/B pair. |

### Use Preview

Open the **Preview** Stage to see cameras together, then select a camera tile
to focus on it. In the card editor, **Preview Page → Camera Live** controls
when tiles start live video. The default is **With Alert**. Choose **Always**
if you want live video even when there is no activity. **Snapshot Update
Frequency** controls how often snapshot tiles refresh.

To organize Preview cameras into shared collections, an administrator can add
groups under **Settings → Devices & services → CameraOptics → Configure →
Camera Groups**. In the card editor, choose which groups this card offers under
**Preview Page → Camera Groups**. A group filters cameras already configured
on the card.

### Use the Summary Page

Select **Summary Page** at the top of Preview to see grouped Frigate activity
for the cameras currently shown there. The page starts on today in your
Home Assistant time zone. Use the day arrows to browse earlier days or
**Today** to jump back.

Each review gets one timeline bubble and one row, even if it contains several
detections. Select a bubble or row to highlight the corresponding entry. The
page loads event times and labels without requesting thumbnails or playback.
Use **Camera Preview** to return to the grid.
