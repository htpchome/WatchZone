import {
  nothing,
  type ReactiveController,
  type ReactiveControllerHost,
} from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { CAMERA_ELEMENTS_TAG, TOAST_REGION_TAG } from "../../core/constants";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import type { HomeAssistant } from "../../core/home-assistant";
import { ToastManager } from "../toast/manager";

interface ElementsPresentation {
  readonly localize?: LocalizeFunction;
  readonly settings?: unknown;
  readonly hass?: HomeAssistant;
  readonly active: boolean;
  readonly visible: boolean;
}
let definition: Promise<unknown> | undefined;
const tag = unsafeStatic(CAMERA_ELEMENTS_TAG);
const toastTag = unsafeStatic(TOAST_REGION_TAG);
/** Lazy content renderer; owns no video, connection, audio, or overlay timer. */
export class CameraElementsController implements ReactiveController {
  private _ready = false;
  private _loading = false;
  private _connected = false;
  private _failedSettings?: unknown;
  private _toasts?: ToastManager;
  constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _options: () => ElementsPresentation,
  ) {
    _host.addController(this);
  }
  hostConnected(): void {
    this._connected = true;
    this._failedSettings = undefined;
  }
  hostDisconnected(): void {
    this._connected = false;
  }
  hostUpdate(): void {
    const options = this._options();
    if (
      options.settings === undefined ||
      !options.active ||
      this._ready ||
      this._loading ||
      this._failedSettings === options.settings
    )
      return;
    this._loading = true;
    void (definition ??= import("./elements"))
      .then(() => {
        this._ready = true;
        this._host.requestUpdate();
      })
      .catch(() => {
        definition = undefined;
        this._failedSettings = options.settings;
        if (!this._connected) return;
        this._toasts ??= new ToastManager(this._host);
        this._toasts.error(
          (options.localize ?? englishLocalize)("elements.native_unavailable"),
          { key: CAMERA_ELEMENTS_TAG },
        );
      })
      .finally(() => {
        this._loading = false;
      });
  }
  render() {
    const options = this._options();
    if (options.settings === undefined || !options.active) return nothing;
    if (this._ready)
      return staticHtml`<${tag} .localize=${options.localize ?? englishLocalize} .settings=${options.settings} .hass=${options.hass} .active=${options.active} .overlayVisible=${options.visible}></${tag}>`;
    return this._toasts?.notices.length
      ? staticHtml`<${toastTag} .notices=${this._toasts.notices}></${toastTag}>`
      : nothing;
  }
}
/** Entity references are also tracked for HA versions whose elements use hass setters. */
export function elementEntityIds(value: unknown): string[] {
  const ids = new Set<string>();
  function visit(item: unknown, depth: number): void {
    if (!item || typeof item !== "object" || depth > 24) return;
    for (const [key, child] of Object.entries(item)) {
      if (
        key === "entity" &&
        typeof child === "string" &&
        /^[\w]+\.[\w]+$/.test(child)
      )
        ids.add(child);
      else if (typeof child === "object") visit(child, depth + 1);
    }
  }
  visit(value, 0);
  return [...ids];
}
