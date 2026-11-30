# Current Development Handoff

This is a replaceable working snapshot, not an architectural contract.
`AGENTS.md`, `architecture.md`, `ROADMAP.md`, and governing documents take
precedence.

## Current state

- Branch: `main`.
- HEAD before the current uncommitted change: `510f939`
  (`v0.0.5-dev.73`).
- Application version: `0.0.5-dev.74`.
- Home Assistant config-entry schema: **2**.
- The layout-only Toolbar module has real native `leading`, `center`, and
  `trailing` slots. Activity Stack Navigation, slideshow, alerts/takeover,
  filter, calendar, and `ptz-panel-toggle` are independently loaded components;
  there is no combined activity-actions placeable.
- Reviews, Recordings, and Exports remain the only activity-stack modules. The
  PTZ Panel is now an independent auxiliary/backsheet surface in the activity
  content region. Its toggle does not change the selected activity module, and
  closing it reveals that still-selected module.
- PTZ Panel and its toggle communicate only through the Stage-owned generic
  auxiliary-presentation context. Filter and calendar do not import or
  subscribe to that context; they consume the active stack's neutral
  `accessoriesDisabled` state. Selecting any activity destination closes the
  auxiliary surface.
- The PTZ Panel owns a separate transparent media-style header row and an
  opaque rounded content surface. While open, the underlying activity stack is
  inert and does not paint through the panel.
- Every recorded-video presentation uses the same startup-control policy:
  controls remain visible while loading and for 2.5 seconds after `playing`.
  Pointer interaction during either protected phase cancels that initial hide;
  failures retain controls. Export viewer teardown detaches its signed source,
  and a cleared hover preview cannot restart from a synthetic stationary
  pointer move.
- The shared recorded-media timeline previews intermediate drag positions
  locally and commits one media seek on release. It no longer churns MP4 byte
  ranges or HLS segments by assigning `currentTime` for every pointer input.
- Stage components are mounted as stable light-DOM children of their configured
  module and assigned native named slots. Only an explicit Camera `overlay`
  slot grants overlay geometry; capability components are no longer painted in
  an external renderer-owned layer over a module.
- Camera Navigation remains an independent sibling module. It is not a Camera
  footer or component.
- An unmeasured Stage still mounts no responsive variant. The card measures its
  shell on the first scheduled layout measurement, then mounts the correct
  compact or wide variant once.
- Phone browsers and PWAs now retain the compact, single-column Stage in both
  orientations. Companion App phones and tablets use the compact Stage in
  portrait and the wide-short Stage in landscape. Tablet and desktop browsers
  remain container-responsive; no path enters native fullscreen.
- Phone-browser Stage selection also recognizes a touch display with a physical
  CSS short edge below `600px`, covering mobile browsers that present a desktop
  user agent.
- Mobile Stage lineup selection and compact/wide variant selection now consume
  the same client-mode policy; they cannot disagree about whether the active
  card is using the mobile Stage.
- Validation for the current uncommitted repair: frontend format, lint,
  typecheck, version check, 601 unit tests, production build, and the complete
  192-test Chromium/Firefox/WebKit browser matrix pass. Backend Ruff and strict
  mypy pass. The real Home Assistant Firefox ServiceWorker path still requires
  physical confirmation because the repository browser harness does not run
  Home Assistant's ServiceWorker.

## Restored live baseline

`dev.37` preserves the `dev.29` winner-takes-all policy: WebRTC may be retained,
losing MSE/HLS fallbacks are closed, and a foreground hedge can reacquire the
configured fallback. No `dev.31` through `dev.35` recovery change remains.
After `dev.36` failed on GitHub at 61,441 bytes, `dev.37` reapplies only compact
state predicates and messages from the build-focused `dev.30` change. It does
not restore a discarded recovery hypothesis.

The rebuilt `dev.37` package validates locally with a 61,377-byte eager graph,
63 bytes below the repository's 61,440-byte validation limit and 64 bytes below
the failing `dev.36` runner artifact.

## Browser-compatibility rollback

The `dev.23` through `dev.25` attempt to support Chromium/WebView 67 and the
physical Android WebView 86 installation was unsuccessful and destabilized
layout, controls, live video, and recorded-media behavior. That complete
compatibility series has been removed rather than selectively retained.

The restored Vite configuration again uses Vite 8.3.5's implicit
`baseline-widely-available` production target: Chrome 111+, Edge 111+,
Firefox 114+, and Safari 16.4+. This is a syntax-transformation floor, not a
runtime polyfill guarantee. CameraOptics does not claim support for Android
WebView 86 or 108 in this restored state.

## Earlier backend schema failure

The agent explicitly raised the Home Assistant config-entry schema from 2 to 3
for experimental subentries and later from 3 to 4 for cleanup. Neither change
was justified by a real persisted-data transformation. Returning to schema-2
code then left Home Assistant unable to load the higher-schema entry. The agent
initially blamed Home Assistant rather than acknowledging that CameraOptics had
declared both schema changes. The user ultimately removed and reinstalled the
integration.

Keep `CameraOpticsConfigFlow.VERSION` at **2**. Application SemVer and Home
Assistant config-entry schema are independent. Never use a major schema bump as
a development marker or cleanup mechanism.

## Mandatory handoff rules

- Follow the user's literal request; do not redesign adjacent systems.
- A question is not authorization to edit, remove, restore, stage, or commit.
- Never stage or commit. The user owns commits.
- Inspect the complete working tree before giving a commit subject.
- Always run a fresh frontend build before package validation.
- Never hand back test, build, eager-graph, or packaging failures.
- Report exactly what was and was not validated.
- Physical behavior, recordings, screenshots, and user timing outrank mocked
  test success.
