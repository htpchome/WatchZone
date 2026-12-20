import {
  html,
  nothing,
  type ReactiveController,
  type ReactiveControllerHost,
} from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { BADGE_TAG } from "../core/constants";
import type { LocalizeFunction } from "../core/localization";
import "./badge";
import type { Badge } from "./badge";
import {
  renderLiveStreamPicker,
  type LiveStreamSelection,
} from "./live-stream-picker";
import {
  OwnedMotion,
  reducedMotionRequested,
  VisibilityMotion,
} from "./motion";

export interface MediaSourceStatus {
  readonly label: string;
  readonly connecting: boolean;
  readonly idle?: boolean;
}
const badgeTag = unsafeStatic(BADGE_TAG);

/** One status-pill renderer and animation lifetime for live and grouped media. */
export class MediaSourceStatusController implements ReactiveController {
  private readonly _visibility = new VisibilityMotion();
  private readonly _spinner = new OwnedMotion();
  private _spinnerElement?: HTMLElement;
  private _spinnerGeneration = 0;
  public constructor(
    private readonly _host: ReactiveControllerHost & { renderRoot: ParentNode },
    private readonly _selector = ".source-indicator",
  ) {
    _host.addController(this);
  }

  public render(
    status: MediaSourceStatus | undefined,
    visible: boolean,
    localize: LocalizeFunction,
    selection?: LiveStreamSelection,
    holdOverlay?: () => () => void,
  ) {
    if (!status) return nothing;
    visible ||= status.connecting;
    const picker = visible && !status.connecting && selection;
    return staticHtml`<${badgeTag}
      class=${visible ? "source-indicator visible" : "source-indicator"}
      role=${picker ? nothing : "status"} shape="pill" size="small" variant="neutral"
      aria-live=${picker ? nothing : "polite"}
      aria-hidden=${visible ? "false" : "true"}
      aria-label=${picker ? nothing : status.connecting ? localize("camera.connecting_label") : status.idle ? status.label : localize("camera.live_source", { source: status.label })}
    >${picker ? renderLiveStreamPicker(status.label, picker, localize, holdOverlay) : status.connecting ? html`<span class="connection-spinner" aria-hidden="true"></span><span>${localize("camera.connecting")}</span>` : status.label}</${badgeTag}>`;
  }

  public hostUpdated(): void {
    const badge =
      this._host.renderRoot.querySelector<Badge>(this._selector) ?? undefined;
    this._visibility.update(
      badge,
      badge?.classList.contains("visible") ?? false,
    );
    const spinner =
      badge?.querySelector<HTMLElement>(".connection-spinner") ?? undefined;
    if (spinner === this._spinnerElement) return;
    this._spinner.cancel();
    this._spinnerElement = spinner;
    const generation = ++this._spinnerGeneration;
    if (!spinner || !badge) return;
    // The slotted spinner has no rendered box until the Badge renders.
    void badge.updateComplete.then(() => {
      if (generation !== this._spinnerGeneration || !spinner.isConnected)
        return;
      if (!spinner.getClientRects().length) {
        this._spinnerElement = undefined;
        return;
      }
      if (!reducedMotionRequested())
        this._spinner.start(
          spinner,
          { transform: ["rotate(0deg)", "rotate(360deg)"] },
          { duration: 0.8, ease: "linear", repeat: Infinity },
        );
    });
  }
  public hostDisconnected(): void {
    this._spinnerGeneration += 1;
    this._visibility.disconnect();
    this._spinner.cancel();
    this._spinnerElement = undefined;
  }
}
