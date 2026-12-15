import type { StageLiveActivityContext } from "./live-activity-context";
import type { StageNavigationContext } from "./stage-navigation-context";
import type { CameraSessionContext } from "./camera-session-context";
import type { CameraSelectionContext } from "./camera-selection-context";
import type { ActivityFilterContext } from "./activity";
import type { HomeAssistant, HomeAssistantApi } from "../core/home-assistant";
import type { LocalizeFunction } from "../core/localization";
import type { TranslationKey } from "../core/localization";
import type { MediaDateContext } from "./media-date-context";
import type { ExportFilterContext } from "./export-filter-context";
import type { AuxiliaryPresentationContext } from "./auxiliary-presentation-context";
import type {
  ModuleStackNavigationContext,
  StageStackAccessoryConfiguration,
} from "./module-stack-navigation-context";
import type { StagePresentationClass } from "./layout";

export interface PlaceableBaseRuntimeContext {
  /** Public owning card boundary for card-scoped presentations. */
  readonly card?: HTMLElement;
  /** A Stage overlay covers the targeted camera header without replacing media. */
  readonly cameraHeaderHidden?: boolean;
  readonly api?: HomeAssistantApi;
  readonly hass?: HomeAssistant;
  readonly localize?: LocalizeFunction;
  readonly mobileStage?: boolean;
  readonly placeableId: string;
  /** Stable temporary-date scope shared by siblings in their nearest stack. */
  readonly mediaDateOwner?: object;
  /** Nearest stack supplying its own tab navigation instead of module-local controls. */
  readonly stackNavigationId?: string;
  /** True when Home Assistant is rendering the disposable editor preview. */
  readonly preview?: boolean;
  /** Snapshot-only camera composition while positioning HA elements. */
  readonly cameraPositioningPreview?: boolean;
  readonly stagePresentation?: StagePresentationClass;
}

export interface PlaceableContextBindings {
  readonly activityFilter: ActivityFilterContext;
  readonly auxiliaryPresentation: AuxiliaryPresentationContext;
  readonly cameraSelection: CameraSelectionContext;
  readonly cameraSession: CameraSessionContext;
  readonly stageNavigation: StageNavigationContext;
  readonly liveActivity: StageLiveActivityContext;
  readonly exportFilter: ExportFilterContext;
  readonly mediaDate: MediaDateContext;
  readonly moduleStackNavigation: ModuleStackNavigationContext;
}

export type PlaceableContextKey = keyof PlaceableContextBindings;
export type PlaceableRuntimeContext<
  TContext extends PlaceableContextKey = PlaceableContextKey,
> = PlaceableBaseRuntimeContext & Pick<PlaceableContextBindings, TContext>;

export interface PlaceablePreparation {
  release(): void;
}

export interface PlaceableDefinition<
  TConfig = unknown,
  TContext extends PlaceableContextKey = PlaceableContextKey,
> {
  readonly contextKeys?: readonly TContext[];
  readonly type: string;
  createElement(): HTMLElement;
  define(): Promise<void>;
  getEntityIds(config: TConfig): readonly string[];
  prepare?(
    config: TConfig,
    context: PlaceableRuntimeContext<TContext>,
  ): Promise<PlaceablePreparation | undefined>;
  updateElement(
    element: HTMLElement,
    config: TConfig,
    context: PlaceableRuntimeContext<TContext>,
  ): void;
  validateConfig(value: unknown): TConfig;
}

export type ModuleDefinition<
  TConfig = unknown,
  TContext extends PlaceableContextKey = PlaceableContextKey,
> = PlaceableDefinition<TConfig, TContext>;
export type ComponentDefinition<
  TConfig = unknown,
  TContext extends PlaceableContextKey = PlaceableContextKey,
> = PlaceableDefinition<TConfig, TContext>;

export interface PlaceableLoaderRegistration {
  readonly load: () => Promise<PlaceableDefinition>;
  readonly navigation?: {
    readonly icon: string;
    readonly labelKey: TranslationKey;
  };
  readonly placeholder?:
    | "activity"
    | "review-activity"
    | "camera"
    | "camera-navigation"
    | "control"
    | "thumbnails";
  readonly stackAccessories?: (
    config: unknown,
  ) => StageStackAccessoryConfiguration | undefined;
}

export type PlaceableLoaderMap = Readonly<
  Record<string, PlaceableLoaderRegistration>
>;
