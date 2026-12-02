# Camera Actions

This document defines ownership and lifecycle rules for camera actions. The
private live presentation remains media-only. Camera's surrounding video-bar
adapter binds working actions through the narrow active-camera `controls`
contract without importing a live connection adapter or duplicating action
policy.

The contract follows the focused physical camera, including within a camera
group. It publishes capability and pending state with commands for snapshot,
suspend/resume, volume, Cast, AirPlay, Picture-in-Picture, and fullscreen.
Light, PTZ, and two-way-talk remain independently owned capability components;
their presentation must consume the same active-camera session rather than
copying their behavior into a generic button bar.

## Snapshot

The live presentation owns browser frame capture and exposes it through the
active-camera control contract. Capture uses the active decoded video at its
native dimensions, encodes one JPEG, and immediately releases the temporary
canvas and download URL. It does not start, stop, or replace a media session.
Snapshot availability is false until the active video has current image data.

## Picture-in-Picture

- `picture-in-picture.ts` owns browser capability detection and native-control
  suppression. Recorded media may invoke its explicit custom PiP action.
- Live Camera suppresses native video affordances and exposes PiP capability,
  active state, and a toggle command through typed session context. The Camera
  video-bar adapter renders the custom action while browser API logic remains
  outside connection adapters.
- Every video is suppressed before it is connected or painted. Video elements
  are not pointer hit targets; the parent media surface owns zoom and pan while
  the controls overlay owns action input. This prevents a transient browser
  video affordance from receiving a click intended for a CameraOptics control.
- WebRTC media readiness reapplies suppression through the PiP helper and
  performs one coalesced geometry refresh. This accounts for Firefox creating
  its native PiP toggle after the video is mounted without adding carousel or
  connection-adapter knowledge of browser controls. HLS retains its existing
  pre-attachment suppression path.
- Firefox's browser-native PiP toggle can consume pointer input before page
  content receives it. CSS stacking is therefore not a reliable fallback; if
  Firefox is configured to ignore a site's PiP opt-out, page code cannot
  guarantee that an overlapping author control receives the click.
- Carousel containers do not detect, enable, suppress, or invoke PiP.

## Suspend and resume

Suspension is a provider capability, not a live transport capability:

1. Camera and Minimal Camera observe runtime state through
   `CameraRuntimeController` solely to gate media lease acquisition. They do
   not render confirmation or suspended-state UI over video.
2. `features/camera_runtime.py` owns commands, optional resume deadlines,
   restart reconciliation, and scheduled retries. It does not own or infer the
   actual suspended state.
3. `providers/<provider>/camera.py` translates the normalized operation into the
   provider's public Home Assistant contract. The Frigate provider currently
   uses `camera.turn_off` and `camera.turn_on`.
4. The active-camera control contract may issue normalized commands through
   `CameraRuntimeController`; live presentation does not import provider code
   or issue provider commands.

## Audio

Mute intent and the last audible volume are document-scoped, per-camera user
preferences owned by the media-session manager. Setting volume to zero mutes.
Unmuting after zero restores the last positive volume for that camera, or full
volume when no earlier preference exists. Temporary forced mute reasons do not
overwrite either preference. A future slider may display zero while effectively
muted without losing the stored audible value.

The video-bar adapter owns tap, long-press, hover, and dismissal timing. Tap
toggles mute and displays the slider. Unmuting restores the last positive user
volume, or full volume when none exists. Long press displays the slider without
changing mute. Fine-pointer hover displays it only while hovered; touch uses
the shared 2.5-second dismissal timer. Those rules call session commands and
must not enter audio or live-connection controllers.

The selected provider is the sole authority for actual suspension state. For a
Frigate-owned entity, the Frigate integration's reported camera state determines
whether the camera is suspended. Other providers must implement their own truth
behind the same normalized contract. Frontend state and persisted CameraOptics data
must never override provider truth.

Only an optional UTC resume deadline is persisted. If a provider restart or an
external action resumes the camera before that deadline, CameraOptics accepts the
provider state and removes the obsolete timer; it does not re-suspend the
camera. If the provider is temporarily unavailable at the deadline, resume is
retried at a bounded one-minute interval until it succeeds or the integration
unloads.

Suspending discards the frontend media lease. Resuming creates a fresh live
connection rather than attempting to reuse a stream that may be stale.

Every runtime command and provider state change is broadcast to all subscribed
cards. A suspend or resume initiated in one browser therefore updates the
presentation and media lifecycle in every other open browser without a refresh.
The Minimal Camera module subscribes to this same normalized runtime state even
though it does not expose suspend controls. While suspended it discards its
media lease and retains only its ordinary media fallback for every configured
connection type.

Suspension does not invalidate camera configuration. In particular, a Frigate
camera that is currently turned off may still resolve its stable go2rtc source
identity for the editor. Runtime suspension blocks lease acquisition and live
presentation; it does not remove Frigate go2rtc from the connection selector.

The frontend runtime controller observes Home Assistant connection readiness.
Its subscription disables the WebSocket library's automatic resubscribe so
there is exactly one reconnect owner. The controller retains the last provider
snapshot while Home Assistant is unavailable and creates one fresh runtime
subscription when the connection becomes ready. If Home Assistant reports the
connection ready just before CameraOptics's WebSocket commands finish registering,
the controller preserves that snapshot and uses one bounded, cancellable retry
schedule. Success, entity changes, disconnect, and element teardown cancel the
schedule. This avoids both duplicate subscriptions and a one-shot retry racing
integration startup. Live
media reconnection and runtime-capability resubscription remain separate; a
media reconnect must not erase or infer suspend support.

Runtime updates are driven by Home Assistant state events. A provider may also
declare a reconciliation interval when its external control surface does not
reliably produce an event for every change. The backend runs at most one monitor
per entity, regardless of the number of cards or browsers, and only while that
entity has subscribers. The Frigate provider uses this fallback so changes made
directly in Frigate are reflected without navigation or refresh.

Every Home Assistant state listener in the runtime service is an explicit
`@callback`. This is a thread-safety boundary: listeners mutate asyncio state or
schedule coroutines and must therefore execute on Home Assistant's event loop,
never through its executor.

## Authorization

- Subscriptions require read access to the camera entity.
- Suspend and resume require control access and an administrator account.
- Provider errors are normalized at the WebSocket boundary; provider details
  are not coupled into presentation components.

## Future providers

Built-ins and independently installed companion integrations implement the
normalized camera-runtime protocol and register it through
`custom_components.camera_optics.extensions`. The feature resolves the capability
from the provider registry; it does not derive a Python module path from an
entity platform. Do not branch on provider names inside the camera module,
live presentation, or shared session manager.
