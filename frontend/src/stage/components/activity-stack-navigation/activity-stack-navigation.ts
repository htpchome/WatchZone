import { renderControlTooltip } from "../../../ui/tooltip";
import { controlTooltipStyles } from "../../../ui/tooltip.styles";
import { html, LitElement, nothing, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";

import { ACTIVITY_STACK_NAVIGATION_TAG } from "../../../core/constants";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { isIconName, renderIcon } from "../../../ui/icons";
import type {
  ModuleStackNavigationContext,
  ModuleStackNavigationState,
} from "../../module-stack-navigation-context";
import { activityStackNavigationStyles } from "./activity-stack-navigation.styles";

const EMPTY_STATE: ModuleStackNavigationState = { items: [] };

/** Portable selector for one Stage-owned activity module stack. */
export class ActivityStackNavigationComponent extends LitElement {
  public static properties = {
    localize: { attribute: false },
    navigationContext: { attribute: false },
    targetStackId: { attribute: false },
  };

  public localize: LocalizeFunction = englishLocalize;
  public navigationContext?: ModuleStackNavigationContext;
  public targetStackId = "";

  private _state = EMPTY_STATE;
  private _unsubscribe?: () => void;

  public connectedCallback(): void {
    super.connectedCallback();
    this._subscribe();
  }

  public disconnectedCallback(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("navigationContext") || changed.has("targetStackId")) {
      this._subscribe();
    }
  }

  protected render() {
    if (this._state.items.length === 0) return nothing;
    return html`<nav aria-label=${this.localize("navigation.activity")}>
      ${repeat(
        this._state.items,
        ({ id }) => id,
        (item, index) => {
          const active = item.id === this._state.activeId;
          const label = item.labelKey ? this.localize(item.labelKey) : item.id;
          return html`<button
              class=${`round-button stage-stack-button${active ? " active" : ""}`}
              type="button"
              aria-label=${label}
              aria-pressed=${active ? "true" : "false"}
              id=${`activity-control-${index}`}
              @pointerenter=${this._handlePointerEnter}
              @pointerleave=${this._handlePointerLeave}
              @pointerdown=${this._handlePointerDown}
              @click=${() =>
                this.navigationContext?.select(this.targetStackId, item.id)}
            >
              ${item.icon && isIconName(item.icon) ? renderIcon(item.icon) : label}</button
            >${renderControlTooltip(`activity-control-${index}`, label)}`;
        },
      )}
    </nav>`;
  }

  private _subscribe(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._state = EMPTY_STATE;
    if (!this.navigationContext || !this.targetStackId) return;
    this._unsubscribe = this.navigationContext.subscribe(
      this.targetStackId,
      (state) => {
        this._state = state;
        this.requestUpdate();
      },
    );
  }

  private readonly _handlePointerEnter = (event: PointerEvent): void => {
    if (event.pointerType === "mouse") {
      (event.currentTarget as HTMLElement).classList.add("hovered");
    }
  };

  private readonly _handlePointerLeave = (event: PointerEvent): void => {
    (event.currentTarget as HTMLElement).classList.remove("hovered");
  };

  private readonly _handlePointerDown = (event: PointerEvent): void => {
    if (event.pointerType !== "mouse") {
      (event.currentTarget as HTMLElement).classList.remove("hovered");
    }
  };

  static styles = [controlTooltipStyles, activityStackNavigationStyles];
}

if (!customElements.get(ACTIVITY_STACK_NAVIGATION_TAG)) {
  customElements.define(
    ACTIVITY_STACK_NAVIGATION_TAG,
    ActivityStackNavigationComponent,
  );
}

declare global {
  interface HTMLElementTagNameMap {
    [ACTIVITY_STACK_NAVIGATION_TAG]: ActivityStackNavigationComponent;
  }
}
