# Cameras

Edit the card and open **Camera Settings**. Select **Add camera** to choose a
Home Assistant camera entity, or open **Edit Camera** for an existing entry.
Use **Camera Name** to set the label used on this card. Apply your changes with
**Add** or **Update** in the camera editor, then select **Save** in Home
Assistant.

A card supports up to 12 camera entities, including second lenses. Each entity
can appear once. Reorder cameras in **Camera Settings** to change their order
in the camera picker. **Minimal Camera** uses the first configured camera.

## Edit Camera settings

| Editor section | What you can configure |
| --- | --- |
| **Camera** | Choose the entity and display name. Set a **Group Name** for a lens pair. |
| **Connection Source** | Choose Home Assistant or Frigate go2rtc, select a live substream, and set the fallback transport or HLS latency. [Connections and providers](connections.md) |
| **Second Lens** | Pair two camera entities, choose their combined layout, and configure the second lens's connection. [Second lens](second-lens.md) |
| **Lights** | Link up to two Home Assistant lights and choose their icons. [Linked lights](linked-lights.md) |
| **Options and Controls** | Set startup audio by device, enable two-way talk, and configure PTZ, optical zoom, and control rotation. [Live audio](#startup-audio) · [Two-way talk](two-way-talk.md) · [PTZ](ptz.md) |
| **Activity Sensors** | Choose Home Assistant binary sensors for live camera outlines and takeover. [Sensor activity](../automatic-camera-switching.md#home-assistant-activity-sensors) |
| **Home Assistant Elements** | Position entity states, action buttons, images, and conditional elements over the camera. [Home Assistant elements](elements.md) |

## Startup audio

Under **Options and Controls**, set **Start Camera Unmuted on PC/Tablet** and
**Start Camera Unmuted on Mobile Phone** independently. Both are off by default.
If your browser blocks autoplay with sound, interact with the page and use
the live audio control. You can mute or unmute while watching.

## Settings shared across cameras

Choose a [Stage and Preview layout](../cameras-and-stages.md) for the card.
Configure [slideshow and alert takeover](../automatic-camera-switching.md)
for automatic camera changes. Use
[camera administration](../camera-administration.md) for integration-wide
camera groups, live preloading, and diagnostics.
