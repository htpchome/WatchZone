# Stage Layout System Contract

## Scope and ownership

Python owns user-created Stage Designs, schema validation, revisions,
persistence, and future mutation permissions. TypeScript owns immutable
built-in Stage Design templates, responsive selection, rendering, placeable
loading, draft interaction, and placeholder preview. Built-in and user-created
designs validate into the same versioned document contract and use one
renderer. Lovelace YAML never stores the stage tree.

Built-in templates are frontend JSON assets because users cannot modify them.
They contain composition and geometry only. A small catalog adapter namespaces
their stable IDs and hydrates runtime inputs such as the card's current camera
configuration. Provider behavior, connections, and live state never enter the
template. User-created designs arrive from the backend catalog without a
second layout model.

## Placeable vocabulary

- A **module** is a major stage content system that may publish semantic slots.
  Camera, camera navigation, and the future events surface are modules.
- A **component** is a portable capability presentation placed in a compatible
  module slot. PTZ and two-way talk are components.
- A **container** owns logical grid placement. It owns no feature behavior.
- A **module stack** is a Stage-owned navigation container whose ordered child
  modules share one placement and display one at a time. It owns no feature
  data and its children remain independent placeables.
- A **slot** is a named placement surface. The contract includes `content`,
  `overlay`, `controls`, `footer`, `leading`, `center`, and `trailing`.
- A **presentation** is private rendering inside its owner. Camera live video is
  a camera presentation, not another module or component.
- A generic **panel module** gives a standalone component a grid placement and
  `content` slot. Panel owns no feature behavior or visual treatment. Components
  never sit directly on the raw Stage.

Modules and components are independently lazy loaded. Neither imports another
placeable. Shared behavior uses core contracts and typed context. Provider
mechanics remain below public provider resolvers.

## Version 4 schema

A Stage Design contains a stable ID, name, schema version, optimistic revision,
a `stageType` classification, one or more physical-client `profiles`, and at
least one responsive variant: `default` for wider containers, `phone` for
narrower containers, or both. `profiles` contains `standard`, `mobile`, or
both and controls which card lineup may select the design. A phone browser or
PWA always selects the compact `phone` variant. A Companion App phone or tablet
selects `phone` for a portrait or square app window and `default` with the
wide-short presentation for a landscape app window. The browser orientation
media state owns entry into that structural selection. The landscape commit
waits for stable host, visual-viewport, and safe-area geometry. A physically
narrow card may exit a stale landscape structure while the orientation signal
catches up, but transient dimensions never enter the landscape variant. Tablet
and desktop browsers remain container-responsive. Rotation never changes the selected mobile Stage
lineup or enters native fullscreen. `stageType` is one of `full`, `camera_only`, or
`minimal_camera_only`. The user-facing name of the last
classification is Minimal Camera Stage; it has one implicit built-in design,
so its standard and mobile lineups are not exposed in the card editor. Each variant
owns a root grid container. Grid coordinates are positive logical columns and
rows, never CSS pixels. Each grid row declares either `fraction` sizing for
shared remaining space or `content` sizing for intrinsic controls such as a
standalone camera navigation bar. This keeps fixed-height cards bounded without
assigning feature-specific layout behavior to Panel.

Store loading migrates schema-one designs, which predate Stage Type,
schema-two designs, which inferred client eligibility from variant presence,
and schema-three designs, which allowed only a root container. Migration
preserves client eligibility as explicit profiles and accepts the existing
flat placement tree as a valid version-four layout.
New saves and direct validation require the current schema, an explicit
classification, and at least one profile.

Container children are placements containing one nested container, module, or
module stack and one grid area. Nested containers own composition geometry
only; they provide a real shared layout and animation surface without importing
or coordinating their child placeables. A module stack contains an ordered,
non-empty list of module nodes. A module node contains its validated
configuration and optional named slots.
Slots contain component nodes with their own validated configuration. Node IDs
must be unique within a variant. Corresponding nodes use the same stable IDs in
both variants so switching variants preserves loaded custom elements and live
session leases.

The runtime mounts each component element as a light-DOM child of its owning
module and assigns the module's real native slot. It does not create an
external component layer beside or over the module. Only the explicit Camera
`overlay` slot grants overlay geometry.

