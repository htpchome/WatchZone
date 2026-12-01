# Phone Bottom-Sheet Contract

## Scope

Transient CameraOptics task and information overlays use a bottom-sheet
presentation on a physical phone. The current shared policy covers Suspend
Camera, AI Analysis, Tracking Details, Calendar, and activity/export Filter
surfaces. Tablet and desktop clients retain their existing centered-dialog or
anchored-popover presentations.

Physical client identity is authoritative for this product choice. A narrow
desktop card does not become a bottom sheet, and a phone does not lose the
sheet merely because it is in landscape orientation. This presentation policy
does not change Stage composition or media transport.

## Presentation and accessibility

- A phone sheet is a modal top-layer dialog attached to the bottom visual edge.
- The owning overlay keeps its established semantic surface role: information
  remains on the native dialog surface, while task surfaces remain solid.
- The sheet has rounded top corners, no bottom-edge border or radius, and owns
  bottom safe-area clearance because it touches a physical viewport edge.
- Every sheet retains its accessible dialog name and exposes a localized,
  icon-only close button with matching `title` and `aria-label`.
- Escape/cancel, the close button, and backdrop dismissal restore focus to the
  invoking control when that control still exists. Committing a calendar date
  or another action may close without moving focus back first.

## Gesture and animation lifecycle

The visible handle is the only swipe-dismiss initiation surface. Content keeps
native vertical scrolling and controls keep their ordinary touch behavior.
Dragging downward follows the pointer directly; dragging upward is clamped at
the fully open position. Release beyond the bounded distance threshold closes
the sheet, while a shorter drag settles it open.

Entrance, exit, and release settlement use the shared Motion boundary and its
reduced-motion policy. Pointer movement may write the direct-manipulation
offset once per frame, but it must not introduce a feature-owned tween loop.
The shared controller owns pointer capture, replacement animation,
disconnection cleanup, and exactly one semantic dismissal callback.

Desktop and tablet overlays must not pay for observers, global gesture
listeners, or repeated layout work. Their controller path remains inactive and
dispatches ordinary close behavior directly.
