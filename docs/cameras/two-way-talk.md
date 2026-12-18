# Two-way talk

Talk requires a camera with a supported audio backchannel, microphone
permission, and a browser context that permits microphone access, such as an
HTTPS dashboard.

1. Open **Camera Settings → Edit Camera → Options and Controls**.
2. Turn on **Enable Two-Way Talk**, apply the change, and save the card.
3. Open the live camera and select **Start two-way talk**. Grant microphone
   access if prompted.
4. Once connected, use the separate microphone and speaker controls to mute
   your outgoing voice or the camera's incoming audio. Use the main talk
   control to disconnect.

If you switch cameras or navigate within Home Assistant while connected, the
talk tile lets you return to the active camera or end the session. Sending the
browser or app to the background ends talk and releases the microphone.

If the editor reports that talk is unavailable, check whether the camera
and its integration expose a supported audio backchannel. A working live
WebRTC picture alone is insufficient. If you can hear the camera but the
other person cannot hear you, check the browser's microphone permission and
the outgoing microphone control.
