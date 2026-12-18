# Slideshow and alert takeover

Open **Live Media Player** in the card editor to configure automatic camera
switching. Use the live controls to start a slideshow or turn takeover on
while watching.

## Slideshow

When the camera picker offers at least two views, select **Start slideshow**
on the camera overlay or the Full Stage toolbar when available. The overlay
shows the countdown. Select **Stop slideshow** to end it.

| Setting | Choices |
| --- | --- |
| **Slide Advance Time** | 5, 10, 20, or 30 seconds. The default is 10 seconds. |
| **Slide Transition** | **None**, **Slide**, or **Fade**. The default is **Slide**. |

Picking a camera manually restarts the countdown on that camera. During alert
takeover, the countdown displays **Hold**. When takeover clears, the slideshow
advances and starts a fresh interval. Select **Hold** to skip the current
takeover and advance immediately.

## Alert takeover

**Alert and Detection Takeover** chooses which activity can switch the live
view. Choose **Alerts Only**, **Detections Only**, or **Both**. Set **Start with
Alert Takeover Turned On** if you want it enabled when opening the card.
Use the live takeover control to turn it on or off while watching.

When qualifying activity begins on another camera, the card can switch to
that camera. It handles waiting activity in order and restores the previous
camera when the queue clears. Selecting a camera manually interrupts the
current takeover. Future activity can still trigger a switch while takeover
is enabled.

**Alert and Detection Highlight** sets which activity outlines cameras in the
picker. The Review list filter only changes which items appear in the list.

## Takeover in Preview

**Preview Page** has its own **Alert and Detection Takeover** and
**Start with Alert Takeover Turned On** settings. When enabled, qualifying
activity opens the camera in Preview. Once activity clears, Preview returns
to **All**. Select **All** to interrupt the current Preview takeover.
[Stages and Preview](cameras-and-stages.md#use-preview)
