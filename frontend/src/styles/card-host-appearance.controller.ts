import type { ReactiveController, ReactiveControllerHost } from "lit";

import type { CardConfig } from "../core/config";

const SQUARE_CORNERS_ATTRIBUTE = "data-wzc-square-outer-corners";
const NO_SHADOW_ATTRIBUTE = "data-wzc-no-outer-shadow";
const CARD_SCRIM_ATTRIBUTE = "data-wzc-card-scrim";
const MANAGED_ATTRIBUTES = [
  SQUARE_CORNERS_ATTRIBUTE,
  NO_SHADOW_ATTRIBUTE,
  CARD_SCRIM_ATTRIBUTE,
] as const;

type AppearanceHost = HTMLElement & ReactiveControllerHost;

interface CardHostAppearance {
  readonly outerShadows: boolean;
  readonly roundedCorners: boolean;
  readonly cardScrim: boolean;
}

/** Publishes appearance intent without rewriting inherited Home Assistant styling. */
export class CardHostAppearanceController implements ReactiveController {
  private _appearance: CardHostAppearance = {
    outerShadows: true,
    roundedCorners: true,
    cardScrim: false,
  };
  private _connected = false;
  private _snapshot?: ReadonlyMap<string, string | null>;

  public constructor(private readonly _host: AppearanceHost) {
    _host.addController(this);
  }

  public configure(config: CardConfig): void {
    const minimal = config.stage_type === "minimal_camera_only";
    this._appearance = {
      outerShadows: minimal || config.outer_shadows !== false,
      roundedCorners: minimal || config.rounded_outer_corners !== false,
      cardScrim: config.stage_type === "camera_only",
    };
    if (this._connected) this._apply();
  }

  public hostConnected(): void {
    this._connected = true;
    this._snapshot = new Map(
      MANAGED_ATTRIBUTES.map((name) => [name, this._host.getAttribute(name)]),
    );
    this._apply();
  }

  public hostDisconnected(): void {
    for (const [name, value] of this._snapshot ?? []) {
      if (value === null) this._host.removeAttribute(name);
      else this._host.setAttribute(name, value);
    }
    this._snapshot = undefined;
    this._connected = false;
  }

  private _apply(): void {
    this._host.toggleAttribute(
      CARD_SCRIM_ATTRIBUTE,
      this._appearance.cardScrim,
    );
    this._host.toggleAttribute(
      SQUARE_CORNERS_ATTRIBUTE,
      !this._appearance.roundedCorners,
    );
    this._host.toggleAttribute(
      NO_SHADOW_ATTRIBUTE,
      !this._appearance.outerShadows,
    );
  }
}
