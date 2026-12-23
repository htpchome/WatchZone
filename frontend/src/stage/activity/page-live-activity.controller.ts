import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { AlertTakeoverMode } from "../../core/config";
import type { ReviewItem } from "../../api/reviews";
import type {
  LiveActivityPageNavigation,
  StageLiveActivityContext,
} from "../live-activity-context";
import {
  LiveActivityHighlightController,
  type LiveActivityClassification,
  type LiveActivityHighlightContext,
} from "./live-activity.controller";

type ActivityPage = "camera" | "preview";
type ActivityPolicy = Omit<
  LiveActivityHighlightContext,
  "onTakeover" | "onTakeoverEnd"
>;
interface PageBinding {
  readonly owner: object;
  readonly page: ActivityPage;
  readonly context: () => LiveActivityHighlightContext;
  readonly changed: () => void;
}
const EMPTY_POLICY: ActivityPolicy = {
  entityIds: [],
  highlightMode: "both",
  startTakeoverEnabled: false,
  takeoverMode: "off",
};

/** The card owns subscriptions and FIFO takeover state; pages own presentation only. */
export class SharedLiveActivitySession {
  private _binding?: PageBinding;
  private readonly _observers = new Set<() => void>();
  private _policy: ActivityPolicy = EMPTY_POLICY;
  private _continuation?: ActivityPolicy;
  private _returnToPreview = false;
  private _preserveSuppression = false;
  private _connected = false;
  private readonly _controller: LiveActivityHighlightController;

  public constructor(private readonly _navigation: LiveActivityPageNavigation) {
    const host: ReactiveControllerHost = {
      addController: () => undefined,
      removeController: () => undefined,
      requestUpdate: () => {
        this._binding?.changed();
        for (const observer of this._observers) observer();
      },
      updateComplete: Promise.resolve(true),
    };
    this._controller = new LiveActivityHighlightController(host, () =>
      this._context(),
    );
  }

  public get controller(): LiveActivityHighlightController {
    return this._controller;
  }
  public get takeoverMode(): AlertTakeoverMode {
    return this._context().takeoverMode;
  }

  public connect(): void {
    if (this._connected) return;
    this._connected = true;
    this._controller.hostConnected();
  }
  public disconnect(): void {
    this._connected = false;
    this._controller.hostDisconnected();
  }
  public attach(binding: PageBinding): void {
    if (this._binding?.owner !== binding.owner)
      this._preserveSuppression = true;
    this._binding = binding;
    this.update();
  }
  public detach(owner: object): void {
    if (this._binding?.owner !== owner) return;
    this._policy = policyFrom(this._binding.context());
    this._binding = undefined;
  }
  public observe(changed: () => void): () => void {
    this._observers.add(changed);
    return () => this._observers.delete(changed);
  }
  public update(): void {
    if (this._binding) {
      const next = policyFrom(this._binding.context());
      if (
        this._continuation &&
        (next.api?.identity !== this._continuation.api?.identity ||
          next.entityIds.join("\u0000") !==
            this._continuation.entityIds.join("\u0000"))
      ) {
        this._controller.suppressCurrentActivity();
        this._continuation = undefined;
        this._returnToPreview = false;
      }
      this._policy = next;
    }
    this._controller.hostUpdate();
    this._preserveSuppression = false;
  }
  public userSelected(entityId: string): void {
    this._returnToPreview = false;
    this._controller.userSelected(entityId);
  }
  public userNavigated(entityId?: string): void {
    this._controller.suppressCurrentActivity();
    this._returnToPreview = false;
    if (!entityId) this._continuation = undefined;
    this._preserveSuppression = true;
  }

