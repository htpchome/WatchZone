import type { ReactiveController, ReactiveControllerHost } from "lit";
import { homeAssistantDateKey } from "../../../core/date-time";
import type { HomeAssistantLocale } from "../../../core/home-assistant";
import type { CameraSelectionContext } from "../../camera-selection-context";
import {
  adjacentAvailableDate,
  type MediaDateContext,
} from "../../media-date-context";

interface DayNavigationConfiguration {
  readonly cameraSelection?: CameraSelectionContext;
  readonly mediaDate?: MediaDateContext;
  readonly locale?: HomeAssistantLocale;
  readonly owner?: object;
  readonly targetModuleId?: string;
}

/** Consumes the active module's published dates; it performs no data queries. */
export class DayNavigationController implements ReactiveController {
  public availableDates: readonly string[] = [];
  public selectedDate?: string;
  private _connected = false;
  private _selection?: CameraSelectionContext;
  private _date?: MediaDateContext;
  private _target?: string;
  private _entityId?: string;
  private _unsubscribeSelection?: () => void;
  private _unsubscribeDate?: () => void;
  private _unsubscribeAvailability?: () => void;

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _configuration: () => DayNavigationConfiguration,
  ) {
    _host.addController(this);
  }

  public hostConnected(): void {
    this._connected = true;
    this._sync();
  }
  public hostUpdate(): void {
    if (this._connected) this._sync();
  }
  public hostDisconnected(): void {
    this._connected = false;
    this._unsubscribeSelection?.();
    this._unsubscribeSelection = undefined;
    this._selection = undefined;
    this._target = undefined;
    this._clearDate();
  }

  public date(): string {
    return (
      this.selectedDate ??
      homeAssistantDateKey(Date.now() / 1000, this._configuration().locale)
    );
  }
  public adjacent(direction: -1 | 1): string | undefined {
    return adjacentAvailableDate(this.availableDates, this.date(), direction);
  }
  public select(direction: -1 | 1): void {
    const date = this.adjacent(direction);
    if (date && this._entityId)
      this._date?.selectTemporary(
        this._entityId,
        date,
        this._configuration().owner ?? this,
      );
  }

  private _sync(): void {
    const config = this._configuration();
    if (
      config.cameraSelection === this._selection &&
      config.targetModuleId === this._target &&
      config.mediaDate === this._date
    )
      return;
    this._unsubscribeSelection?.();
    this._clearDate();
    this._selection = config.cameraSelection;
    this._target = config.targetModuleId;
    this._date = config.mediaDate;
    if (!this._selection || !this._target) return;
    this._unsubscribeSelection = this._selection.subscribe(
      this._target,
      (state) => {
        if (state.settled === false) return;
        const entityId = state.activeSelectionId ?? state.activeEntityId;
        if (entityId === this._entityId) return;
        this._clearDate();
        this._entityId = entityId;
        this._date = this._configuration().mediaDate;
        if (this._date && entityId) {
          this._unsubscribeDate = this._date.subscribe(entityId, (date) => {
            this.selectedDate = date;
            this._host.requestUpdate();
          });
          this._unsubscribeAvailability = this._date.subscribeAvailableDates(
            entityId,
            (dates) => {
              this.availableDates = dates;
              this._host.requestUpdate();
            },
          );
        }
        this._host.requestUpdate();
      },
    );
  }

  private _clearDate(): void {
    this._unsubscribeDate?.();
    this._unsubscribeAvailability?.();
    this._unsubscribeDate = undefined;
    this._unsubscribeAvailability = undefined;
    this._entityId = undefined;
    this._date = undefined;
    this.selectedDate = undefined;
    this.availableDates = [];
  }
}
