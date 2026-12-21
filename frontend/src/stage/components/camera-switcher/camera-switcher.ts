import { html, LitElement, nothing, type PropertyValues } from "lit";

import { CAMERA_SWITCHER_TAG } from "../../../core/constants";
import type { ActiveCameraSession } from "../../../core/camera-session";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { renderIcon } from "../../../ui/icons";
import type { CameraSessionContext } from "../../camera-session-context";
import type {
  CameraSelectionContext,
  CameraSelectionState,
} from "../../camera-selection-context";
import { OverlayInteractionController } from "../../overlay-interaction.controller";
import type { StageNavigationContext } from "../../stage-navigation-context";
import { cameraSwitcherStyles } from "./camera-switcher.styles";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
  VisibilityMotion,
} from "../../../ui/motion";

const MENU_ID = "camera-switcher-options";

/** Shared selector for a camera overlay or a standalone navigation bar. */
export class CameraSwitcherComponent extends LitElement {
  public static properties = {
    cameraSelection: { attribute: false },
    stageNavigation: { attribute: false },
    cameraSession: { attribute: false },
    localize: { attribute: false },
    targetModuleId: { attribute: false },
    compact: { type: Boolean, reflect: true },
    bar: { type: Boolean, reflect: true },
  };

  private _activeCamera?: ActiveCameraSession;
  private _cameraSessionContext?: CameraSessionContext;
  private _open = false;
  private _releaseOpenHold?: () => void;
  private _selectionState: CameraSelectionState = { items: [] };
  private _unsubscribeCamera?: () => void;
  private _unsubscribeSelection?: () => void;
  private readonly _overlay = new OverlayInteractionController(this);
  private readonly _visibilityMotion = new VisibilityMotion();
  private readonly _chevronMotion = new OwnedMotion();
  private _renderedOpen?: boolean;

  public cameraSelection?: CameraSelectionContext;
  public stageNavigation?: StageNavigationContext;
  public cameraSession?: CameraSessionContext;
  public localize: LocalizeFunction = englishLocalize;
  public targetModuleId = "";
  public compact = false;
  public bar = false;

  public connectedCallback(): void {
    super.connectedCallback();
    this._bindContexts();
  }

  public disconnectedCallback(): void {
    this._visibilityMotion.disconnect();
    this._chevronMotion.cancel();
    this._close();
    this._unsubscribeCamera?.();
    this._unsubscribeSelection?.();
    this._unsubscribeCamera = undefined;
    this._unsubscribeSelection = undefined;
    this._cameraSessionContext = undefined;
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (
      changed.has("cameraSelection") ||
      changed.has("cameraSession") ||
      changed.has("targetModuleId")
    ) {
      this._bindContexts();
    }
    this._overlay.configure(this.bar ? undefined : this._activeCamera);
  }

  protected render() {
    const hasOptions =
      this._selectionState.items.length > 1 ||
      Boolean(this.stageNavigation?.previewAvailable);
    if (!this.bar && (!hasOptions || !this._activeCamera)) {
      return nothing;
    }
    const active = this._selectionState.items.find(
      ({ entityId }) =>
        entityId ===
        (this._selectionState.activeSelectionId ??
          this._selectionState.activeEntityId),
    );
    const visible =
      this.bar || this._activeCamera?.overlayVisible || this._open;
    return html`<div
      class=${["switcher", visible ? "visible" : "", this._open ? "open" : ""]
        .filter(Boolean)
        .join(" ")}
      aria-hidden=${visible ? "false" : "true"}
      ?inert=${!visible}
      @pointerenter=${this._overlay.handlePointerEnter}
      @pointerleave=${this._overlay.handlePointerLeave}
      @pointerdown=${this._stopPropagation}
      @focusin=${this._overlay.handleFocusIn}
      @focusout=${this._overlay.handleFocusOut}
      @keydown=${this._handleKeyDown}
    >
      <button
        class="trigger wzc-media-overlay-button"
        type="button"
        aria-controls=${MENU_ID}
        aria-expanded=${this._open ? "true" : "false"}
        aria-haspopup="listbox"
        aria-label=${this.localize("camera.select")}
        title=${active?.label ?? nothing}
        ?disabled=${!hasOptions}
        @click=${this._toggle}
      >
        ${
          this.compact
            ? html`<ha-icon icon="mdi:video" aria-hidden="true"></ha-icon>`
            : html`
                <span
                  >${active?.label ?? this.localize("camera.switcher")}</span
                >
                ${renderIcon("chevronDown")}
              `
        }
      </button>
      ${
        this._open
          ? html`<div
              class="options"
              id=${MENU_ID}
              role="listbox"
              aria-label=${this.localize("camera.switcher")}
            >
              ${this.stageNavigation?.previewAvailable ? html`<button class="option wzc-media-overlay-button" type="button" role="option" aria-selected="false" @click=${this._openPreview}>${this.localize("camera.all")}</button>` : nothing}
              ${this._selectionState.items.map(
                ({ entityId, label }) =>
                  html`<button
                    class=${
                      entityId === active?.entityId
                        ? "option selected wzc-media-overlay-button"
                        : "option wzc-media-overlay-button"
                    }
                    type="button"
                    role="option"
                    aria-selected=${
                      entityId === active?.entityId ? "true" : "false"
                    }
                    data-entity-id=${entityId}
                    @click=${this._select}
                  >
                    ${label}
                  </button>`,
              )}
            </div>`
          : nothing
      }
    </div>`;
  }

