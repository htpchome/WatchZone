import { html, LitElement, nothing, type PropertyValues } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import { LIVE_STREAM_PICKER_TAG } from "../core/constants";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import { liveStreamPickerStyles } from "./live-stream-picker.styles";
import { AnchoredPopoverController } from "./popover/anchored-popover.controller";
import { PopoverInteractionController } from "./popover/interaction.controller";

export interface LiveStreamSelection {
  readonly scope: object;
  readonly selected: string;
  readonly holdOverlay?: () => () => void;
  load(): Promise<readonly LiveSourceOption[]>;
  select(key: string): Promise<void>;
}

interface LiveSourceOption {
  readonly key: string;
  readonly label: string;
}

const pickerTag = unsafeStatic(LIVE_STREAM_PICKER_TAG);

export function renderLiveStreamPicker(
  label: string,
  selection: LiveStreamSelection,
  localize: LocalizeFunction,
  holdOverlay?: () => () => void,
) {
  return staticHtml`<${pickerTag}
    class="swiper-no-swiping"
    .label=${label}
    .selection=${selection}
    .localize=${localize}
    .holdOverlay=${selection.holdOverlay ?? holdOverlay}
  ></${pickerTag}>`;
}

export class LiveStreamPicker extends LitElement {
  public static styles = liveStreamPickerStyles;
  public static properties = {
    label: { attribute: false },
    selection: { attribute: false },
    localize: { attribute: false },
    holdOverlay: { attribute: false },
  };

  public label = "";
  public selection?: LiveStreamSelection;
  public localize = englishLocalize;
  public holdOverlay?: () => () => void;

  private _open = false;
  private _loading = false;
  private _selecting = false;
  private _failed = false;
  private _generation = 0;
  private _options: readonly LiveSourceOption[] = [];
  private _releaseOverlay?: () => void;

  public constructor() {
    super();
    new PopoverInteractionController(
      this,
      () => this._open,
      () => this._close(),
      ".trigger",
    );
    new AnchoredPopoverController(
      this,
      () => this._open,
      ".trigger",
      ".popover",
      () => true,
      { alignment: "end" },
    );
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (
      changed.has("selection") &&
      changed.get("selection")?.scope !== this.selection?.scope
    )
      this._close();
  }

  public disconnectedCallback(): void {
    this._close();
    super.disconnectedCallback();
  }

  protected render() {
    return html`
      <button
        type="button"
        class="trigger"
        aria-label=${this.localize("camera.live_source", { source: this.label })}
        title=${this.localize("editor.frigate_stream")}
        aria-expanded=${String(this._open)}
        aria-controls="stream-options"
        @pointerdown=${stopPropagation}
        @click=${this._toggle}
      >
        ${this.label}
      </button>
      ${
        this._open
          ? html`<div
              class="popover"
              popover="manual"
              id="stream-options"
              role="group"
              aria-label=${this.localize("editor.frigate_stream")}
              @pointerdown=${stopPropagation}
              @click=${stopPropagation}
            >
              ${this._renderOption({ key: "", label: this.localize("camera.main_stream") })}
              ${this._options.map((option) => this._renderOption(option))}
              ${this._loading ? html`<p role="status">${this.localize("media_player.loading")}</p>` : nothing}
              ${this._failed ? html`<p role="status">${this.localize("camera.live_stream_unavailable")}</p>` : nothing}
            </div>`
          : nothing
      }
    `;
  }

  private _renderOption({ key, label }: LiveSourceOption) {
    return html`<button
      type="button"
      class="option"
      aria-pressed=${String(key === this.selection?.selected)}
      ?disabled=${this._selecting}
      @click=${() => void this._select(key)}
    >
      ${label}
    </button>`;
  }

  private readonly _toggle = async (event: Event): Promise<void> => {
    event.stopPropagation();
    if (this._open) {
      this._close();
      return;
    }
    const selection = this.selection;
    if (!selection) return;
    const generation = ++this._generation;
    this._open = true;
    this._loading = true;
    this._releaseOverlay = this.holdOverlay?.();
    this.requestUpdate();
    try {
      const options = await selection.load();
      if (generation !== this._generation) return;
      this._options = Array.isArray(options) ? options : [];
    } catch {
      if (generation !== this._generation) return;
      this._failed = true;
    }
    this._loading = false;
    this.requestUpdate();
  };

  private async _select(key: string): Promise<void> {
    if (this._selecting) return;
    const generation = this._generation;
    this._selecting = true;
    this._failed = false;
    this.requestUpdate();
    try {
      await this.selection?.select(key);
      if (generation !== this._generation) return;
      this.renderRoot.querySelector<HTMLButtonElement>(".trigger")?.focus();
      this._close();
    } catch {
      if (generation !== this._generation) return;
      this._selecting = false;
      this._failed = true;
      this.requestUpdate();
    }
  }

  private _close(): void {
    if (!this._open) return;
    this._generation++;
    this._open = false;
    this._loading = false;
    this._selecting = false;
    this._failed = false;
    this._options = [];
    this._releaseOverlay?.();
    this._releaseOverlay = undefined;
    this.requestUpdate();
  }
}

function stopPropagation(event: Event): void {
  event.stopPropagation();
}

if (!customElements.get(LIVE_STREAM_PICKER_TAG))
  customElements.define(LIVE_STREAM_PICKER_TAG, LiveStreamPicker);
