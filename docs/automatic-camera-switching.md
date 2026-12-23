# Slideshow and alert takeover

Open **Live Media Player** in the card editor to configure slideshows.
**Reviews, Alerts, and Detections** contains the shared camera outline and
takeover settings.

## Slideshow

When the camera picker offers at least two views, select **Start slideshow**
on the camera overlay or the Full Stage toolbar when available. The overlay
shows the countdown. Select **Stop slideshow** to end it.

| Setting | Choices |
| --- | --- |
| **Slideshow Advance Time** | 5, 10, 20, or 30 seconds. The default is 10 seconds. |
| **Slide Transition** | **None**, **Slide**, or **Fade**. The default is **Slide**. |

Picking a camera manually restarts the countdown on that camera. During alert
takeover, the countdown displays **Hold**. When takeover clears, the slideshow
advances and starts a fresh interval. Select **Hold** to skip the current
takeover and advance immediately.

## Alert takeover

**Alert and Detection Takeover** chooses which activity can switch the live
view. Choose **Alerts**, **Detections**, or **Both**. Set **Start with
Alert Takeover Turned On** if you want it enabled when opening the card.
Use the live takeover control to turn it on or off while watching.

When qualifying activity begins on another camera, the card can switch to
that camera. It handles waiting activity in order and restores the previous
camera when the queue clears. Selecting a camera manually interrupts the
current takeover. Future activity can still trigger a switch while takeover
is enabled.

**Alert and Detection Camera Outline** sets which activity outlines cameras
in Live Camera and Preview. The Review list filter only changes which items
appear in the list.

## Home Assistant activity sensors

For cameras without native activity, open **Camera Settings → Edit Camera →
Activity Sensors**. Automatic mode uses recognized binary sensors from the same
Home Assistant device and integration. Person, baby crying, and a doorbell press
count as alerts. Motion, animal, vehicle, package, and other recognized activity count
as detections where the integration exposes them.

Turn off **Use automatic activity sensors** to select your own **Alert sensors**
and **Detection sensors**, including template binary sensors or sensors linked
to another device. Leave both lists empty to disable sensor activity for that
camera. CameraOptics reads the states Home Assistant already receives. These
signals drive live outlines and takeover. Automatic mode holds activity for
10 seconds after a sensor turns off. In manual mode, set **Alert hold** and
**Detection hold** separately to 5, 10, 20, or 30 seconds. Both default to 10
seconds. If a sensor fires again during the hold, the same activity stays
active. A sensor that stays on for 60 seconds stops contributing until it
clears, so a parked vehicle cannot hold takeover indefinitely. Frigate
cameras continue to use their normal activity and Reviews.

## Takeover in Preview

Preview uses the same takeover and startup settings as Live Camera.
Qualifying activity opens the focused camera. Once the queue clears, the
card returns to Preview. Select **All** to interrupt the current takeover.
[Stages and Preview](cameras-and-stages.md#use-preview)
