# Current Development Handoff

This is a replaceable working snapshot. `AGENTS.md`, `architecture.md`,
`ROADMAP.md`, and applicable feature contracts remain authoritative.

## Repository state

- Branch: `main`.
- HEAD: `6a65466` (`v0.0.5-dev.110 - fix(ci): restore immediate release
  publishing`).
- Application version: `0.0.5-dev.110`.
- Home Assistant config-entry schema: **2**.
- The tracked worktree was clean before this document was rewritten.
- The user owns staging and commits. Agents must not commit.

## Current baseline

- `v0.0.5-dev.107` restored camera behavior to the accepted dev.100 baseline.
  The unsuccessful responsive live-control work from dev.101 through dev.106
  must not be reused.
- Future live controls must preserve every existing capability and be delivered
  in small, independently testable stages.
- `v0.0.5-dev.108` added focused performance and Motion-boundary corrections.
- Releases no longer wait for the complete validation workflow. Release-
  affecting pushes to `main` publish directly.
- Documentation, workflow, and test-only pushes do not publish a HACS release.
  Validation remains independently available for pull requests and manual runs.

## Latest local evidence

Completed successfully against dev.110 on December 2, 2026:

- Frontend unit tests: **624 passed across 90 files**.
- Formatting, lint, and TypeScript type checking.
- Production frontend build.
- Build-shape and brand validators.
- Release packaging; `dist/camera-optics.zip` was created.

The full Playwright matrix was started across Chromium, Firefox, and WebKit but
was interrupted before completion. Do not report the matrix as passing.

Backend validation was not reproduced locally because Ruff was unavailable in
the active environment.

## Known follow-up work

- Use the exact GitHub validation output to identify any remaining CI failure.
  Do not infer it from a different local stage.
- Browser output repeatedly reports a Lit follow-up-update warning from
  `wzc-activity-filter`. Less frequent warnings were observed from
  `wzc-recorded-video-player` and `wzc-camera`.
- The Frigate live-source descriptor cache still needs a bounded retention
  policy and focused coverage.
- AirPlay for reviews and recordings remains unproven on physical hardware.
  Export MP4 playback is the known working comparison path.

## Guardrails

- Do not change local media transport selection without an explicit request for
  that exact transport change.
- Do not alter release sequencing, validation policy, or workflow triggers
  without explicit authorization.
- Automated tests do not prove physical AirPlay, cellular playback, or other
  device-specific media behavior.
- Keep changes within the requested boundary and verify current repository
  state before reporting it.
- Complete Chromium, Firefox, and WebKit validation before handing off a
  browser-visible change.