The built-in Minimal Camera Stage contains one `minimal_camera` module. Its
runtime binding resolves the first user-facing camera item and, for an A/B
item, binds only its main camera. The module is independently lazy loaded and
uses the shared single-camera session and audio controllers without importing
the Camera module, carousel, zoom, resize, or capability controls. Its optional
mute, fullscreen, and picture-in-picture controls are direct lightweight
browser-media actions behind one explicitly toggled control menu. The menu is shown
only when at least one control or the optional source label is enabled and may
anchor at either upper corner. Its circular controls use the shared media
overlay surface and state contract; only their shape differs from the square
Camera controls. Activity integration is limited to the configurable
alert/detection outline and never loads takeover or navigation behavior.

The Minimal Camera Stage's default tap action is CameraOptics's Open Live View,
not Home Assistant more-info. It opens a draggable and resizable HA-glass live
dialog that reparents the same session-owned media element into the dialog and
returns it to the stage on close. Its footer offers a snapshot download from
the currently presented frame. The dialog does not instantiate the Camera
module or acquire a second transport. Future Full Stage designs may place
multiple independently configured minimal-camera modules without changing
that ownership boundary.

A component node may declare an optional logical `controlRegion` of `leading`,
`center`, or `trailing`. The renderer applies it only inside a `controls` slot;
an omitted value defaults to `center`. This is placement metadata owned by the
slot and is never passed through component configuration.

A component in an `overlay` slot may declare `overlayRegion` using the six-area
camera presentation grid: `top`, `left`, `media`, `right`, `lower`, or
`metadata`. The omitted default is `media`. An overlay component remains
intrinsically sized; the slot renderer, not the component, owns its position.
The runtime emits exactly one element for each of those six areas and no
parallel overlay-placement grid.

A card's Stage Type is the catalog gatekeeper. Only Stage Designs with the
selected classification are eligible for its lineups. Changing Stage Type
resets both physical-client lineups to that type's defaults so references from the
previous catalog cannot leak into the new one.

A Stage Flow is an ordered list of eligible Stage Design IDs for one physical
client profile. Cards have independent `default` (standard client) and `phone`
(physical mobile phone) flows. The first entry is
the landing stage and later entries are navigation targets. A design may appear
in both flows only when its `profiles` include both `standard` and `mobile`.
Flow validation rejects missing designs, incompatible profiles, duplicate IDs, and empty flows before
any placeable loads. A lineup must retain at least one selection; the editor
cannot remove its final entry. Lovelace configuration stores these ordered
references, never copies of the Stage Design documents.

The built-in `full` composition below the 600px container breakpoint is:

```text
root grid
├── camera surface container
│   ├── camera module
│   │   ├── overlay slot
│   │   │   ├── slideshow component (when enabled and multiple cameras exist)
│   │   │   └── camera-switcher component (when enabled and multiple cameras exist)
│   │   └── controls slot (responsive intrinsic-size dock)
│   │       ├── linked-light component (when configured)
│   │       ├── two-way-talk component (when enabled)
│   │       └── PTZ component (when enabled)
│   └── camera-navigation module
└── activity surface container
    ├── toolbar module (layout only)
    │   ├── leading slot
    │   │   └── activity-stack-navigation component
    │   ├── center slot
    │   └── trailing slot
    │       ├── PTZ-panel-toggle component (when PTZ is configured)
    │       ├── slideshow component
    │       ├── alerts/takeover component
    │       ├── active-stack filter component
    │       └── active-stack calendar component
    └── activity content region
        ├── media-list module stack
        ├── reviews module (initially active)
        ├── recordings module
        ├── exports module
        └── PTZ panel module (auxiliary backsheet; when PTZ is configured)
            ├── PTZ header
            └── content slot
                └── PTZ component in panel presentation
```

