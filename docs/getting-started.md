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

If the card is missing from the picker, confirm that CameraOptics appears under
**Devices & services**, then fully reload the dashboard.