  protected updated(): void {
    const switcher =
      this.renderRoot.querySelector<HTMLElement>(".switcher") ?? undefined;
    this._visibilityMotion.update(
      switcher,
      switcher?.classList.contains("visible") ?? false,
    );
    const chevron =
      this.renderRoot.querySelector<SVGElement>(".trigger svg") ?? undefined;
    if (
      !this.compact &&
      chevron &&
      this._renderedOpen !== undefined &&
      this._renderedOpen !== this._open
    ) {
      this._chevronMotion.start(
        chevron,
        { transform: this._open ? "rotate(180deg)" : "rotate(0deg)" },
        { duration: motionDurations.overlay, ease: motionEasings.standard },
      );
    }
    this._renderedOpen = this._open;
  }

  private _bindContexts(): void {
    if (this._cameraSessionContext !== this.cameraSession) {
      this._unsubscribeCamera?.();
      this._cameraSessionContext = this.cameraSession;
      this._unsubscribeCamera = this.cameraSession?.subscribe((camera) => {
        if (camera?.entityId !== this._activeCamera?.entityId) this._close();
        this._activeCamera = camera;
        this.requestUpdate();
      });
    }

    this._unsubscribeSelection?.();
    this._unsubscribeSelection = undefined;
    if (!this.cameraSelection || !this.targetModuleId) {
      this._selectionState = { items: [] };
      return;
    }
    this._unsubscribeSelection = this.cameraSelection.subscribe(
      this.targetModuleId,
      (state) => {
        this._selectionState = state;
        this.requestUpdate();
      },
    );
  }

  private readonly _openPreview = (): void => {
    this._close();
    this.stageNavigation?.openPreview();
  };

  private readonly _toggle = (): void => {
    if (this._open) this._close();
    else this._openMenu();
  };

  private _openMenu(): void {
    if (this._open) return;
    this._open = true;
    this._releaseOpenHold = this.bar
      ? undefined
      : this._activeCamera?.holdOverlay();
    this._overlay.reveal();
    window.addEventListener("pointerdown", this._handleOutsidePointerDown);
    this.requestUpdate();
  }

  private _close(): void {
    if (!this._open && !this._releaseOpenHold) return;
    this._open = false;
    this._releaseOpenHold?.();
    this._releaseOpenHold = undefined;
    window.removeEventListener("pointerdown", this._handleOutsidePointerDown);
    this.requestUpdate();
  }

  private readonly _select = (event: Event): void => {
    const entityId = (event.currentTarget as HTMLElement).dataset.entityId;
    if (entityId) {
      this.cameraSelection?.select(this.targetModuleId, entityId);
    }
    this._close();
  };

  private readonly _handleOutsidePointerDown = (event: PointerEvent): void => {
    if (event.composedPath().includes(this)) return;
    this._close();
  };

  private readonly _handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !this._open) return;
    event.preventDefault();
    this._close();
    this.shadowRoot?.querySelector<HTMLButtonElement>(".trigger")?.focus();
  };

  private readonly _stopPropagation = (event: Event): void => {
    event.stopPropagation();
  };

  static styles = cameraSwitcherStyles;
}

if (!customElements.get(CAMERA_SWITCHER_TAG)) {
  customElements.define(CAMERA_SWITCHER_TAG, CameraSwitcherComponent);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_SWITCHER_TAG]: CameraSwitcherComponent;
  }
}
