# Connections and providers

The camera's **provider** supplies its capabilities and activity data. The
**Connection** setting chooses how CameraOptics plays live video. For example,
a camera associated with Frigate can show its Frigate Reviews and recordings
while using **Home Assistant** for live playback.

## Choose the live connection

Open **Camera Settings → Edit Camera → Connection Source**.

| Connection | Live playback | Settings |
| --- | --- | --- |
| **Home Assistant** | Uses the live sources available through Home Assistant, including WebRTC and HLS. | **Low-Latency HLS** reduces delay when supported by the stream. |
| **Frigate go2rtc** | Uses the configured Frigate instance and prefers WebRTC. | **Fallback transport** selects **MSE (default)** or **HLS (testing)**. HLS exposes **Low-Latency HLS**. **Live stream** selects a named stream when available. |

The badge on the live view shows the transport currently playing. A badge
such as **MSE** describes live playback. The camera's provider still determines
which activity and hardware controls appear.

## Select a substream

For **Frigate go2rtc**, leave **Live stream** on **Automatic (main stream)** to
use the default feed. To use a lower-bandwidth feed for live viewing, select
its name from **Live stream**. The choices come from the camera's Frigate
configuration. Create the go2rtc stream and add it to the camera's
`live.streams` mapping in Frigate before selecting it here. For example,
`Sub Stream: hall_sub` shows **Sub Stream** in the picker.

While viewing a camera, click or tap its live source label (such as **WebRTC**
or **MSE**) to switch between **Main stream** and any available substreams.
Cameras with a single stream show only **Main stream**. The choice applies to
the current camera view. The editor controls the saved default.

The selected feed applies to live video. Reviews, recordings, snapshots, PTZ,
and talk continue to use the configured camera. Set the live connection for
a [second lens](second-lens.md) separately.

## Provider capabilities

| Camera source | Features to look for |
| --- | --- |
| Home Assistant camera entity | Live video through Home Assistant. PTZ and talk appear when the camera exposes a supported control path or audio backchannel. |
| Camera associated with Frigate | Frigate Reviews, recordings, exports, and Cases where supported. Eligible cameras can also expose PTZ, talk, on-demand recording, or suspension. |

If the dashboard has cameras from multiple Frigate instances, each camera's
activity comes from its own instance. Check the camera entity and its
integration when a camera plays live but its history is missing.
[Reviews and recordings](../reviews-and-recordings.md)