In the standard built-in Full Stage, containers 600px and wider move the same
stable linked-light and two-way-talk component nodes declaratively from
Camera's `controls` slot into the Toolbar module's `center` slot. The mobile
built-in Full Stage keeps both components in
Camera's `controls` slot in portrait and landscape, so rotating a physical
phone never relocates them into the activity toolbar. The activity-toolbar
placement uses each component's `standard` presentation and is independent
from Camera's media-overlay visibility timer. PTZ remains in Camera's trailing
controls region. This responsive relocation is a Stage-variant decision:
neither component chooses the breakpoint, imports its host module, or
discovers a sibling. Future Stage Designs may place either component in any
compatible slot and select its presentation explicitly.
The Toolbar center slot reserves the complete active-talk width
on its centerline. The inactive microphone remains centered in that reserved
width, while linked-light controls align immediately before the active pill
boundary with the shared gap and do not move when talk expands.

The built-in `camera_only` composition contains the same camera module and its
private overlay and controls slots, but no standalone camera-navigation or
media-list modules. Its normal camera switcher, slideshow, linked-light,
two-way-talk, and PTZ capabilities therefore remain available when configured.
Because Camera Only has no Toolbar destination, its linked-light
and two-way-talk components remain in Camera's controls slot at every size.

Spacing between root Stage modules uses `--wzc-stage-module-gap`. It is
independent from the outer card padding and defaults to half that padding's
responsive scale.

The controls slot feeds the shared `lower` area and owns shared gaps and
responsive wrapping for its three internal control groups. Its center group
remains geometrically centered while the leading and trailing groups flex
equally. The trailing group aligns to the lower area's edge without entering
the camera media-control rail. Components in that slot render at their intrinsic control size
and must not position themselves relative to sibling components or the Stage
center. Panels and transient notices may paint outside their dock item without
changing the dock's measured control geometry.

The overlay slot owns the six-area grid and its shared responsive rail
geometry. The `left` and `right` rails extend from the Stage's top edge through
the lower-control row, while `top`, `media`, and `lower` occupy the protected
center width between them. `metadata` spans the full Stage width beneath the
rails. Multiple components assigned to one area retain
document order and use the area's shared gap; components never position
themselves against a sibling. Controls-slot `leading`, `center`, and `trailing`
metadata partitions controls only inside the `lower` area and does not create a
second placement grid. The optional camera-switcher component occupies `top`, follows Camera's
shared overlay timer, and publishes selection intent through the same typed
camera-selection context as the standalone camera-navigation module.
The slideshow component precedes that selector in the same region and presents
Camera's shared countdown/hold state without owning its timer or selection. Its
idle surface is square; the active countdown/hold surface uses one stable wider
width so changing countdown digits cannot move the selector.
Additional-camera grouping remains inside Camera's private presentation. The
camera-navigation module and camera-switcher receive one group selection item
instead of importing group configuration or coordinating either member.
Review and recording modules in the built-in Stage consume the active
physical-camera scope published through context; overlapping grouped
recordings remain separate source rows. The independently loadable Events
module remains available to user-created Stage Designs.
Stage slots do not consume device safe-area insets. The Companion Full Stage
has one host-owned landscape exception: its top-layer Stage surface meets the
physical viewport edge and therefore owns the viewport safe areas. On Android,
that surface mirrors the larger system-UI inline inset onto both sides because
the WebView may expose only the occupied edge. Insets never enter slot, module,
or Camera-overlay geometry. Browser-native fullscreen remains independently
owned by the media presentation.

Module-stack selection state is owned by the Stage runtime and published through
typed Stage context; it is not owned by any child module. An independently
placeable activity-stack-navigation component consumes that context from the
Toolbar's leading slot. Separate action, filter, and calendar components occupy
the Toolbar's trailing slot and consume only the narrow contexts they need.
The Toolbar is layout-only and owns no activity, camera, or PTZ behavior.
The first stack child is the
initial selection. Switching disconnects the hidden child so it releases
subscriptions and timers, while a previously loaded custom element is retained
by stable node ID and reconnected if selected again. An unvisited hidden child
is not imported until selected. Navigation controls expose localized labels,
pressed state, and keyboard focus.

