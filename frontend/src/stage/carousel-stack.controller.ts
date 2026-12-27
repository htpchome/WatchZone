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
  CAROUSEL_FRAME_PLACEMENT_EVENT,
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
const carouselPlacement = unsafeStatic(CAROUSEL_FRAME_PLACEMENT_EVENT);
interface CarouselStackOwner {
  readonly host: ReactiveControllerHost;
  readonly cameraSession: CameraSessionContext;
  readonly navigation: ModuleStackNavigationContext;
  readonly localize: LocalizeFunction;
  readonly overlayButtonsPosition: () => "left" | "right";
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
  private readonly _sideFallbacks = new Set<string>();
  private _nodes: readonly StageStackNode[] = [];
  private _unsubscribe?: () => void;
  private readonly _interaction: OverlayInteractionController;
  public constructor(private readonly _owner: CarouselStackOwner) {
    this._interaction = new OverlayInteractionController(_owner.host);
  }

  public configure(nodes: readonly StageStackNode[], connected: boolean): void {
    this._nodes = nodes;
    for (const id of this.openStacks)
      if (!nodes.some((node) => node.id === id)) this.openStacks.delete(id);
    for (const id of this._sideFallbacks)
      if (
        !nodes.some(
          (node) => node.id === id && node.carouselPlacement === "side_drawer",
        )
      )
        this._sideFallbacks.delete(id);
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
  private _headerHidden(id: string): boolean {
    return this._nodes.some(
      (node) =>
        node.targetModuleId === id &&
        this.openStacks.has(node.id) &&
        (node.carouselPlacement === undefined ||
          node.carouselPlacement === "overlay" ||
          (node.carouselPlacement === "side_drawer" &&
            this._sideFallbacks.has(node.id))),
    );
  }
  public cameraOptions(cameraId: string, camera: HTMLElement | undefined) {
    return {
      headerHidden: this._headerHidden(cameraId),
      fullscreenTarget: (prepare?: boolean) =>
        this._fullscreenContainer(cameraId, camera, prepare),
    };
  }

  private _fullscreenContainer(
    cameraId: string,
    camera: HTMLElement | undefined,
    prepare = false,
  ): HTMLElement | undefined {
    const slot = camera?.parentElement;
    const container = slot?.parentElement;
    if (!slot || !container?.matches(".stage-grid, .stage-container"))
      return undefined;
    const stackIds = new Set(
      this._nodes
        .filter((node) => node.targetModuleId === cameraId)
        .map((node) => node.id),
    );
    const children = Array.from(container.children);
    const stacks = children.filter(
      (child) =>
        child.classList.contains("stage-carousel") &&
        stackIds.has(child.getAttribute("data-layout-node") ?? ""),
    );
    if (!stacks.length) return undefined;

    // The shell also owns downstream dialogs opened by the carousel.
    const shell = container.closest<HTMLElement>(".shell");
    if (!shell) return undefined;
    if (prepare) {
      for (const item of shell.querySelectorAll(
        "[data-stage-fullscreen-item]",
      )) {
        item.removeAttribute("data-stage-fullscreen-item");
      }
      for (const item of [slot, ...stacks]) {
        item.setAttribute("data-stage-fullscreen-item", "");
      }
      for (
        let track: Element | null = container;
        track && track !== shell;
        track = track.parentElement
      ) {
        track.setAttribute("data-stage-fullscreen-item", "");
      }
    }
    return shell;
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
      style=${`${style};${carouselStackInlineStyles};--wzc-carousel-camera-radius:${radius}`}
      .placement=${node.carouselPlacement ?? "overlay"} .open=${open} .activeId=${activeId}
      .side=${owner.overlayButtonsPosition() === "left" ? "right" : "left"}
      .handleVisible=${owner.cameraSession.session?.overlayVisible === true}
      .overlayInteraction=${this._interaction}
      .label=${owner.localize("navigation.activity")}
      .openLabel=${owner.localize("carousel.open")} .closeLabel=${owner.localize("carousel.close")}
      .dismissLabel=${owner.localize("common.close")}
      .previousLabel=${owner.localize("carousel.previous")} .nextLabel=${owner.localize("carousel.next")}
      .items=${state.items.map((item) => ({ id: item.id, icon: item.icon, label: item.labelKey ? owner.localize(item.labelKey) : item.id }))}
      @${carouselPlacement}=${(
        event: CustomEvent<{
          placement: NonNullable<StageStackNode["carouselPlacement"]>;
        }>,
      ) => {
        event.stopPropagation();
        if (node.carouselPlacement !== "side_drawer") return;
        const fallsBack = event.detail.placement === "overlay";
        if (this._sideFallbacks.has(node.id) === fallsBack) return;
        if (fallsBack) this._sideFallbacks.add(node.id);
        else this._sideFallbacks.delete(node.id);
        owner.changed();
      }}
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
      ${open ? html`<div slot="accessories">${this.accessories(node).map((accessory) => owner.renderRecord(accessory))}</div>` : nothing}
    </${carouselTag}>`;
  }
}
