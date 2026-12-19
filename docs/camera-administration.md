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
**Bottom**. New bottom bars keep Home Assistant’s top bar by default. Clear
**Keep Home Assistant’s top bar** to move the whole bar to the bottom, including
the Menu, Back, and Overflow buttons. When a custom top bar and a custom bottom
bar share a view, the native dashboard controls stay with the top bar.

Select **Phones**, **Tablets**, or both. Under **Show on**, choose all dashboards,
whole dashboards, or individual views and subviews. The list follows
**In sidebar** in Home Assistant’s Dashboards settings. Each view can use one
configured bar per position and device type.

Enable **Include Dashboard Page Links** to include the dashboard’s visible
views. **Add Custom Link** accepts a Home Assistant destination or a path such
as `/dashboard-cameras/garage`. Destinations with a default icon prefill the
icon picker. Clear the icon for a text-only link. The default remains available
in the picker’s suggestions or through **Restore default icon**, depending on
your Home Assistant version. Choose **Default**,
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
