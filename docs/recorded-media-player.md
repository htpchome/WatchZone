# Recorded Video Viewer Contract

This document is normative for alert, event, snapshot, and hourly recording
viewing. Recording discovery and grouping are governed by
`docs/recordings.md`; this viewer owns playback after a range is selected.

## Ownership

- `frontend/src/features/media-viewer/` is the application-feature boundary.
  Its recorded player owns one ephemeral recorded-media element, transport
  selection, startup, failure fallback, and cleanup. It is not a UI primitive
  or Stage placeable.
- Shared viewer lifecycle, playback, content, actions, and information remain
  at that feature root. `draggable/` and `bottom-drawer/` are peer concrete
  presentation-shell boundaries. A disabled future editor choice does not
  justify a placeholder source folder or implementation.
- The recorded-video viewer owns viewer lifecycle, notices, and the temporary
  live-audio mute lease. Shared dialog content owns the header, media,
  information, notices, and footer actions. A concrete presentation shell owns
  geometry and its associated interaction lifecycle only. Requests carry an
  `event`, `export`, `review`, or `recording` presentation identity; selection
  of that identity is independent of the configured draggable or bottom-drawer
  shell and of the shared playback engine.
- Recorded-video viewers and presentations are not Stage placeables and do not
  enter the retained live-session pool.
- Live and recorded video share media presentation primitives: overlay
  geometry, control sizing, touch behavior, zoom, fullscreen, and
  Picture-in-Picture boundaries. They do not share a playback/session engine;
  live sessions are retained and recorded sources are finite and ephemeral.
- The bottom drawer composes those same primitives and recorded player. It does
  not add a parallel content tree or control overlay.
- Normalized activity requests may carry presentation-independent metadata,
  snapshot and Review variants, downloads, and a short-lived typed Review
  export intent. Each concrete presentation decides where to place the shared
  information component; the draggable dialog places it beneath the media.
- Providers normalize media URLs into provider-neutral playback sources. UI
  modules and shared tiles do not construct provider-specific URLs.
- Snapshot actions reuse the configured viewer shell and render the
  authenticated still image directly. They do not create a video player or
  acquire a temporary live-audio mute lease.
- After the card connects, it warms the lightweight viewer and configured
  presentation shells without mounting them or loading a media engine. The
  first activation therefore retains its open intent and can present the
  loading surface immediately; video transport remains demand-loaded.

## Playback selection

- Sources identify `file` or `hls` transport and include their content type.
- The provider supplies a preferred transport. Candidates using that transport
  are attempted first while retaining provider order within each group.
- Each candidate is attempted sequentially. CameraOptics never races multiple
  recorded transports.
- Outside Home Assistant Catalyst, HLS.js is preferred when the browser's
  managed media path supports it; native HLS is the fallback when it does not.
  This keeps adaptive playback observable and recoverable on constrained
  connections without replacing provider-selected HLS with a file transport.
- Managed HLS startup uses a bounded buffer. Fatal startup failure advances to
  the next provider source without adding transport-owned recovery attempts or
  retrying the same source through native playback.
- Seeking may jump directly to unbuffered media. Managed HLS resumes fragment
  loading when the media element begins that seek so iOS does not leave the
  requested target suspended; the browser requests the target segment rather
  than downloading the intervening range.
- Managed Home Assistant-proxied Frigate playback removes inherited manifest
  signatures and obtains a short-lived Home Assistant signature for each exact
  playlist, init-file, and segment request. Repeated requests reuse the exact
  signed URL within a bounded player-owned cache. Provider credentials remain
  outside browser URLs.
- Home Assistant Catalyst may use HLS sources through native playback only. It
  must not load HLS.js or fall back to a direct file source.
- A bounded readiness timeout advances to the next candidate. Final failure is
  reported through the shared toast system, never inline over the media.
- Every recorded video presentation, including Review, Event, Recording, and
  Export, uses the same dark media canvas while its source loads. It does not
  paint a snapshot or thumbnail poster in the player. Centered localized
  loading text and a Motion-owned spinner remain visible until playback is
  ready; a final playback failure clears the loading presentation while the
  shared toast reports the error. Activity tiles retain their own thumbnails.
- Replacing or closing playback destroys HLS.js, removes the source, and
  releases the browser media element immediately.

## Interaction and audio

- Any non-action area of a playable activity tile opens the recorded-media
  viewer. Download remains independent; snapshot actions open the still image
  in the same viewer shell.
