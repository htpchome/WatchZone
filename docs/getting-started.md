# Get started

You need Home Assistant **2026.8.0 or later**, HACS, and at least one working
`camera` entity. For Frigate Reviews and recordings, set up the Frigate
integration in Home Assistant and confirm it can see your cameras.

## Install with HACS

1. Open HACS, then select **Custom repositories** from its menu.
2. Add `https://github.com/htpchome/WatchZone` as an **Integration**.
3. Open **CameraOptics** in HACS and download the prerelease you want to try.
4. Restart Home Assistant.
5. Go to **Settings → Devices & services → Add integration** and choose
   **CameraOptics**. The integration registers the dashboard card for you.

## Add your first camera

Edit a dashboard, choose **Add card**, and search for **CameraOptics**. Use the
card editor to select a Home Assistant camera entity and save the card.

You can also add a manual card. Replace `camera.front_door` with your camera
entity ID.

```yaml
type: custom:camera-optics-card
cameras:
  - entity_id: camera.front_door
```

Start with the default **Full Stage** to see live video alongside activity and
recordings. You can change the layout and the camera's live connection in the
card editor. [Cameras](cameras/index.md) · [Stages and Preview](cameras-and-stages.md)

## Update CameraOptics

Download the desired release through HACS. Follow its restart prompt, then
fully reload the dashboard in each browser or Companion app you use. If one
device still shows an older version, the troubleshooting guide explains how to
identify the frontend that device loaded. [Troubleshooting](troubleshooting.md#an-update-is-missing-on-one-device)
