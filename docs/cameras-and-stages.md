# Cameras and Stages

## Add or edit a camera

1. Edit the CameraOptics card and open **Camera Settings**.
2. Select **Add camera**, then choose a Home Assistant `camera` entity. For a
   camera already on the card, open **Edit Camera**.
3. Set an optional **Camera Name** and choose the live **Connection**.
4. Save the card in Home Assistant.

CameraOptics supports up to 12 camera entities in a card, including any second
lenses. Each entity can appear once in the card's camera list.

### Choose a live connection

| Connection | When to use it |
| --- | --- |
| **Home Assistant** | Start here for cameras that already play in Home Assistant. The card can use WebRTC and HLS. |
| **Frigate go2rtc** | Use this for a camera linked to a Frigate integration with a usable go2rtc stream. WebRTC is preferred and MSE is the default fallback. The editor also offers **HLS (testing)** as a fallback option. |

For **Frigate go2rtc**, leave **Live stream** on **Automatic (main stream)**
unless you want a specific stream for live viewing. Selecting a different
stream affects live video only. Reviews, recordings, snapshots, PTZ, and talk
continue to use the configured camera.

Frigate activity comes from the camera's provider. A Frigate camera can still
show Reviews and recordings when its live connection is set to **Home
Assistant**. [Reviews and recordings](reviews-and-recordings.md)

### Pair two lenses

Under **Edit Camera**, select **Add second lens** and choose another camera
entity. Pick **Side by Side** or **Stacked** for the combined view. Choose an
individual lens when you need that lens's own view or its available camera
actions.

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
