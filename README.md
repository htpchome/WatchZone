# CameraOptics

CameraOptics is a Home Assistant custom integration for live camera viewing,
Frigate Reviews and recordings, and configurable dashboards. See the
[user manual](docs/index.md) for installation and setup.

## Install for development

1. Run `corepack yarn build` from `frontend/`.
2. Run `bash scripts/package-release.sh` from the repository root.
3. Extract `dist/camera-optics.zip` into
   `<config>/custom_components/camera_optics`, or install the matching GitHub
   release through HACS as a custom integration repository.
4. Restart Home Assistant.
5. Add **CameraOptics** under **Settings → Devices & services**.
6. Add a manual Lovelace card with:

   ```yaml
   type: custom:camera-optics-card
   title: CameraOptics
   camera_entity: camera.front_door
   ```

The Python integration registers the bundled card resource. No separate
Lovelace resource is required.

## Notification deep links

CameraOptics can select a configured camera and open activity media from a Home
Assistant notification tap-action URL. Replace `YOUR_DASHBOARD/YOUR_VIEW` with
the dashboard view containing the CameraOptics card.

Camera only:

```text
/YOUR_DASHBOARD/YOUR_VIEW?camera={{camera}}
```

Alert or event clip:

```text
/YOUR_DASHBOARD/YOUR_VIEW?camera={{camera}}&event={{id}}&review={{review_id}}
```

Alert or event snapshot:

```text
/YOUR_DASHBOARD/YOUR_VIEW?camera={{camera}}&event={{id}}&review={{review_id}}&media=snapshot
```

`camera` accepts the configured Home Assistant camera entity ID, its object
ID, its CameraOptics title, or the equivalent Frigate camera name. When both
`event` and `review` are supplied, CameraOptics tries the explicit event first and
then falls back once to the review. Draft activity remains pending and opens
when its requested clip or snapshot becomes available. This resolution is
independent of the visible Reviews or Events module, so removing either module
from a Stage Design does not disable deep links.

After CameraOptics selects the camera or opens the requested media, it removes
only the supported deep-link parameters from the URL and preserves unrelated
query parameters. Normal URL queries and query parameters inside hash-based
Home Assistant routes are supported.

## Development update cycle

Installing `0.0.4-dev.1` requires one Home Assistant restart because it changes
the Python-side resource-registration mechanism. After that baseline is active:

- A frontend-only update needs a full browser/app reload, not a Home Assistant
  restart. The stable entry is served without cache headers and its lazy chunks
  are content-hashed.
- A Python integration change still requires a Home Assistant restart.
- The F12 banner identifies the loaded frontend version and commit build. If it
  shows an older version, that client is still running an older document or
  bundle.
- The authoritative runtime value is available as `window.wzc` in the
  browser console. Its `version`, `build`, and `activeCardVersion` fields show
  the loaded asset and the custom element actually rendering the card.
- If one page prints two CameraOptics banners or `activeCardVersion` differs from
  `version`, an older bundle already registered the card in that browser
  document. Clear the Home Assistant site's frontend data once (or use the
  Companion app's frontend-cache reset), then reopen Home Assistant. Custom
  elements cannot be replaced inside an already loaded document.

HACS may still display a restart-required notice because CameraOptics is packaged
as an integration; that notice does not make a frontend-only asset replacement
depend on restarting Core.

Architecture and contributor invariants are documented in
[`architecture.md`](architecture.md) and [`AGENTS.md`](AGENTS.md).

## Preview the user manual

Run these commands from the repository root with Python 3.11 or later.

```sh
python -m venv dist/docs-venv
dist/docs-venv/bin/python -m pip install zensical==0.1.7
dist/docs-venv/bin/zensical serve
```

Open `http://localhost:8012/WatchZone/`. From a VS Code devcontainer, use the
**Ports** panel to forward port **8012** and open the forwarded address with
`/WatchZone/` appended. On Windows, use the executables under
`dist\docs-venv\Scripts`. Edit public pages in `docs/`. The production build
writes to `dist/docs/`.
