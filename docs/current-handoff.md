# Current Development Handoff

This is a replaceable working snapshot. `AGENTS.md`, `architecture.md`,
`ROADMAP.md`, and the governing feature contracts take precedence.

## Repository state

- Branch: `main`.
- HEAD: `ae324a8` (`v0.0.5-dev.95 - revert(media): restore
v0.0.5-dev.92 baseline`).
- Current uncommitted application version: `0.0.5-dev.96`.
- Home Assistant config-entry schema: **2**. Application SemVer and config-entry
  schema are independent; never raise the schema as a development marker.
- The user owns staging and commits. Nothing is staged or committed by agents.

## Current uncommitted change

The invalid “frontend installed without the backend” recovery experiment is
being removed. CameraOptics is one packaged integration: its frontend is served
and registered by its backend, so `setup_required`, `not_configured` bootstrap
recovery, and “Finish setting up CameraOptics” were not valid runtime states.

Real integration recovery remains for:

- config-entry setup, retry, or migration failure;
- backend commands becoming unavailable after the frontend has loaded;
- saved settings from an unsupported newer config-entry schema.

Recovery now lives in `frontend/src/features/backend-recovery/`. The card
consumes only that feature's public entry point. `frontend/src/card/` contains
exactly:

- `camera-optics-card.ts`
- `camera-optics-card.styles.ts`

Do not add helpers, services, diagnostics, or feature implementations to the
`card/` directory.

## Relevant retained baseline

- Source was restored to the `v0.0.5-dev.92` baseline before this change.
- Modules and components remain independent Stage placeables. Components mount
  as stable light-DOM children in compatible module slots; only an explicit
  `overlay` slot grants overlay geometry.
- Camera Navigation is an independent module, not a Camera footer or component.
- Reviews, Recordings, and Exports are the activity-stack modules. PTZ Panel is
  an independent auxiliary/backsheet surface and does not replace the selected
  activity module.
- Phone browsers use the compact single-column Stage. Companion phones and
  tablets use compact portrait and wide-short landscape variants. Other Stage
  layout remains container-responsive.
- The restored Vite target is `baseline-widely-available` (Chrome/Edge 111+,
  Firefox 114+, Safari 16.4+). Android WebView 86 or 108 is not supported.

## Validation

For the current uncommitted change:

- frontend format, lint, typecheck, version consistency, all 616 unit tests,
  and production build pass;
- the complete Chromium/Firefox/WebKit matrix completed with 195 passes and 6
  failures. The same two activity-scroll assertions failed in every engine:
  recordings did not overflow its synthetic viewport, and the exports
  scroll-to-top control therefore remained hidden. Neither test exercises
  backend recovery, and the failures were also present before the recovery
  files moved;
- backend pytest could not collect because Home Assistant is not installed in
  this container;
- Ruff is unavailable in this container.

Always report physical testing separately. Automated browser tests do not
prove Home Assistant ServiceWorker, Companion, Safari hardware-media, or
Catalyst behavior.

## Handoff discipline

- Follow the literal request and do not redesign adjacent systems.
- A question is not authorization to edit.
- Preserve unrelated user changes.
- Inspect the complete working tree before proposing a commit subject.
- Run a fresh build before package validation.
- Never claim completion from mocked tests when physical evidence disagrees.
