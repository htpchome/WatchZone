# Camera Carousel

This document defines Camera's private Swiper boundary. `architecture.md`
remains authoritative for application-wide boundaries.

## Ownership

- Camera is the module and composition boundary.
- The carousel is private Camera presentation, not a peer module. It owns no
  provider, transport, saved-layout, or capability state.
- `CameraCarouselController` exclusively owns Swiper import, initialization,
  responsive updates, interaction enablement, and destruction.
- Live presentation remains unaware of Swiper and owns media attachment plus
  display zoom.
- Camera Navigation and activity modules emit typed selection intent through
  shared Stage context. They never import or control Swiper.

## Structure and identity

Camera contains one `.camera-carousel.swiper`, one `.swiper-wrapper`, stable
slides, and its existing previous/next arrow buttons. Nothing else may be
painted over live video.

On tablets and desktops there is one slide per presentation item: one camera
or one configured A/B pair. On a physical phone there is one slide per
physical camera, while Camera Navigation still represents the pair as one
grouped option. Slides retain physical entity identity; grouping never merges
sources. Camera accepts at most centralized `MAX_CAMERAS`.

Desktop/tablet activation of an already selected group may cycle
`combined → main → secondary → combined`. On phone, selection moves between
physical member slides without a combined stop. Activity scope follows both
members on phone and the visible member in desktop solo mode.

The selected slide owns transport leases and audible presentation. A selected
combined group may hold one lease for each member, with one audio target.
Non-selected slides remain mounted but release leases into document retention.
One slide disables movement; multiple slides enable swipe and previous/next
arrows.

The arrows consume Camera's input-aware visibility signal. Fine-pointer hover
shows them only while Camera is hovered; touch reveals them for the shared
timer. Camera's video bar consumes the same visibility signal and may hold it
while a popover or direct manipulation is active. The arrows retain their
existing position and geometry, independent of the bar, connection, source,
or media state.

Multiple slides form a circular sequence. CameraOptics Motion owns boundary
transitions while Swiper retains stable slide geometry. Swiper loop and rewind
are not used because they can reorder Lit-owned elements.

## Loading and lifecycle

Swiper is dynamically imported only after lazy Camera has structural slides.
The first live session may start without waiting for Swiper; camera-free
layouts load no Swiper code.

Selection immediately transfers lease ownership. Reselecting a retained
camera reattaches its existing session-owned media; otherwise normal provider
connection starts once. The carousel never decides network budgets, retry,
expiry, or provider behavior.

During direct swipe, selection and lease ownership move when Swiper selects the
destination, while shared selection remains unsettled until Motion completes.
Activity consumers defer camera-specific work while unsettled.

The controller initializes once per container, updates only for structural or
responsive changes, and destroys on disconnection. Stale dynamic imports may
not initialize detached containers. The static single-slide structure remains
usable if optional carousel initialization fails.

## Slideshow

Camera may own slideshow timing and publish enabled, held, and countdown state
through camera-selection context. Slideshow UI belongs to external Stage
placeables and is never rendered over Camera.

The interval is 5, 10, 20, or 30 seconds and defaults to 10. Automatic advance
uses Camera's authoritative selection path so navigation, activity, leases,
and active scope update together. Manual selection restarts the full interval.
Alert takeover may hold advancement until its selection policy releases.

## Sizing and stability

- Carousel and slides fill the Camera-owned stage.
- Adjacent slides retain the 40px Swiper gutter exposing Camera's semantic
  background.
- Swiper never uses `autoHeight` or media metadata for sizing.
- The reserved stage ratio exists before Swiper loads.
- Swiper transforms only its wrapper; display zoom transforms only media inside
  a slide.
- Previous/next arrows remain vertically centered at their established
  symmetric inline positions at every width.

## Gesture and transition policy

One slide uses `allowTouchMove: false`. Multi-slide movement is arbitrated with
display zoom and native page navigation. `nested: true` supports Camera inside
another Swiper layout without a global gesture path.

Configuration selects `none`, `slide`, or `fade`; `slide` is the normalized
default. Swiper owns geometry and touch arbitration at zero transition speed;
Motion owns visible effects. Changing effect preserves selected camera and its
document-scoped session.

## Verification

Tests verify structural geometry, single-slide movement lock, circular
navigation, selected-only connections, retained media identity, cleanup,
camera-free lazy loading, and Chromium/Firefox/WebKit behavior. At desktop,
481–600px, and 480px-and-below widths they also assert that Camera contains no
buttons except previous/next arrows and no slots or overlay components.
