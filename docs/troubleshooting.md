# Troubleshooting

## CameraOptics is missing from the card picker

Verify that HACS installed CameraOptics and that you added the integration
under **Settings → Devices & services**. Restart Home Assistant if you just
installed it, then fully reload the dashboard. CameraOptics registers the
bundled resource as part of integration setup. [Installation](getting-started.md#install-with-hacs)

## Live video is missing or unstable

1. Open the same camera in Home Assistant and confirm that it can show live
   video there.
2. In **Camera Settings → Edit Camera**, check the **Connection**. If you use
   **Frigate go2rtc**, confirm that Frigate can play the selected stream.
3. Check the source badge on the CameraOptics video. It shows which transport
   is playing. HLS or MSE can appear while WebRTC is still connecting.
4. If the problem happens remotely, note whether the same camera works on
   your local network and which transport is shown in each case.

If a control is missing, check the camera's capabilities, the card's Stage
type, and the browser or Companion app you're using.
[Connections and providers](cameras/connections.md) · [PTZ](cameras/ptz.md) ·
[Two-way talk](cameras/two-way-talk.md)

## A Review or recording is slow to start

Try a fast clip and a slow clip for the same camera. Note which screen you
opened each from, such as **Reviews**, **Hourly**, or **Timeline**. Record the
time from click to visible video and whether the same clips are consistently
slow. For missing footage, check the selected date and confirm that Frigate
still has the recording.

If the player shows **Fallback playback**, the original playback source failed
and an alternate source opened. That source may play without audio. If the
video opens muted, use the player's mute control before checking whether the
clip contains audio. [Reviews and recordings](reviews-and-recordings.md)

## An update is missing on one device

Fully reload the dashboard or reopen the Companion app. On a browser with
developer tools, the CameraOptics startup banner shows the loaded frontend
version. Compare it with the installed integration version in HACS.

## Report a problem

Include the CameraOptics and Home Assistant versions, the Frigate version if
relevant, the browser or Companion app, and whether you are on LAN or remote.
Describe the exact steps, what you expected, and what you saw.

If you are a Home Assistant administrator, open **Settings → Devices &
services → CameraOptics → Configure** to find the **Diagnostics** tab. Enable
diagnostic logging before reproducing the problem, then refresh or download the
diagnostics and review them before sharing. Keep access tokens and signed
playback links out of issue reports. [CameraOptics issue tracker](https://github.com/htpchome/WatchZone/issues)
