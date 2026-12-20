# Configuration reference

The card editor is the easiest way to choose settings. If you use a manual
card, this example configures one Home Assistant live connection and one
Frigate go2rtc connection.

```yaml
type: custom:camera-optics-card
title: Home cameras
stage_type: full
event_history_days: 7
review_display: both
cameras:
  - entity_id: camera.front_door
    title: Front door
  - entity_id: camera.driveway
    title: Driveway
    connection: frigate_go2rtc
    frigate_fallback: mse
```

Replace the entity IDs with cameras in your Home Assistant installation. Use
`frigate_go2rtc` for a camera associated with a working Frigate integration
and go2rtc stream.

## Card settings

| YAML key | Default | What it controls |
| --- | --- | --- |
| `title` | `CameraOptics` | Dashboard card title. |
| `stage_type` | `full` | Use `full`, `camera_only`, or `minimal_camera_only`. |
| `card_height_mode` | `fit_viewport` | Full Stage height on standard layouts. Use `fit_viewport`, `auto`, or `fill_container`. |
| `card_height_mode_phone` | `fit_viewport` | Full Stage height on phones and on tablets running Home Assistant Companion. Accepts the same modes as `card_height_mode`. |
| `event_history_days` | `5` | Activity history window for Reviews and Events, from 1 to 15 days. |
| `review_display` | `both` | Which Reviews appear. Use `alerts`, `detections`, or `both`. |
| `recorded_media_player_type` | `draggable` | Use `draggable`, `bottom_drawer`, or `video_overlay`. Phones use the bottom drawer. |
| `alert_detection_highlight` | `both` | Camera outlines in Live Camera and Preview. Use `off`, `alerts`, `detections`, or `both`. |
| `alert_detection_takeover` | `both` | Which activity can take over in Live Camera and Preview. Use `alerts`, `detections`, or `both`. |
| `start_alert_takeover_on` | `false` | Whether takeover starts enabled for Live Camera and Preview. |

## Per-camera settings

Set these keys on an entry under `cameras`. For all options in the card
editor, see [Cameras](cameras/index.md).

| YAML key | Default | What it controls |
| --- | --- | --- |
| `entity_id` | Required | A Home Assistant `camera` entity. |
| `title` | Camera's name | Optional display name. |
| `connection` | `home_assistant` | Live video connection. The alternative is `frigate_go2rtc`. |
| `frigate_fallback` | `mse` | Live fallback for Frigate go2rtc. The alternative is `hls`. |
| `frigate_stream` | Automatic | Optional Frigate stream name for live video. |
| `low_latency_hls` | `true` | Enables lower latency where the live HLS stream supports it. |
| `start_live_unmuted_pc_tablet` | `false` | Requests live audio at startup on PCs and tablets. |
| `start_live_unmuted_phone` | `false` | Requests live audio at startup on phones. |
| `ptz_enabled` | `false` | Enables PTZ controls when supported. |
| `ptz_optical_zoom` | `false` | Prefers optical zoom when supported. |
| `ptz_rotation` | `0` | Rotates PTZ control directions. Use `0`, `90`, `180`, or `270`. |
| `additional_camera` | Omitted | Pairs the main camera with another entry in `cameras`. Supply the second lens's `entity_id` and a `layout` of `side_by_side` or `stacked`. |
| `group_name` | Omitted | Display name for a lens pair. Set it on the main camera. |
| `lights` | Empty | Up to two entries with a light `entity_id` and optional `icon`. |
| `home_assistant_elements` | Omitted | Elements positioned over this camera. Use the [element editor](cameras/elements.md) to configure them. |
| `two_way_talk_enabled` | `false` | Enables talk when the camera has a supported audio backchannel. |

## Open a clip from a notification

Use the dashboard view that contains your CameraOptics card as the notification
tap-action destination. For example, if your view is `/lovelace/cameras`:

| Open | URL |
| --- | --- |
| A configured camera | `/lovelace/cameras?camera=camera.front_door` |
| A Review | `/lovelace/cameras?camera=camera.front_door&review=REVIEW_ID` |
| An event snapshot | `/lovelace/cameras?camera=camera.front_door&event=EVENT_ID&media=snapshot` |

Substitute your dashboard path, camera entity ID, and the actual Frigate ID
from the notification. Omit `media=snapshot` to open video. If a link supplies
both an event and a Review, CameraOptics tries the event first and uses the
Review if it cannot resolve the event.
