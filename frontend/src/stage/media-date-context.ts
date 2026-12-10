type MediaDateListener = (selectedDate: string | undefined) => void;
type MediaAvailabilityListener = (availableDates: readonly string[]) => void;

const EMPTY_DATES: readonly string[] = [];

interface MediaAvailability {
  readonly availableDates: readonly string[];
  readonly owner: object;
}

/** Calendar selection and camera-scoped browsing shared within one Stage. */
export class MediaDateContext {
  private _calendarDate?: string;
  private readonly _temporaryDates = new Map<
    string,
    { readonly date: string; readonly owner: object }
  >();
  private readonly _listeners = new Set<() => void>();
  private readonly _availability = new Map<string, MediaAvailability>();

  public selectedDate(entityId: string): string | undefined {
    return this._temporaryDates.get(entityId)?.date ?? this._calendarDate;
  }

  /** An explicit calendar choice applies to every camera and replaces browsing. */
  public select(selectedDate: string | undefined): void {
    this._calendarDate = selectedDate;
    this._temporaryDates.clear();
    this._publish();
  }

  public selectTemporary(entityId: string, date: string, owner: object): void {
    this._temporaryDates.set(entityId, { date, owner });
    this._publish();
  }

  /** Transfer an active browsing date when another recording presentation arrives. */
  public adoptTemporary(entityId: string, owner: object): void {
    const current = this._temporaryDates.get(entityId);
    if (current) this._temporaryDates.set(entityId, { ...current, owner });
  }

  public releaseTemporary(owner: object | undefined): void {
    for (const [entityId, temporary] of this._temporaryDates) {
      if (temporary.owner === owner) this._temporaryDates.delete(entityId);
    }
    this._publish();
  }

  public subscribe(entityId: string, listener: MediaDateListener): () => void {
    return this._subscribe(() => this.selectedDate(entityId), listener);
  }

  public publishAvailableDates(
    entityId: string,
    owner: object,
    availableDates: readonly string[],
  ): void {
    const previous = this._availability.get(entityId);
    const dates =
      previous &&
      availableDates.length === previous.availableDates.length &&
      availableDates.every(
        (date, index) => date === previous.availableDates[index],
      )
        ? previous.availableDates
        : availableDates.length
          ? [...availableDates]
          : EMPTY_DATES;
    if (previous?.owner === owner && dates === previous.availableDates) return;
    this._availability.set(entityId, { owner, availableDates: dates });
    this._publish();
  }

  public clearAvailableDates(entityId: string, owner: object): void {
    if (this._availability.get(entityId)?.owner !== owner) return;
    this._availability.delete(entityId);
    this._publish();
  }

  public subscribeAvailableDates(
    entityId: string,
    listener: MediaAvailabilityListener,
  ): () => void {
    return this._subscribe(
      () => this._availability.get(entityId)?.availableDates ?? EMPTY_DATES,
      listener,
    );
  }

  private _subscribe<T>(
    read: () => T,
    listener: (value: T) => void,
  ): () => void {
    let previous = read();
    const notify = (): void => {
      const value = read();
      if (value !== previous) {
        previous = value;
        listener(value);
      }
    };
    this._listeners.add(notify);
    listener(previous);
    return () => {
      this._listeners.delete(notify);
    };
  }

  private _publish(): void {
    for (const listener of this._listeners) listener();
  }
}

/** Nearest retained civil day, shared by inline and composed day controls. */
export function adjacentAvailableDate(
  dates: readonly string[],
  current: string,
  direction: -1 | 1,
): string | undefined {
  const ordered = [...new Set(dates)].sort();
  return direction > 0
    ? ordered.find((date) => date > current)
    : ordered.filter((date) => date < current).at(-1);
}
