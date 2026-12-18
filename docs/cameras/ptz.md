# PTZ

Open **Camera Settings → Edit Camera → Options and Controls** and turn on
**Enable PTZ Controls** when available. Select **Update**, then save the card.

| Setting | Use it to |
| --- | --- |
| **PTZ Control Rotation** | Align directional controls with a rotated camera. Choose 0°, 90°, 180°, or 270°. |
| **Use Optical Zoom** | Use the camera's lens for zoom when supported. Otherwise the live view can use display zoom. Focus controls require optical zoom enabled and camera focus support. |
| **PTZ Overlay Control** | Choose **Overlay**, **Drawer**, or **None** in the card's live media settings. This controls the placement of the overlay control. |

In the live view, press and hold a direction to move the camera, then release
it to stop. Available directions depend on the camera. Choose a preset to
recall a position when the camera or integration exposes presets. Display zoom
enlarges the image on your screen independently of physical camera movement.

If the editor reports that PTZ is unavailable, check the camera's integration.
For example, Home Assistant can expose movement through directional buttons
on the camera device or through a supported ONVIF or Frigate integration.
[Connections and providers](connections.md)
