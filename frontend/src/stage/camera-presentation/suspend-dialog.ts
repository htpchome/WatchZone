import { html, LitElement, nothing } from "lit";

import { APP_NAME, CAMERA_SUSPEND_DIALOG_TAG } from "../../core/constants";
import { CLIENT_PROFILE } from "../../core/client-profile";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { renderIcon } from "../../ui/icons";
import {
  BottomSheetController,
  bottomSheetStyles,
  renderBottomSheetHandle,
} from "../../ui/bottom-sheet";
import { motionDurations, motionEasings, OwnedMotion } from "../../ui/motion";
import { modalDialogStyles } from "../../ui/modal-dialog.styles";
import { ModalDialogInputController } from "../../ui/modal-dialog-input.controller";
import { centerDialogOnCard } from "../../ui/popover/dialog-position";
import { PresentationLayerController } from "../../ui/presentation-layer.controller";
import { cameraSuspendDialogStyles } from "./suspend-dialog.styles";

export interface CameraSuspendConfirmDetail {
  readonly resumeAfterSeconds?: number;
  readonly suspended: boolean;
}

export class CameraSuspendDialog extends LitElement {
  public static properties = {
    active: { attribute: false, type: Boolean },
    currentSuspended: { attribute: false, type: Boolean },
    localize: { attribute: false },
    pending: { attribute: false, type: Boolean },
  };

  public active = false;
  public currentSuspended = false;
  public localize: LocalizeFunction = englishLocalize;
  public pending = false;

  private readonly _modalInput = new ModalDialogInputController(this);
  private readonly _layer = new PresentationLayerController(this, () =>
    this._position(),
  );
  private _positionObserver?: ResizeObserver;
  private _hours = 1;
  private _minutes = 0;
  private _timerEnabled = false;
  private readonly _switchMotion = new OwnedMotion();
  private readonly _knobMotion = new OwnedMotion();
  private readonly _bottomSheet = new BottomSheetController(
    () => CLIENT_PROFILE.isPhone && !this.pending,
    () => this.renderRoot.querySelector("dialog"),
    () => this._finishSheetAction(),
  );
  private _sheetAction?: () => void;
  private _renderedTimerEnabled?: boolean;

  protected render() {
    const suspending = !this.currentSuspended;
    const durationSeconds = this._durationSeconds();
    return html`<dialog
      data-media-touch-ignore
      aria-labelledby="suspend-heading"
      class=${CLIENT_PROFILE.isPhone ? "wzc-phone-bottom-sheet" : ""}
      @cancel=${this._cancel}
      @close=${this._closed}
      @click=${this._backdropClick}
    >
      ${
        CLIENT_PROFILE.isPhone
          ? renderBottomSheetHandle(this._bottomSheet)
          : nothing
      }
      <header>
        <button
          class="close"
          type="button"
          title=${this.localize("common.close")}
          aria-label=${this.localize("common.close")}
          ?disabled=${this.pending}
          @click=${this._cancel}
        >
          ${renderIcon("close")}
        </button>
        <h2 id="suspend-heading">
          ${this.localize(suspending ? "camera.suspend_question" : "camera.resume_question")}
        </h2>
      </header>
      <form @submit=${this._confirm}>
        <div class="description">
          <span
            class=${suspending ? "dialog-icon suspend" : "dialog-icon resume"}
            aria-hidden="true"
            >${renderIcon("power")}</span
          >
          <p>
            ${this.localize(suspending ? "camera.suspend_description" : "camera.resume_description")}
          </p>
        </div>
        ${
          suspending
            ? html`<p class="warning">
                  ${this.localize("camera.suspend_warning", { app: APP_NAME })}
                </p>
                <label class="timer-toggle">
                  <span>${this.localize("camera.automatically_resume")}</span>
                  <span
                    class=${this._timerEnabled ? "timer-switch enabled" : "timer-switch"}
                  >
                    <input
                      type="checkbox"
                      role="switch"
                      .checked=${this._timerEnabled}
                      ?disabled=${this.pending}
                      @change=${this._toggleTimer}
                    />
                    <span class="timer-knob" aria-hidden="true"></span>
                  </span>
                </label>
                ${
                  this._timerEnabled
                    ? html`<div class="duration">
                        <label>
                          ${this.localize("camera.hours")}
                          <input
                            type="number"
                            inputmode="numeric"
                            min="0"
                            max="720"
                            .value=${String(this._hours)}
                            ?disabled=${this.pending}
                            @input=${this._changeHours}
                          />
                        </label>
                        <label>
                          ${this.localize("camera.minutes")}
                          <input
                            type="number"
                            inputmode="numeric"
                            min="0"
                            max="59"
                            .value=${String(this._minutes)}
                            ?disabled=${this.pending}
                            @input=${this._changeMinutes}
                          />
                        </label>
                      </div>`
                    : nothing
                }`
            : nothing
        }
        <footer>
          <button
            type="button"
            ?disabled=${this.pending}
            @click=${this._cancel}
          >
            ${this.localize("common.cancel")}
          </button>
          <button
            class=${suspending ? "primary" : "resume"}
            type="submit"
            ?disabled=${
              this.pending ||
              (suspending && this._timerEnabled && durationSeconds < 60)
            }
          >
            ${
              this.pending
                ? suspending
                  ? this.localize("camera.suspending_progress")
                  : this.localize("camera.resuming_progress")
                : suspending
                  ? this.localize("camera.suspend")
                  : this.localize("camera.resume")
            }
          </button>
        </footer>
      </form>
    </dialog>`;
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    const timerSwitch =
      this.renderRoot.querySelector<HTMLElement>(".timer-switch") ?? undefined;
    const knob =
      this.renderRoot.querySelector<HTMLElement>(".timer-knob") ?? undefined;
    if (
      timerSwitch &&
      knob &&
      this._renderedTimerEnabled !== undefined &&
      this._renderedTimerEnabled !== this._timerEnabled
    ) {
      this._switchMotion.start(
        timerSwitch,
        {
          backgroundColor: this._timerEnabled
            ? "var(--wzc-color-primary)"
            : "var(--wzc-color-surface-secondary)",
          borderColor: this._timerEnabled
            ? "var(--wzc-color-primary)"
            : "var(--wzc-color-border-control)",
        },
        { duration: motionDurations.overlay, ease: motionEasings.standard },
      );
      this._knobMotion.start(
        knob,
        {
          insetInlineStart: this._timerEnabled
            ? "calc(100% - 1.1875rem)"
            : "0.1875rem",
        },
        { duration: motionDurations.overlay, ease: motionEasings.standard },
      );
    }
    this._renderedTimerEnabled = this._timerEnabled;
    if (changed.has("active")) {
      const dialog = this.renderRoot.querySelector("dialog");
      if (!dialog) return;
      if (this.active && !dialog.open) {
        dialog.showModal();
        this._layer.activate(dialog);
        if (!CLIENT_PROFILE.isPhone) {
          if (typeof ResizeObserver === "function") {
            this._positionObserver = new ResizeObserver(this._position);
            this._positionObserver.observe(dialog);
            const card = this._layer.ownerCard;
            if (card) this._positionObserver.observe(card);
          }
          window.addEventListener("resize", this._position);
          window.addEventListener("scroll", this._position, {
            capture: true,
            passive: true,
          });
          this._position();
        }
        this._bottomSheet.open();
      } else if (!this.active) {
        this._stopPositioning();
        this._bottomSheet.deactivate();
        if (dialog.open) dialog.close();
      }
    }
  }