- The current information area is a deliberately distinct solid-task surface
  within the glass viewer shell. It presents classification and object badges,
  camera, localized day/date and time, duration, objects, zones, and
  provider-normalized activity confidence. AI-analysis confidence remains
  separate. On narrow containers its metadata reduces from four columns to
  three with tighter panel padding and grid spacing. Supported actions occupy
  a transparent, consistently sized footer beneath the solid information
  surface, on the same visual row as the dialog-owned resize handle. Footer
  actions use enlarged touch targets and follow the Review tile order: export,
  download, then snapshot or video variant. The metadata surface retains an
  additional logical leading inset so its badges and fields do not visually
  collide with the dialog edge at compact widths.
- An alert or detection without an end time is visibly marked as in progress.
  A closed alert also retains that marker while recording playback remains
  unavailable. Its tile remains actionable: activation immediately opens the
  provider-normalized review preview or thumbnail, while the owning activity
  controller performs a short, bounded playback reconciliation in the
  background. Once sources arrive, later activation uses recorded video.
  Failure to obtain a source produces a warning toast rather than a dead
  interaction.
- The recorded video opens with autoplay requested, `playsinline`, muted audio,
  and the shared CameraOptics transport. Browser-native video controls remain
  disabled so every recorded presentation has the same interaction contract.
- The shared recorded-video player renders one persistent transport row
  directly below the video for Reviews, Recordings, and Exports in both viewer
  presentations. Its order is play/pause, seek, time, mute with volume,
  browser fullscreen, then a More menu containing Picture-in-Picture, Cast, and
  AirPlay in that order. Cast uses the standards-based Remote Playback prompt
  outside iOS; iOS Remote Playback is not presented as Cast because its native
  route picker is AirPlay-oriented. AirPlay uses WebKit's native playback-target
  picker. A future Google Cast integration on iOS requires an explicit native
  bridge. Each action is enabled only when its correct browser API exists, and
  none introduces provider or presentation coupling. Picture-in-Picture is
  gated by the callable API exposed by the current browser surface rather than
  by operating-system family, so Android Chrome can enable it while an Android
  Companion WebView without that API disables it. AirPlay additionally requires
  an active native/direct media URL. On WebKit ManagedMediaSource clients,
  CameraOptics keeps hls.js playback local and provides a signed,
  permission-checked CameraOptics HLS boundary as the receiver-loadable
  alternative, with direct MP4 retained behind it as a fallback. The backend
  carries provider authentication upstream and rewrites every child playlist,
  init file, and segment to its own independently signed URL. It neither
  transcodes nor buffers the complete recording.
  AirPlay availability is owned by the prepared receiver source, not inferred
  repeatedly from WebKit's mutable current-source DOM. The route control
  therefore remains available while wireless playback is active and after
  WebKit detaches its local ManagedMediaSource, including across mute changes.
  Each newly opened recorded video begins with AirPlay denied so an existing
  system route cannot claim different media without a new explicit AirPlay
  action. Opening WebKit's route picker enables AirPlay for that media but does
  not change audio state. CameraOptics unmutes and starts the media only after
  WebKit reports an active wireless playback target. hls.js owns the
  ManagedMediaSource streaming, eviction, AirPlay handoff, and return lifecycle;
  CameraOptics does not detach or reattach its media source. Direct file playback already
  provides its own receiver-loadable URL. The persistent row does not
  participate in an overlay timer. The row remains in normal document flow so
  the resize handle, recording scrubber, metadata, and other content move below
  it rather than being covered by it. A future non-native rotated fullscreen
  presentation may explicitly present this same shared transport as an overlay,
  but that unimplemented presentation does not alter the default contract.
  The transport grid owns the spacing between neighboring control groups;
  individual groups do not add compensating inline margins.
- Muting preserves the last nonzero volume. Unmuting restores that value, or
  full volume when no prior audible value exists. While muted, the range shows
  zero rather than an inaudible stale value.
- At the canonical narrow hard stop (600 CSS pixels), the volume range becomes
  a vertical, bottom-to-top popover connected directly above the mute control.
  The range is centered over the mute control, and the popover rounds only its
  exposed top corners while its lower edge remains flush with the control.
  Unmuting opens it, muting closes it, fine-pointer hover or focus reveals it
  while audio is unmuted, and a touch long press reveals it without changing
  mute state. The connected hit area lets a pointer travel from the button onto
  the range without dismissing it. The volume popover and More menu each close
  after 2500 milliseconds without interaction. They share one owned inactivity
  timer because the two surfaces are mutually exclusive; active volume dragging
  suspends dismissal and subsequent interaction restarts the interval. Every
  layout uses 24 CSS-pixel icons inside
  44 CSS-pixel minimum control targets; narrow layouts never shrink controls
  intended for touch. The shared transport uses no vertical bar padding, so its
  overall height remains 44 CSS pixels at every width, and uses equal inline
  padding at both edges. The narrow volume popover is 128 CSS pixels tall so
  touch adjustment has sufficient travel. Browsers such as iOS that do not
  permit script-owned per-element volume omit the custom range rather than
  presenting a control that cannot change playback; mute remains available and
  device volume remains owned by the operating system. This policy uses the
  centralized physical-client profile because an iOS WebView may temporarily
  echo a scripted volume assignment before playback restores the system-owned
  value.
