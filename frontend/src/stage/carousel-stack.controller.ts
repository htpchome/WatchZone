import {
  html,
  nothing,
  type ReactiveControllerHost,
  type TemplateResult,
} from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import {
  ACTIVITY_CALENDAR_COMPONENT_TYPE,
  ACTIVITY_FILTER_COMPONENT_TYPE,
  CAROUSEL_FRAME_TAG,
  CAROUSEL_FRAME_CHANGE_EVENT,
} from "../core/constants";
import type { LocalizeFunction } from "../core/localization";
import "../ui/carousel-frame";
import { carouselStackInlineStyles } from "./carousel-stack.styles";
import type { CameraSessionContext } from "./camera-session-context";
import { OverlayInteractionController } from "./overlay-interaction.controller";
import type { ModuleStackNavigationContext } from "./module-stack-navigation-context";
import type {
  StageStackNode,
  StageComponentNode,
  StageModuleNode,
} from "./layout";

const carouselTag = unsafeStatic(CAROUSEL_FRAME_TAG);
const carouselChange = unsafeStatic(CAROUSEL_FRAME_CHANGE_EVENT);
interface CarouselStackOwner {
  readonly host: ReactiveControllerHost;
  readonly cameraSession: CameraSessionContext;
  readonly navigation: ModuleStackNavigationContext;
  readonly localize: LocalizeFunction;
  readonly changed: () => void;
  readonly renderRecord: (
    node: StageComponentNode | StageModuleNode,
    className?: string,
  ) => TemplateResult | typeof nothing;
  readonly renderStack: (node: StageStackNode) => TemplateResult;
}

/** Lazy Stage composition for camera-adjacent activity stacks. */
export class CarouselStackController {
  public readonly openStacks = new Set<string>();
  private _nodes: readonly StageStackNode[] = [];
  private _unsubscribe?: () => void;
  private readonly _interaction: OverlayInteractionController;
  public constructor(private readonly _owner: CarouselStackOwner) {
    this._interaction = new OverlayInteractionController(_owner.host);
  }

  public configure(nodes: readonly StageStackNode[], connected: boolean): void {
    this._nodes = nodes;
    if (nodes.length && connected) {
      if (!this._unsubscribe) {
        let visible = this._owner.cameraSession.session?.overlayVisible;
        this._unsubscribe = this._owner.cameraSession.subscribe((session) => {
          this._interaction.configure(session);
          if (visible === session?.overlayVisible) return;
          visible = session?.overlayVisible;
          this._owner.host.requestUpdate();
        });
      }
    } else this.disconnect();
  }
  public disconnect(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._interaction.release();
    this._interaction.configure(undefined);
  }
  public headerHidden(id: string): boolean {
    return this._nodes.some(
      (node) => node.targetModuleId === id && this.openStacks.has(node.id),
    );
  }
  public accessories(node: StageStackNode): StageComponentNode[] {
    return [
      ACTIVITY_CALENDAR_COMPONENT_TYPE,
      ACTIVITY_FILTER_COMPONENT_TYPE,
    ].map((componentType) => ({
      componentType,
      config: { targetStackId: node.id, presentation: "card-modal" },
      id: `${node.id}:${componentType}`,
      kind: "component",
    }));
  }
  public render(
    node: StageStackNode,
    style: string,
    activeId?: string,
    camera?: HTMLElement,
  ): TemplateResult {
    const open = this.openStacks.has(node.id);
    const active = node.children.find(({ id }) => id === activeId);
    const owner = this._owner;
    const state = owner.navigation.state(node.id);
    const rounded = (
      camera as (HTMLElement & { roundedCorners?: boolean }) | undefined
    )?.roundedCorners;
    const radius = rounded === false ? "0px" : "var(--wzc-live-radius)";
    return staticHtml`<${carouselTag}
      class="stage-placement stage-carousel" data-layout-node=${node.id} data-media-touch-ignore
      style=${`${style};${carouselStackInlineStyles};border-radius:${radius};clip-path:inset(0 round ${radius})`} .open=${open} .activeId=${activeId}
      .placement=${node.carouselPlacement ?? "overlay"} .anchor=${camera}
      .handleVisible=${owner.cameraSession.session?.overlayVisible === true}
      @pointerenter=${this._interaction.handlePointerEnter}
      @pointerleave=${this._interaction.handlePointerLeave}
      @focusin=${this._interaction.handleFocusIn}
      @focusout=${this._interaction.handleFocusOut}
      .label=${owner.localize("navigation.activity")}
      .openLabel=${owner.localize("carousel.open")} .closeLabel=${owner.localize("carousel.close")}
      .previousLabel=${owner.localize("carousel.previous")} .nextLabel=${owner.localize("carousel.next")}
      .items=${state.items.map((item) => ({ id: item.id, label: item.labelKey ? owner.localize(item.labelKey) : item.id }))}
      @${carouselChange}=${(
        event: CustomEvent<{ open: boolean; id?: string }>,
      ) => {
        event.stopPropagation();
        if (event.detail.open) this.openStacks.add(node.id);
        else {
          this.openStacks.delete(node.id);
          owner.cameraSession.session?.revealOverlay();
        }
        if (event.detail.id) owner.navigation.select(node.id, event.detail.id);
        owner.changed();
      }}>
      ${active ? html`<div class="stage-stack-content">${active.kind === "stack" ? owner.renderStack(active) : owner.renderRecord(active, "stage-stack-module")}</div>` : nothing}
      ${open ? html`<div slot="accessories" style="--wzc-stage-stack-button-size: var(--wzc-carousel-action-size); --wzc-toolbar-icon-button-radius: var(--wzc-carousel-accessory-radius);">${this.accessories(node).map((accessory) => owner.renderRecord(accessory))}</div>` : nothing}
    </${carouselTag}>`;
  }
}