  public disconnectedCallback(): void {
    this._stopPositioning();
    this._switchMotion.cancel();
    this._knobMotion.cancel();
    this._bottomSheet.disconnect();
    super.disconnectedCallback();
  }

  private _durationSeconds(): number {
    return (this._hours * 60 + this._minutes) * 60;
  }

  private readonly _toggleTimer = (event: Event): void => {
    this._timerEnabled = (event.currentTarget as HTMLInputElement).checked;
    this.requestUpdate();
  };

  private readonly _changeHours = (event: Event): void => {
    this._hours = clampNumber(event, 0, 720);
    this.requestUpdate();
  };

  private readonly _changeMinutes = (event: Event): void => {
    this._minutes = clampNumber(event, 0, 59);
    this.requestUpdate();
  };

  private readonly _confirm = (event: SubmitEvent): void => {
    event.preventDefault();
    if (this.pending) return;
    const suspended = !this.currentSuspended;
    const detail: CameraSuspendConfirmDetail = {
      suspended,
      ...(suspended && this._timerEnabled
        ? { resumeAfterSeconds: this._durationSeconds() }
        : {}),
    };
    this._requestSheetAction(() => {
      this.dispatchEvent(
        new CustomEvent<CameraSuspendConfirmDetail>("camera-suspend-confirm", {
          bubbles: true,
          composed: true,
          detail,
        }),
      );
    });
  };

  private readonly _cancel = (event: Event): void => {
    event.preventDefault();
    if (this.pending) return;
    this._requestSheetAction(() => this._dispatchCancel());
  };

  private readonly _closed = (): void => {
    if (!this.active || this.renderRoot.querySelector("dialog")?.open) return;
    this._dispatchCancel();
  };

  private _dispatchCancel(): void {
    this.dispatchEvent(
      new CustomEvent("camera-suspend-cancel", {
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _requestSheetAction(action: () => void): void {
    if (!CLIENT_PROFILE.isPhone) {
      action();
      return;
    }
    this._sheetAction = action;
    this._bottomSheet.requestClose();
  }

  private _finishSheetAction(): void {
    const action = this._sheetAction;
    this._sheetAction = undefined;
    if (action) action();
    else if (!this.pending) this._dispatchCancel();
  }

  private readonly _backdropClick = (event: MouseEvent): void => {
    if (event.target !== event.currentTarget) return;
    const rect = (
      event.currentTarget as HTMLDialogElement
    ).getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      this._cancel(event);
  };

  private readonly _position = (): void => {
    const dialog = this.renderRoot.querySelector("dialog");
    if (
      this.isConnected &&
      this.active &&
      dialog?.open &&
      !CLIENT_PROFILE.isPhone
    )
      centerDialogOnCard(this, dialog);
  };

  private _stopPositioning(): void {
    this._layer.deactivate();
    this._positionObserver?.disconnect();
    this._positionObserver = undefined;
    window.removeEventListener("resize", this._position);
    window.removeEventListener("scroll", this._position, true);
  }

  static styles = [
    modalDialogStyles,
    cameraSuspendDialogStyles,
    bottomSheetStyles,
  ];
}

function clampNumber(event: Event, minimum: number, maximum: number): number {
  const value = Number((event.currentTarget as HTMLInputElement).value);
  if (!Number.isFinite(value)) return minimum;
  return Math.min(maximum, Math.max(minimum, Math.trunc(value)));
}

if (!customElements.get(CAMERA_SUSPEND_DIALOG_TAG)) {
  customElements.define(CAMERA_SUSPEND_DIALOG_TAG, CameraSuspendDialog);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_SUSPEND_DIALOG_TAG]: CameraSuspendDialog;
  }
}