  private _context(): LiveActivityHighlightContext {
    const pageContext = this._binding?.context();
    return {
      ...(this._continuation ?? pageContext ?? this._policy),
      activeEntityId: pageContext?.activeEntityId,
      highlightMode: pageContext?.highlightMode ?? this._policy.highlightMode,
      preserveSuppression: this._preserveSuppression,
      onTakeover: this._takeover,
      onTakeoverEnd: this._takeoverEnded,
    };
  }
  private readonly _takeover = (entityId: string): void => {
    if (this._binding?.page === "preview") {
      this._continuation = policyFrom(this._binding.context());
      this._returnToPreview = true;
      this._navigation.openCamera(entityId);
    } else if (this._binding?.page === "camera") {
      this._binding.context().onTakeover(entityId);
    } else if (this._continuation) this._navigation.openCamera(entityId);
  };
  private readonly _takeoverEnded = (
    returnEntityId: string | undefined,
  ): boolean => {
    if (this._returnToPreview) {
      this._continuation = undefined;
      this._returnToPreview = false;
      return this._navigation.openPreview();
    }
    this._continuation = undefined;
    return this._binding?.context().onTakeoverEnd?.(returnEntityId) ?? false;
  };
}

/** Reactive page adapter for a card-owned session, without retaining detached pages. */
export class PageLiveActivityController implements ReactiveController {
  private _connected = false;
  private _session?: SharedLiveActivitySession;
  private _unobserve?: () => void;
  private _contextOwner?: StageLiveActivityContext;
  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _context: () => LiveActivityHighlightContext,
    private readonly _shared: () => StageLiveActivityContext | undefined,
    private readonly _page: ActivityPage,
    private readonly _observeOnly?: () => boolean,
  ) {
    _host.addController(this);
  }

  public get classifications(): ReadonlyMap<
    string,
    LiveActivityClassification
  > {
    return this._session?.controller.classifications ?? new Map();
  }
  public get classification(): LiveActivityClassification | undefined {
    return this._session?.controller.classification;
  }
  public get takeoverEnabled(): boolean {
    return this._session?.controller.takeoverEnabled ?? false;
  }
  public get effectiveTakeoverMode(): AlertTakeoverMode {
    return this._session?.takeoverMode ?? this._context().takeoverMode;
  }
  public reviewsFor(entityId: string | undefined): readonly ReviewItem[] {
    return this._session?.controller.reviewsFor(entityId) ?? [];
  }
  public hasActivity(
    entityId: string,
    classification?: LiveActivityClassification,
  ): boolean {
    return (
      this._session?.controller.hasActivity(entityId, classification) ?? false
    );
  }
  public toggleTakeover(): void {
    if (!this._unobserve) this._session?.controller.toggleTakeover();
  }
  public userSelected(entityId: string): void {
    if (!this._unobserve) this._session?.userSelected(entityId);
  }
  public hostConnected(): void {
    this._connected = true;
    this._bind();
  }
  public hostUpdate(): void {
    if (!this._connected) return;
    this._bind();
    if (!this._unobserve) this._session?.update();
  }
  public hostDisconnected(): void {
    this._connected = false;
    this._unbind();
    this._session = undefined;
    this._contextOwner = undefined;
  }

  private _bind(): void {
    const context = this._shared();
    const observeOnly = !!context && this._observeOnly?.() === true;
    if (context === this._contextOwner && observeOnly === !!this._unobserve)
      return;
    this._unbind();
    this._contextOwner = context;
    this._session = context?.session(
      (navigation) => new SharedLiveActivitySession(navigation),
    );
    if (observeOnly) {
      this._unobserve = this._session?.observe(() =>
        this._host.requestUpdate(),
      );
      return;
    }
    this._session?.attach({
      owner: this,
      page: this._page,
      context: this._context,
      changed: () => this._host.requestUpdate(),
    });
  }

  private _unbind(): void {
    if (this._unobserve) this._unobserve();
    else this._session?.detach(this);
    this._unobserve = undefined;
  }
}

function policyFrom(context: LiveActivityHighlightContext): ActivityPolicy {
  return {
    activeEntityId: context.activeEntityId,
    api: context.api,
    entityIds: [...context.entityIds],
    sensorsByEntity: context.sensorsByEntity,
    highlightMode: context.highlightMode,
    startTakeoverEnabled: context.startTakeoverEnabled,
    takeoverMode: context.takeoverMode,
  };
}