- The transport timeline previews its value locally while the pointer is
  dragging and commits one media seek when the range control changes. It does
  not assign `currentTime` for every intermediate pointer position and thereby
  churn provider byte-range requests.
- Recording-hour video exposes one persistent stepped playback-speed control
  in a labeled lower-right footer row beneath the scrubber, with slower and
  faster actions around a compact `ha-dropdown` rate trigger. Its direct-rate
  items use `ha-dropdown-item` and the Home Assistant `wa-select` event
  contract. It does not overlap the video or timeline. Each new media request
  starts at `1×`; the supported
  forward rates are `0.25×`, `0.5×`, `1×`, `2×`, `5×`, `10×`, and `25×`.
  The dropdown permits direct rate changes while the adjacent buttons step
  through the same ordered set. Segment previews retain the current viewer
  rate. When a browser rejects `25×` as a native media rate, CameraOptics combines
  the highest supported native step with frame-timed forward advancement to
  preserve the requested effective rate. Reverse playback is excluded because
  browser and HLS implementations do not support it consistently.
- The recording player owns one footer surface behind both the scrubber row
  and playback-speed row. The scrubber remains transparent so translucent
  theme colors are painted once rather than producing a darker stacked band.
- Recorded media uses the shared bounded display-zoom controller and shared
  browser fullscreen and Picture-in-Picture capability boundaries. The PiP
  path retains the Firefox native-control suppression refresh used by live
  video. Double-click and double-tap perform CameraOptics display zoom; the
  captured double-click default prevents the native video element from
  replacing that action with fullscreen.
- While a recorded-video viewer is open, live CameraOptics video in the same
  document is temporarily forced muted through the media-session manager.
- This forced state never changes a camera's explicit mute preference. When the
  final recorded-media container closes, each live presentation recomputes its
  effective mute state from the preserved preference and browser autoplay
  policy.
- Multiple viewers use owner-based mute leases; closing one cannot restore
  live audio while another remains open.
- Recording-hour requests may carry a normalized wall-clock timeline. Only
  those requests render the persistent scrubber below the `16:9` video. Its
  play/pause action is additive: the existing video transport, seek, mute,
  volume, fullscreen, and Picture-in-Picture controls remain intact. Reviews
  and Events do not receive the recording scrubber.

## Recording segment selection

- The recording scrubber remains an ordinary seek control until the user
  explicitly activates segment selection from the dialog footer. The
  recording footer places that action before the full-recording download
  action. Activation does not remove or replace the existing video transport.
- Segment state, preview bounds, and download orchestration belong to the
  media-viewer feature. The Recordings Stage module does not manage handles or
  construct download URLs.
- Selection starts at the hour boundaries and uses independently operable
  start and end handles. Pointer movement and keyboard arrows adjust to one
  second; Shift+Arrow adjusts by ten seconds. Every handle and current-time
  readout includes seconds.
- The square-ended timeline extends five minutes before and after the loaded
  recording hour while segment selection is active. Handles may select that
  adjacent context; Reset returns them to the original hour boundaries.
- Reset restores the complete hour, Cancel returns to the ordinary scrubber,
  Preview asks the backend for provider-normalized playback sources for the
  selected timestamps, and Download asks for the corresponding authenticated
  path. Export Segment prepares the provider title and opens the shared editable
  export naming dialog for the same selected wall-clock range. Cancel performs
  no mutation; confirmation starts the persistent-export workflow without
  routing through or mutating the Exports Stage module. Result toasts remain
  inside the recorded-media modal.
- While selection is active, its heading and instructions span the complete
  panel width. The selected time summary and action group occupy the row below
  so actions cannot squeeze the explanatory copy into a narrow column.
- Segment downloads preserve gaps as provider truth. The backend resolves the
  selected wall-clock range through the owning provider, and unavailable time
  is skipped by that provider rather than synthesized in the browser.

## Draggable viewer

- The viewer uses a manual popover on a non-modal browser dialog and supports
  Escape and a labeled close control. The popover top layer keeps its
  viewport-relative geometry outside card clipping, transforms, and filtered
  containing blocks while activity tiles remain actionable behind it. Browsers
  without the Popover API retain the non-modal dialog presentation as a
  deterministic fallback.
- Only its header initiates pointer dragging. Controls in the header do not.
- The viewer is clamped to the viewport while dragging and after viewport
  resize. Its maximum dimensions preserve an on-screen close path.
