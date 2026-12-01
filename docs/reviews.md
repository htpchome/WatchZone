# Reviews Module Contract

## Identity

- Reviews is the Stage module and provider-neutral feature name.
- Alert and Detection remain review classifications supplied by providers;
  they are not separate module identities.
- The Reviews module is independently lazy-loaded and consumes the normalized
  backend Reviews service. It does not import Events or another placeable.

## Reviewed state

- A review tile exposes its reviewed state as a compact labeled control in the
  tile metadata area; it does not obscure the thumbnail. Its visible label
  names the current state while its accessible label names the toggle action.
- Reviewed uses CameraOptics's canonical success base (`#43a047`); unreviewed uses
  its canonical warning base (`#ffa600`). Themes do not replace those status
  colors. Both use a short outline pill with a checkmark; unreviewed adds a
  plus sign. The visible pill remains compact in the standard tile while its
  touch and keyboard target remains at least 44 logical pixels. Adjacent AI
  analysis and information icons remain neutral controls and do not inherit
  either review-state color.
- Activating the control updates the local review immediately, calls the
  provider-neutral backend mutation, and rolls back with one toast if the
  provider rejects the change.
- Opening a Review video marks an unreviewed item as reviewed through that same
  mutation path. Snapshot viewing does not change review state, and opening an
  already-reviewed video does not issue a redundant mutation.
- The mutation requires camera-control permission. Providers translate the
  CameraOptics review ID and desired boolean into their own authenticated API.
- Review filtering and realtime reconciliation consume the same updated item;
  a second tile-local state model is not permitted.

## Presentation

- Reviews shares the activity-list presentation primitive with Events while
  retaining its own loading, filtering, mutation, and playback orchestration.
- The card editor presents the shared Reviews and Events history window under
  Reviews as Days of Reviews to Display. The persisted `event_history_days`
  value continues to bound both modules while Events remains available.
- Reviews also owns the editor controls for thumbnail preview, object and
  classification badges, and zone display. These controls use divided rows in
  the Reviews disclosure rather than a separate Display Settings section.
- When thumbnail preview is enabled, a fine-pointer hover or a stationary touch
  long press over the thumbnail presents the same time-lapse preview. Touch
  movement, scrolling, cancellation, or release clears it, and a completed
  long press does not also open the recording.
- Review and Event tiles use the shared media-tile surface tokens. Fine-pointer
  hover darkens the active theme surface slightly without changing touch or
  keyboard behavior.
- The standard activity-tile presentation uses one shared grid for
  Reviews and Events: the thumbnail spans both rows, badges occupy the top
  strip, and metadata, optional analysis/export state, and actions occupy
  independent columns below. Optional Review content must not displace the
  metadata column. Reviews maps the measured Stage presentation to three tile
  presentations while retaining the same item model and typed intents:
  `regular` uses Standard, `compact` uses Compact, and `wide-short` uses Compact
  Dense. Compact formalizes the existing sub-480px placement and hides direct
  export, download, and snapshot actions because those actions remain available
  in the recorded-media drawer. Compact Dense retains that placement with a
  smaller 16:9 thumbnail and tile height so the short landscape activity rail
  can expose more Reviews. It omits zone metadata and presents reviewed state
  as an icon-only circular control while preserving its accessible action name
  and 44-pixel touch target. Any individual Review tile narrower than 320 pixels
  uses that same circular reviewed-state presentation, based on the tile rather
  than the viewport. Icon-only AI and information actions retain distinct,
  non-overlapping touch targets. A narrow tile container may still apply
  Compact placement as a responsive fallback regardless of its Stage
  presentation.
- Reviews and Events group tiles by the Home Assistant-localized civil date.
  Each date heading remains at the top of the list viewport while its tiles
  scroll beneath it; the next heading pushes it away at the group boundary.
  After the viewport has moved by approximately two rendered tile heights, a
  labeled Top action floats at the bottom center of the visible viewport and
  smoothly returns only that module's internal viewport to its beginning.
  It is not appended to the collection and remains hidden when the list cannot
  scroll. Reviews, Events, Recordings, and Exports share one lifecycle owner
  for this visibility state, so switching the retained module stack back to a
  viewport at its beginning clears a previously visible Top action without
  requiring another scroll gesture.
- The first visible Reviews batch is fully enriched before publication. Action
  availability must not pop in through a second summary-to-detail tile render
  or remain incomplete when that follow-up request races; older history may
  continue paging after the complete first batch is visible.
- Filter facets use a separate lightweight metadata index for the complete
  configured history window. Calendar availability instead uses the provider's
  compact civil-day summary across its retained Review history; it never loads
  historical Review rows merely to discover dates. Both remain independent of
  how many enriched tiles the user has scrolled through. Selecting a date
  outside the configured history window loads only that civil day's enriched
  Reviews, with DST-safe bounds in the Home Assistant-selected time zone.
  Selecting an in-window date or facet continues paging until its matching
  results are available, without replacing visible tiles with summary data.
