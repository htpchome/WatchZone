# Camera Presentation Layout

This document defines the sizing and surface contract between the Home
Assistant card, Camera module, and live presentation. `architecture.md`
remains authoritative for application-wide boundaries.

## Live-surface invariant

Every live Camera surface may render the active video, its poster or generic
media fallback, the Camera carousel's existing previous/next arrows, and one
bottom video-control bar. The bar spans Camera's complete inline size at the
bottom edge. Its current 44px presentation has 12px internal inline gutters,
three fixed leading cells, one flexible center cell, and four fixed trailing
cells. It must not render status badges, source labels, timestamps, metadata,
resize handles, or free-form Stage overlays over the video.

The carousel arrows are Camera-owned navigation, not a general overlay slot.
Their existing position and input-aware visibility behavior remain stable.
The bottom bar uses the same input-aware visibility state. Its layout primitive
is provider-neutral and accepts ordered content through leading, center, and
trailing regions; Camera's adapter supplies live-specific action intents.

Minimal Camera is a separate media-only Stage placeable. It owns one physical
camera presentation, including the primary camera of an A/B pair. It does not
load Camera's carousel, zoom/pan, actions, menus, dialogs, or capability
presentations. It shares only document-scoped live-session and audio policy.

## Ownership

- Home Assistant owns the allocated grid rectangle.
- The card shell owns outer padding and the Stage containing the active
  layout's modules.
- Camera owns its stage clipping radius, shadow, carousel, and arrows.
- The live presentation fills Camera's stage and owns media attachment and
  display zoom. It does not derive card dimensions from media metadata.
- Media elements own only intrinsic content fitting inside the stage.
- An additional-camera pair is private Camera composition. Its presentations
  keep independent session, provider, zoom, and pan identity.

## Default sizing

The card advertises Home Assistant's `full` width and automatic row sizing in
Sections view. Content determines natural height. Camera reserves
`--wzc-camera-stage-aspect-ratio`, defaulting to `16 / 9`; outer card padding
is outside that ratio.

Panel view supplies a definite viewport allocation, but automatic card height
continues to use intrinsic Camera height so later modules remain reachable.
An explicit Sections grid-row allocation is authoritative.

The lazy placeholder reserves the same ratio and background as loaded Camera.
Loading Camera code, a poster, HLS, or WebRTC must not change geometry.

## Card height modes

Mobile and standard configuration independently select `auto`,
`fit_viewport`, or `fill_container`:

- `auto` uses natural content height.
- `fit_viewport` targets the visible dynamic viewport below the card's actual
  Home Assistant position.
- `fill_container` fills a definite parent allocation and otherwise behaves
  as automatic sizing.

Camera Only and Minimal Camera contain no flexible media-list row and retain
natural height. Full Stage may allocate remaining constrained height to its
scrolling activity surface. When the minimum usable Stage height cannot fit,
the containing Home Assistant view scrolls; CameraOptics does not shrink live
media into unusable geometry.

Physical client identity, not narrow desktop width, selects phone appearance
settings. Phone-browser orientation remains in normal Home Assistant flow.
Companion landscape may promote the existing Stage into its established top
layer, without remounting Camera or invoking browser media fullscreen.

## Media fitting

- Poster and live video use `object-fit: contain` by default.
- A `16:9` source fills the default stage.
- A `4:3` source is pillarboxed.
- Source metadata and first-frame events never resize the stage.
- Live media contributes no competing intrinsic minimum height.
- Grouped feeds remain inside the same Camera stage rectangle. Their children
  do not resize the carousel or card.
- Display zoom transforms only `.media-surface`; Camera geometry and carousel
  arrows remain outside that transform.

## Performance and stability

- Default sizing is CSS-only and reserves space before lazy code or media
  arrives.
- Connection, fallback, and transport changes never animate or resize Camera.
- The authenticated poster may paint before live media in the final media box.
- A retained element may be reparented between compatible presentations
  without reconnecting or changing stage geometry.

## Verification

Browser coverage must verify `16:9` natural sizing, explicit-height
containment, `4:3` media containment, stable placeholders, retained media
identity, and the live-surface invariant in Chromium, Firefox, and WebKit.
Assertions must cover desktop, 481–600px, and 480px-and-below containers and
must prove exact video-control geometry and preservation of the existing
carousel arrows.
