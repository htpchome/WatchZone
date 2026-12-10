import { html, nothing } from "lit";
import {
  CAMERA_RECORDING_DIALOG_TAG,
  CAMERA_RECORDING_CONFIRM_EVENT,
  CAMERA_RECORDING_CANCEL_EVENT,
} from "../../core/constants";
import type { HomeAssistantLocale } from "../../core/home-assistant";
import { formatRecordingDuration } from "../../ui/recording-duration";
import { TaskDialog } from "../../ui/task-dialog";
import { renderIcon } from "../../ui/icons";
import "../../ui/duration-control";
import type { DurationControlChangeDetail } from "../../ui/duration-control";
import "../../ui/badge";
import { badgeColorForLabel } from "../../ui/badge/colors";
import { cameraRecordingDialogStyles } from "./recording-dialog.styles";
export interface RecordingTimer {
  readonly label?: string;
  readonly endsAt: string;
}
export interface CameraRecordingConfirmDetail {
  readonly recording: boolean;
  readonly durationSeconds?: number;
}
/** Provider-neutral confirmation; Camera owns the actual recording command. */
export class CameraRecordingDialog extends TaskDialog {
  public static properties = {
    currentRecording: { attribute: false, type: Boolean },
    timers: { attribute: false },
    locale: { attribute: false },
  };
  public currentRecording = false;
  public timers: readonly RecordingTimer[] = [];
  public locale?: HomeAssistantLocale;
  private _countdown?: ReturnType<typeof setTimeout>;
  private _timerEnabled = false;
  private _durationMinutes = 1;
  protected get heading(): string {
    return this.localize(
      this.currentRecording
        ? "camera.stop_recording"
        : "camera.start_recording",
    );
  }
  protected opened(): void {
    this._timerEnabled = false;
    this._durationMinutes = 1;
  }
  protected dismissed(): void {
    this.dispatchEvent(
      new CustomEvent(CAMERA_RECORDING_CANCEL_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
  }
  private readonly _cancelTask = () =>
    this.requestAction(() => this.dismissed());
  private readonly _changeDuration = (
    event: CustomEvent<DurationControlChangeDetail>,
  ): void => {
    this._timerEnabled = event.detail.enabled;
    this._durationMinutes = event.detail.value;
    this.requestUpdate();
  };
  protected renderBody() {
    const [before, after] = this.localize("camera.recording_description", {
      badge: "\uFFFC",
    }).split("\uFFFC");
    return html`<form @submit=${this._submit}>
      <div class="description">
        <span class="dialog-icon danger" aria-hidden="true"
          >${renderIcon("recordCircleOutline")}</span
        >
        <p>
          ${this.currentRecording ? this.localize("camera.recording_stop_question") : html`${before}<wzc-badge .color=${badgeColorForLabel("on_demand")}>on_demand</wzc-badge>${after}`}
        </p>
      </div>
      ${this.currentRecording ? this.timers.filter((timer) => Number.isFinite(Date.parse(timer.endsAt))).map((timer) => html`<p class="countdown"><span>${timer.label ? `${timer.label} · ` : ""}${this.localize("camera.recording_remaining")}</span><time role="timer" aria-live="off">${formatRecordingDuration(Math.ceil(Math.max(0, Date.parse(timer.endsAt) - Date.now()) / 1000), this.locale, this.localize)}</time></p>`) : nothing}
      ${this.currentRecording ? nothing : html`<wzc-duration-control .enabled=${this._timerEnabled} .value=${this._durationMinutes} .disabled=${this.pending} .localize=${this.localize} .label=${this.localize("camera.recording_custom_duration")} @wzc-duration-control-change=${this._changeDuration}></wzc-duration-control>`}
      <footer>
        <button
          type="button"
          ?disabled=${this.pending}
          @click=${this._cancelTask}
        >
          ${this.localize("common.cancel")}
        </button>
        ${this.currentRecording ? html`<button class="danger" type="submit" ?disabled=${this.pending}>${this.localize("camera.stop_recording")}</button>` : this._timerEnabled ? html`<button class="primary" type="submit" ?disabled=${this.pending || this._durationMinutes < 1}>${this.localize("common.start")}</button>` : [2, 5].map((minutes) => html`<button class="primary" type="button" ?disabled=${this.pending} @click=${() => this._confirm(true, minutes * 60)}>${this.localize("camera.recording_minutes", { minutes })}</button>`)}
      </footer>
    </form>`;
  }
  protected updated(changed: Map<PropertyKey, unknown>): void {
    super.updated(changed);
    clearTimeout(this._countdown);
    this._countdown = undefined;
    if (
      this.active &&
      this.currentRecording &&
      this.timers.some((timer) => Date.parse(timer.endsAt) > Date.now())
    ) {
      this._countdown = setTimeout(
        () => {
          this._countdown = undefined;
          this.requestUpdate();
        },
        1000 - (Date.now() % 1000),
      );
    }
  }
  public disconnectedCallback(): void {
    clearTimeout(this._countdown);
    this._countdown = undefined;
    super.disconnectedCallback();
  }
  private readonly _submit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (this.currentRecording) this._confirm(false);
    else if (this._timerEnabled && this._durationMinutes >= 1)
      this._confirm(true, this._durationMinutes * 60);
  };
  private _confirm(recording: boolean, durationSeconds?: number): void {
    this.requestAction(() =>
      this.dispatchEvent(
        new CustomEvent<CameraRecordingConfirmDetail>(
          CAMERA_RECORDING_CONFIRM_EVENT,
          {
            bubbles: true,
            composed: true,
            detail: {
              recording,
              ...(durationSeconds === undefined ? {} : { durationSeconds }),
            },
          },
        ),
      ),
    );
  }
  public static styles = [TaskDialog.styles, cameraRecordingDialogStyles];
}
if (!customElements.get(CAMERA_RECORDING_DIALOG_TAG))
  customElements.define(CAMERA_RECORDING_DIALOG_TAG, CameraRecordingDialog);
declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_RECORDING_DIALOG_TAG]: CameraRecordingDialog;
  }
}
