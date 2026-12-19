# Camera administration

In Home Assistant, open **Settings → Devices & services → CameraOptics →
Configure** for settings shared across cards.

## Camera Groups

Use **Camera Groups** to organize cameras into collections, such as
Entrances or Outdoors. In each card editor, choose which groups appear under
**Preview Page → Camera Groups**. A group filters the cameras that are already
on that card. To include another camera, first add it in **Camera Settings**.
[Stages and Preview](cameras-and-stages.md#use-preview)

Removing a group opens a confirmation dialog. For a provider group, the dialog
names the provider and instance where the group will be removed. The cameras
and recordings remain available.

## Swipe Navigation

Open **Swipe Navigation**, expand a dashboard, and select **Enable swipe
navigation**. Check the views and subviews you want to swipe between, then
select **Save**. You need at least two selected views that are visible to you.
Use **Allow mouse swipes** to enable click-and-drag navigation on that
dashboard. It starts off.

Under **Page transition**, choose **Instant** (the default), **Fade**, or
**Slide** for each dashboard. Slide moves the incoming view in the direction
you swipe. The dashboard toolbar and sidebar stay in place. Devices with
reduced motion enabled switch views immediately.

Swipe horizontally from clear dashboard space, the dashboard title, or a
non-interactive part of a CameraOptics card. Views advance in Home Assistant’s
view order. The Camera module keeps its own swipe behavior. Timelines,
scrollable thumbnail strips, and other gesture controls keep their own
interactions. Use the screen edges for Companion app or browser gestures.

Views with a CameraOptics card are marked in the dashboard settings. For a
selected Full Stage view, **Include CameraOptics Preview Page** is checked by
default. With one Full Stage card on the view, swiping forward from the previous
dashboard view opens **All** on the first visit. Swipe forward again to show
the camera. In reverse, **All** appears before you leave for the previous
dashboard view.

Uncheck **Include CameraOptics Preview Page** to skip **All** during swipes on
that view. The **All** tab remains available. When dashboard swipe navigation
is off, you can still swipe between the camera and **All** from within the card.

## Dashboard Navbars

Open **Dashboard Navbars → Add Navbar**. Name the bar and choose **Top** or
**Bottom**. The position applies to the whole dashboard bar, including Home
Assistant's Menu, Back, and Overflow buttons.

Select **Phones**, **Tablets**, or both. Under **Show on**, choose all dashboards,
whole dashboards, or individual views and subviews. Each view can use one bar
per device type. You can save different bars for different locations.

Enable **Use dashboard view links** to include the dashboard's visible views.
Use **Add Custom Link** to add a label, a Home Assistant path such as
`/dashboard-cameras/garage`, and an optional icon. Choose **Default**,
**Stacked** (icon above text), or **Icon Only**, then select **Save**.

## Preloaded Cameras

Use **Preloaded Cameras** to keep Home Assistant live HLS streams ready for
selected cameras. You can select up to 12. Preloading uses server resources
while the streams are warm and applies to live HLS.

## Diagnostics

Enable logging in **Diagnostics**, reproduce the problem, and then refresh or
download the capture. Review it before sharing. The current capture is cleared
when logging is disabled or Home Assistant restarts.
[Troubleshooting](troubleshooting.md#report-a-problem)

## Suspend a camera in Frigate

For a supported Frigate camera, use the suspend control on the camera and
confirm. Suspending pauses Frigate live video, new recordings, and detections
for that camera. Existing footage remains available. Camera-local recording
and direct go2rtc feeds can continue.

Choose **Automatically resume** if you want Frigate to resume after a set
time, or use the resume control when you are ready.