- The viewer initially matches the visible live camera stage dimensions when a
  stage is available while retaining the browser dialog's viewport-relative
  default opening position. It provides a diagonal bottom-right, pointer- and
  keyboard-operable resize handle. The handle's full touch target owns the
  outer dialog corner while its triangular grip artwork is inset so either a
  rounded or square themed corner remains legible. Resizing is clamped to the
  visible viewport and preserves the header close path.
- The non-blocking dialog has no visual scrim because activity tiles remain
  directly actionable while it is open. An activity-tile activation may
  replace the current media without closing the viewer; any other click outside
  the dialog closes it before the background action runs.
- Its shell uses the same Home Assistant native dialog surface, matching
  backdrop filter, radius, and shadow as the AI analysis presentation. The
  media canvas remains independently dark.
- The player viewport is always `16:9`. Only the diagonal bottom-right resize
  handle changes its dimensions, and width and height remain locked to that
  ratio. The header sits directly above the player; the container owns side and
  bottom padding, while the player owns no viewer spacing.
- The recorded transport uses pointer events, shared responsive sizing, and
  touch-focus release. Safe-area insets apply only when a presentation actually
  reaches the physical viewport edge, such as native fullscreen. WebKit
  Picture-in-Picture is not treated as fullscreen and therefore cannot add
  safe-area height to the in-flow transport.

## Bottom-drawer viewer

- `recorded_media_player_type: bottom_drawer` selects one shared drawer for
  Review, Event, Recording, Export, and snapshot requests. The default
  `draggable` value preserves the draggable presentation on non-phone clients.
  Physical phones always resolve recorded media to the bottom drawer regardless
  of the stored editor choice.
- The drawer is a CameraOptics-owned manual popover on a non-modal browser dialog,
  with a non-modal dialog fallback where the Popover API is unavailable. It has
  no scrim, does not light-dismiss, and does not prevent interaction with Home
  Assistant navigation or other content outside CameraOptics. Escape does not
  dismiss the drawer.
- The drawer enters from the physical bottom edge through the shared Motion
  boundary. It is horizontally centered on the owning card and uses the greater
  of the card's inline size or `768px`, then clamps to the visible viewport so a
  physical phone is never forced wider than its viewport.
- The header and pull handle remain fixed. The content region grows up to the
  safe visible viewport top, opens at 82% of the visible viewport height, and
  owns any required vertical scrolling. Media, metadata, and actions remain
  top-packed rather than stretching across unused drawer height. The drawer
  shell is not resizable.
- Video and snapshot requests provide a separate pull-down media handle in
  normal flow directly beneath the media. The recorded player starts with the
  same stable `16:9` stage geometry as live video; a source's intrinsic ratio
  informs media fit and pan bounds but never changes that initial viewport.
  The handle expands the fixed-width stage until the rendered footer boundary
  is reached and follows the pointer without programmatic body scrolling.
  Recording-hour presentations slot the handle between the video viewport and
  their scrubber or segment workflow. Video and snapshots each compose the
  shared display-zoom boundary inside their own media player, so draggable,
  drawer, and live presentations support the same pointer, keyboard,
  double-activation, base-fit, and bounded-pan behavior. Media-height pointer,
  keyboard, and double-activation reset behavior remains owned by the shared
  media-stage resize controller rather than by zoom or a drawer-only player.
- The draggable shell does not participate in drawer media geometry. The
  drawer changes only the stable viewport ratio. Until the expanded stage
  reaches the source's intrinsic ratio, media remains contained and centered.
  Expansion beyond that ratio emits the same centered base presentation scale
  used by live video. The shared display-zoom controller is the sole owner of
  the resulting transform, user zoom, pan, focal point, and bounds; the drawer
  never installs an intrinsic surface mode or a compensating transform.
- Double-clicking the drawer header toggles its preferred inline size between
  its card-derived width and the canonical `1280px` stop when the visible
  viewport permits it. The viewport clamp remains authoritative on smaller
  screens.
- The rendered footer boundary defines each media-resize gesture's maximum.
  The footer action row remains pinned to the drawer's bottom edge while media
  and information stay top-aligned. Video and snapshot growth stops when the
  handle reaches that action area; further pointer travel cannot scroll the
  body or change presentation.
- Recorded video retains the last valid intrinsic media ratio through
  transient zero-dimension reports while its viewport is resizing. Those
  reports must not reset the intrinsic surface or expose a fallback-fit frame.
- The localized top-left close control and a downward drag beginning on the
  pull handle are the only dismissal paths. Releasing before the bounded close
  threshold settles the drawer back open; crossing it animates the drawer out
  and closes it. Gesture and animation ownership ends when the shell
  disconnects.