The PTZ panel is a dedicated auxiliary module outside the activity module
stack. Its content slot contains the independently loaded PTZ component. The
PTZ-panel-toggle component targets this presentation through narrow,
feature-neutral Stage context and toggles it without changing activity-stack
selection. The
module publishes availability for the active physical camera and owns the
current backsheet surface; the toggle does not know whether a future Stage
Design presents the same target as a backsheet, modal, or drawer. Closing the
surface reveals the still-selected activity module. Selecting an activity-stack
destination closes the PTZ surface even when that destination is already
selected. The PTZ panel owns its localized header and content rows; underlying
activity headings cannot paint through it. Activity filter and calendar
components remain visible but receive only neutral disabled state from the
module-stack context while an auxiliary surface covers the selected activity
module. They do not import or subscribe to PTZ presentation state. The PTZ
panel and toolbar never derive their geometry from one another.

The media-list stack's trailing calendar is module-aware. Reviews and Events use
review/event availability and their shared activity filters. Recordings uses
recording availability and hides filters that do not apply to recording ranges.
Only camera-scoped date selection crosses those independent module boundaries.
Each active media list owns a localized fixed day heading immediately above
its internal scroll viewport, so the native scrollbar begins below the
heading. Reviews and Events add labels at every day boundary and synchronize
the fixed heading as those boundaries cross the scroll origin. Recordings
displays the selected recording day and owns its available-day navigation. The
Stage runtime does not derive, position, or synchronize those feature-owned
headings.

## Runtime rules

- Structural validation completes before a placeable loads.
- Catalog and flow validation complete before structural rendering.
- Physical-client flows preserve an independent active stage selection, while
  responsive variant changes do not switch flows.
- Each placeable validates its own config at its lazy boundary.
- Unknown or failed placeables fail locally and do not block siblings.
- Responsive variant selection uses the card container's inline size. The
  shared profile separately classifies wider layouts with less than `600px` of
  available block size as `wide-short`; rendered content height never selects
  its own variant.
- Companion mobile is the narrow host-policy exception: authoritative browser
  orientation enters its `default` variant only after host, visual-viewport,
  and safe-area geometry settle. The Full Stage promotes its already-mounted
  Stage surface into the browser top layer and exposes the final structure only
  after the profile and geometry commit. A physically narrow card exits a
  stale `default` variant and top-layer surface immediately; resize dimensions
  never enter either.
- No Stage variant mounts before the first real layout-profile measurement;
  the runtime has no provisional default geometry.
- The built-in mobile Full Stage keeps two stable nested surfaces across its
  variants: Camera plus Camera Navigation, and Toolbar plus the activity
  content region. The latter contains the Reviews, Recordings, and Exports
  stack plus the independent PTZ auxiliary surface.
- Camera Navigation owns container-measured pages of consecutive, fully visible
  camera labels. Its controls and horizontal swipe advance exactly one page,
  while selection and resize reveal the page containing the active camera.
- In the `wide-short` presentation, the Activity surface is constrained to the
  Camera plus Camera Navigation surface height; its active media list owns the
  internal scrolling and cannot extend the Stage row.
- Variant changes reuse records by stable node ID and compatible type.
- Module-stack selection is local runtime interaction state and is not written
  into the saved Stage Design.
- The renderer never owns media sessions. Moving or replacing a presentation
  surface follows the lease and attachment rules in
  `docs/live-session-lifecycle.md`.
- Stage Designer previews use placeholders for live media and provider-heavy
  content; designing a layout must not create camera connections.

## Persistence and designer boundary

`StageDesignStore` uses Home Assistant's atomic `Store`, validates before
replacement, and increments revisions optimistically. A stale expected revision
must fail rather than overwrite another editor. Invalid stored entries are
isolated so they cannot prevent valid designs or integration setup.

The future Stage Designer is desktop/tablet only and may use GridStack behind a
small designer adapter. GridStack data is interaction state, not the persisted
schema. The runtime renderer and ordinary cards must not import GridStack.

The Stage Designer edits user-created backend documents only. Built-in frontend
templates are selectable but immutable. Export, copy, or customize operations
must create a new backend-owned design rather than mutating a built-in asset.

## Editor-only sorting

Reusable ordered editor tiles use a local Pointer Events/pointer-capture path
inside the lazy editor graph. They do not rely on document-level drag matching,
which cannot identify internal elements after Home Assistant's nested shadow
roots retarget events. Keyboard reordering remains a first-class path and
reduced motion removes reorder animation. The generated editor entry has a
20 KiB gzip release budget with a build-validation safety margin.
