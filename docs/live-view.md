# Live view

Use the camera buttons or picker to select a camera. Hover over the video on a
desktop, or tap it on a touch device, to reveal the live controls. The source
badge shows the transport currently playing, such as **WebRTC**, **HLS**, or
**MSE**.

## Audio and video controls

- Use **Mute** to switch live audio on or off. You can separately configure
  whether a camera starts unmuted on a PC or tablet and on a mobile phone.
  Some browsers require a tap or click before they allow audio.
- Use **Fullscreen**, **Take Snapshot**, or **Picture-in-Picture** when
  available. Picture-in-Picture depends on the browser or app.
- **PTZ** appears for supported cameras when enabled in **Edit Camera**.
  Supported cameras can also expose presets or optical zoom.
- Enable **Two-Way Talk** for a camera with a supported audio backchannel.
  Allow microphone access when your browser or app prompts you.
- Add a Home Assistant light under **Edit Camera → Lights** to control it from
  the camera view. Dimming is available when the light supports brightness.

## Follow activity automatically

**Alert and Detection Highlight** controls which activity highlights a camera.
**Alert and Detection Takeover** controls which activity can switch the live
view to another camera.

Turn takeover on from the live controls, or enable **Start with Alert Takeover
Turned On** in the card editor. You can select another camera manually to take
control back. Future qualifying activity can still trigger takeover while it
is enabled.

## Start an on-demand recording

When the camera supports it, select **Record** and choose a preset or custom
duration. Use the recording indicator or the **Record** control again to stop
early. Confirm the stop in the dialog.

Recording runs on the server until the chosen duration expires or you stop it.
You can switch cameras or close the dashboard while it runs. Find the capture
in [Reviews](reviews-and-recordings.md#reviews).