- Appending or merging an older tile page preserves the current visible tile as
  the list's scroll anchor. Virtualization must not reset the rendered window
  or move the user upward when grouped-camera pages interleave.
- An in-progress Review exposes no export, download, or snapshot actions. Its
  complete applicable action set appears only after the provider marks the
  Review complete.
- An in-progress Review keeps one stable thumbnail resource identity across
  reconciliation. Wall-clock duration and metadata revisions must not reload
  the same thumbnail. A failed resource is retired by item ID and URL, falls
  back without leaving broken-image text visible, and is tried again only when
  the provider publishes a different media URL.
- Their shared camera-scoped filter retains distinct category headings and
  presents each category's choices as wrapping pills. Native radio semantics
  preserve single selection, while labels and zones remain multi-select
  checkboxes available to keyboard and assistive-technology users.

## Live activity takeover

- The Camera module consumes the same normalized realtime Review activity used
  by its live highlight. It retains one ordered active-review set across every
  configured camera; the Reviews module and camera-navigation presentation do
  not create parallel activity state.
- Realtime activity is subscribed and normalized by the owning Python provider
  capability. The browser consumes the authenticated provider-neutral
  CameraOptics subscription and never parses Frigate MQTT or subscribes to a
  provider's Home Assistant WebSocket commands directly.
- Dashboard detachment pauses the card subscription without discarding the
  current takeover. The backend retains one shared provider channel and its
  active-review replay state for a bounded navigation grace period. A
  replacement card created after cross-dashboard navigation receives the
  ongoing alert immediately, while an end received during the absence removes
  it before replay. A reconnected card also reconciles its retained state
  against an authoritative, cache-bypassed Review summary.
- Full Camera and Minimal Camera presentations consume that same retained
  channel. Minimal Camera preserves its lightweight outline state across a
  same-card detach and consumes backend replay when Home Assistant creates a
  replacement card; it does not load the full takeover controller.
- Card configuration selects Off, Alerts Only, Detections Only, or Both and
  separately selects whether takeover starts enabled. The runtime toolbar
  toggle is session state and resets when the card is recreated.
- One eligible activity owns takeover until it ends. Later activity remains
  visible on the camera-navigation buttons and is handled oldest-first after
  the current activity ends. When no eligible activity remains, Camera returns
  through the shared selection path to the user's prior camera.
- A manual camera selection immediately overrides the current takeover, becomes
  the new return camera, and leaves takeover enabled for the next new eligible
  activity. Already-active reviews do not reclaim selection after that manual
  override.
- Alert is the stronger visual classification when one camera has both active
  classifications. Its navigation indicator uses the fixed activity Alert
  semantic; Detection uses the fixed activity Detection semantic.

## Export workflow

- Every Review tile, whether classified as Alert or Detection, exposes an
  Export action. Events do not gain this action. Recordings expose a distinct
  Export Segment action only after the user activates and bounds a recording
  selection in the media viewer.
- The shared Exports feature owns the reusable naming dialog and job lifecycle;
  Reviews owns its pending Review identity and feedback presentation. The
  shared activity-list primitive only renders the optional action and emits a
  typed intent; it does not call the Exports module or a provider.
- Opening the dialog requests the provider-prepared default title for the
  Review's complete media range, including configured pre- and post-capture.
  The title is editable. Cancel performs no mutation. Confirmation closes the
  dialog immediately and starts the provider-neutral export workflow.
- The originating Review tile owns export feedback beneath its generated
  analysis area. Providers with numeric progress use Home Assistant's progress
  bar; Frigate 0.17 exposes only an active state, so it uses a themed status
  bubble with `ha-spinner`. Completion replaces progress with a short-lived,
  themed success or failure bubble.
- Review playback and download are distinct URLs. The download action uses the
  provider-normalized attachment URL and must not navigate to the playback
  resource.

## Generated analysis

- Providers may normalize an optional generated-analysis title, description,
  confidence score, and concerns onto a Review. Provider response shapes do not
  cross the backend boundary.
- Frigate supplies these values from review metadata. They participate in the
  review revision so analysis generated after initial detection replaces the
  existing Review presentation during realtime reconciliation.
- Only Reviews presents generated analysis. A Review with both values displays
  a compact title action with the creation icon; activating it opens a small,
  keyboard-accessible dialog containing the title and description. Reviews
  without complete analysis display no action. Events neither receive nor
  reserve presentation space for review analysis.
- Selecting a camera begins with a cache-bypassed authoritative Reviews query.
  This recovers a draft that began while another camera was active without
  changing the realtime notification path or its fallback reconciliation.
