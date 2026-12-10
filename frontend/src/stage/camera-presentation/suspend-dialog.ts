import { html, nothing } from "lit";
import { APP_NAME, CAMERA_SUSPEND_DIALOG_TAG } from "../../core/constants";
import { renderIcon } from "../../ui/icons";
import { TaskDialog } from "../../ui/task-dialog";
import "../../ui/duration-control";
import type { DurationControlChangeDetail } from "../../ui/duration-control";
import { cameraSuspendDialogStyles } from "./suspend-dialog.styles";
export interface CameraSuspendConfirmDetail {
  readonly resumeAfterSeconds?: number;
  readonly suspended: boolean;
}
export class CameraSuspendDialog extends TaskDialog {
  public static properties = {
    currentSuspended: { attribute: false, type: Boolean },
  };
  public currentSuspended = false;
  private _timerEnabled = false;
  private _durationMinutes = 1;
  protected get heading(): string {
    return this.localize(
      this.currentSuspended
        ? "camera.resume_question"
        : "camera.suspend_question",
    );
  }
  protected opened(): void {
    this._timerEnabled = false;
    this._durationMinutes = 1;
  }
  protected dismissed(): void {
    this.dispatchEvent(
      new CustomEvent("camera-suspend-cancel", {
        bubbles: true,
        composed: true,
      }),
    );
  }
  private readonly _cancelTask = () =>
    this.requestAction(() => this.dismissed());
  private readonly _changeDuration = (
    event: CustomEvent<DurationControlChangeDetail>,
  ) => {
    this._timerEnabled = event.detail.enabled;
    this._durationMinutes = event.detail.value;
    this.requestUpdate();
  };
  private _durationSeconds(): number {
    return this._durationMinutes * 60;
  }
  protected renderBody() {
    const suspending = !this.currentSuspended;
    const durationSeconds = this._durationSeconds();
    return html`<form @submit=${this._confirm}>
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
              <wzc-duration-control
                .enabled=${this._timerEnabled}
                .value=${this._durationMinutes}
                .max=${720 * 60 + 59}
                .disabled=${this.pending}
                .localize=${this.localize}
                .label=${this.localize("camera.automatically_resume")}
                @wzc-duration-control-change=${this._changeDuration}
              ></wzc-duration-control>`
          : nothing
      }
      <footer>
        <button
          type="button"
          ?disabled=${this.pending}
          @click=${this._cancelTask}
        >
          ${this.localize("common.cancel")}
        </button>
        <button
          class=${suspending ? "danger" : "positive"}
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
    </form>`;
  }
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
    this.requestAction(() => {
      this.dispatchEvent(
        new CustomEvent<CameraSuspendConfirmDetail>("camera-suspend-confirm", {
          bubbles: true,
          composed: true,
          detail,
        }),
      );
    });
  };

  public static styles = [TaskDialog.styles, cameraSuspendDialogStyles];
}
if (!customElements.get(CAMERA_SUSPEND_DIALOG_TAG))
  customElements.define(CAMERA_SUSPEND_DIALOG_TAG, CameraSuspendDialog);
declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_SUSPEND_DIALOG_TAG]: CameraSuspendDialog;
  }
}
