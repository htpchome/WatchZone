import type { ReactiveController, ReactiveControllerHost } from "lit";

import {
  HA_DIALOG_SCRIM_BACKGROUND_PROPERTY,
  HA_DIALOG_SCRIM_BACKDROP_FILTER_PROPERTY,
  HA_DIALOG_SURFACE_BACKGROUND_PROPERTY,
  HA_DIALOG_SURFACE_BACKDROP_FILTER_PROPERTY,
} from "../styles/theme-tokens";

const EDIT_CARD_DIALOG_TAG = "HUI-DIALOG-EDIT-CARD";
const CARD_ELEMENT_EDITOR_TAG = "HUI-CARD-ELEMENT-EDITOR";
const SECTION_PREVIEW_MAX_WIDTH = "100%";
const SECTION_PREVIEW_MAX_WIDTH_PROPERTY =
  "--ha-view-sections-column-max-width";
const DIALOG_CLOSED_EVENT = "dialog-closed";
const EDITOR_DIALOG_BACKGROUND_PROPERTY = "--wzc-editor-dialog-background";
const EDITOR_DIALOG_BACKDROP_FILTER_PROPERTY =
  "--wzc-editor-dialog-backdrop-filter";
const NESTED_SCRIM_BACKGROUND_PROPERTY = "--wzc-editor-nested-scrim-background";
const NESTED_SCRIM_FILTER_PROPERTY =
  "--wzc-editor-nested-scrim-backdrop-filter";

interface HomeAssistantEditCardDialog<T> extends HTMLElement {
  _cardConfig?: T;
  _updateDirtyState?(config: T): void;
}

type InlinePropertyState = readonly [value: string, priority: string];

type EditorDialogOverride = readonly [
  closeHandler: EventListener,
  previousPreviewWidth: InlinePropertyState,
  previousBackground: InlinePropertyState,
  previousBackdropFilter: InlinePropertyState,
];

const editorDialogOverrides = new WeakMap<HTMLElement, EditorDialogOverride>();
const closedEditorDialogs = new WeakSet<HTMLElement>();

function inlinePropertyState(
  element: HTMLElement,
  property: string,
): InlinePropertyState {
  return [
    element.style.getPropertyValue(property),
    element.style.getPropertyPriority(property),
  ];
}

function restoreInlineProperty(
  element: HTMLElement,
  property: string,
  previous: InlinePropertyState,
): void {
  // WebKit can retain an important declaration when restoring a weaker one.
  element.style.removeProperty(property);
  if (previous[0]) {
    element.style.setProperty(property, previous[0], previous[1]);
  }
}

function overrideInlineProperty(
  element: HTMLElement,
  property: string,
  value: string,
): void {
  if (
    element.style.getPropertyValue(property) === value &&
    element.style.getPropertyPriority(property) === "important"
  )
    return;
  element.style.setProperty(property, value, "important");
}

function releaseEditorDialog(dialog: HTMLElement): void {
  const override = editorDialogOverrides.get(dialog);
  if (!override) return;
  dialog.removeEventListener(DIALOG_CLOSED_EVENT, override[0]);
  restoreInlineProperty(
    dialog,
    SECTION_PREVIEW_MAX_WIDTH_PROPERTY,
    override[1],
  );
  restoreInlineProperty(
    dialog,
    HA_DIALOG_SURFACE_BACKGROUND_PROPERTY,
    override[2],
  );
  restoreInlineProperty(
    dialog,
    HA_DIALOG_SURFACE_BACKDROP_FILTER_PROPERTY,
    override[3],
  );
  editorDialogOverrides.delete(dialog);
}

function retainEditorDialog(dialog: HTMLElement, host: HTMLElement): void {
  if (closedEditorDialogs.has(dialog)) return;
  const hostStyle = getComputedStyle(host);
  let override = editorDialogOverrides.get(dialog);
  if (!override) {
    const closeHandler = (event: Event): void => {
      if (event.target !== dialog) return;
      closedEditorDialogs.add(dialog);
      releaseEditorDialog(dialog);
    };
    override = [
      closeHandler,
      inlinePropertyState(dialog, SECTION_PREVIEW_MAX_WIDTH_PROPERTY),
      inlinePropertyState(dialog, HA_DIALOG_SURFACE_BACKGROUND_PROPERTY),
      inlinePropertyState(dialog, HA_DIALOG_SURFACE_BACKDROP_FILTER_PROPERTY),
    ];
    editorDialogOverrides.set(dialog, override);
    dialog.addEventListener(DIALOG_CLOSED_EVENT, closeHandler);
  }
  overrideInlineProperty(
    dialog,
    SECTION_PREVIEW_MAX_WIDTH_PROPERTY,
    SECTION_PREVIEW_MAX_WIDTH,
  );
  overrideInlineProperty(
    dialog,
    HA_DIALOG_SURFACE_BACKGROUND_PROPERTY,
    hostStyle.getPropertyValue(EDITOR_DIALOG_BACKGROUND_PROPERTY).trim(),
  );
  overrideInlineProperty(
    dialog,
    HA_DIALOG_SURFACE_BACKDROP_FILTER_PROPERTY,
    hostStyle.getPropertyValue(EDITOR_DIALOG_BACKDROP_FILTER_PROPERTY).trim(),
  );
}

/** Isolates the narrow Home Assistant edit-dialog compatibility boundary. */
export class HomeAssistantEditorBridge<T> implements ReactiveController {
  private _dialog?: HomeAssistantEditCardDialog<T>;
  private readonly _childDialogs = new Set<string>();
  public get nestedDialogSuspended(): boolean {
    return this._childDialogs.size > 0;
  }
  private _nestedScrim?: readonly [InlinePropertyState, InlinePropertyState];

  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _ownsConfig: (config: unknown) => boolean,
  ) {
    _host.addController(this);
  }

  public hostConnected(): void {
    window.addEventListener("show-dialog", this._showChildDialog, true);
    window.addEventListener(DIALOG_CLOSED_EVENT, this._childDialogClosed, true);
    this._dialog = this._findDialog();
    if (!this._dialog) return;
    closedEditorDialogs.delete(this._dialog);
    retainEditorDialog(this._dialog, this._host);
  }

  public hostUpdated(): void {
    if (this._dialog) retainEditorDialog(this._dialog, this._host);
  }

  public hostDisconnected(): void {
    window.removeEventListener("show-dialog", this._showChildDialog, true);
    window.removeEventListener(
      DIALOG_CLOSED_EVENT,
      this._childDialogClosed,
      true,
    );
    this._childDialogs.clear();
    this.syncNestedDialogScrim(false);
    const dialog = this._dialog;
    if (dialog) {
      queueMicrotask(() => {
        if (dialog.isConnected) return;
        releaseEditorDialog(dialog);
      });
    }
    this._dialog = undefined;
  }

  /** HA target pickers/confirmations live at its dialog root, outside our native task. */
  private readonly _showChildDialog = (event: Event): void => {
    const detail = (
      event as CustomEvent<{
        dialogTag?: string;
        dialogImport?: () => Promise<unknown>;
      }>
    ).detail;
    const tag = detail?.dialogTag;
    // HA's notification manager is non-modal and never publishes dialog-closed.
    if (
      !tag ||
      tag === "notification-manager" ||
      (!this.nestedDialogSuspended &&
        !event.composedPath().includes(this._host))
    )
      return;
    const task = this._host.shadowRoot?.querySelector<HTMLDialogElement>(
      ".camera-editor-dialog",
    );
    if (!task?.open && !this.nestedDialogSuspended) return;
    this._childDialogs.add(tag);
    const importDialog = detail.dialogImport;
    if (importDialog)
      detail.dialogImport = async () => {
        try {
          return await importDialog();
        } catch (error) {
          this._releaseChildDialog(tag);
          throw error;
        }
      };
    // HA captures its focus-restoration target synchronously while handling the
    // same request. Keep the opener focused until that root handler has run.
    queueMicrotask(() => {
      if (this._childDialogs.has(tag) && task?.open) task.close();
    });
  };
  private readonly _childDialogClosed = (event: Event): void => {
    const tag = (event as CustomEvent<{ dialog?: string }>).detail?.dialog;
    if (tag) this._releaseChildDialog(tag);
  };
  private _releaseChildDialog(tag: string): void {
    if (!this._childDialogs.delete(tag)) return;
    if (!this.nestedDialogSuspended) this._host.requestUpdate();
  }

  /** The topmost task dims both editor and dashboard, without stacking scrims. */
  public syncNestedDialogScrim(open: boolean): void {
    const dialog = this._dialog;
    if (!dialog) return;
    if (open && !this._nestedScrim && !closedEditorDialogs.has(dialog)) {
      // Freeze the task's theme values before changing their inherited HA inputs.
      const style = getComputedStyle(this._host);
      this._host.style.setProperty(
        NESTED_SCRIM_BACKGROUND_PROPERTY,
        style.getPropertyValue("--wzc-dialog-scrim-background").trim(),
      );
      this._host.style.setProperty(
        NESTED_SCRIM_FILTER_PROPERTY,
        style.getPropertyValue("--wzc-dialog-scrim-backdrop-filter").trim(),
      );
      this._nestedScrim = [
        inlinePropertyState(dialog, HA_DIALOG_SCRIM_BACKGROUND_PROPERTY),
        inlinePropertyState(dialog, HA_DIALOG_SCRIM_BACKDROP_FILTER_PROPERTY),
      ];
      overrideInlineProperty(
        dialog,
        HA_DIALOG_SCRIM_BACKGROUND_PROPERTY,
        "transparent",
      );
      overrideInlineProperty(
        dialog,
        HA_DIALOG_SCRIM_BACKDROP_FILTER_PROPERTY,
        "none",
      );
    } else if (!open && this._nestedScrim) {
      restoreInlineProperty(
        dialog,
        HA_DIALOG_SCRIM_BACKGROUND_PROPERTY,
        this._nestedScrim[0],
      );
      restoreInlineProperty(
        dialog,
        HA_DIALOG_SCRIM_BACKDROP_FILTER_PROPERTY,
        this._nestedScrim[1],
      );
      this._nestedScrim = undefined;
      this._host.style.removeProperty(NESTED_SCRIM_BACKGROUND_PROPERTY);
      this._host.style.removeProperty(NESTED_SCRIM_FILTER_PROPERTY);
    }
  }

  public commitDraftForSave(draft: T): boolean {
    const dialog = this._dialog ?? this._findDialog();
    if (
      !dialog ||
      !("_cardConfig" in dialog) ||
      !this._ownsConfig(dialog._cardConfig)
    ) {
      return false;
    }
    dialog._cardConfig = draft;
    dialog._updateDirtyState?.(draft);
    return true;
  }

  /** Nested cards must update their owning container through config-changed. */
  public isNestedCardEdit(): boolean {
    const dialog = this._dialog ?? this._findDialog();
    return Boolean(
      dialog &&
      "_cardConfig" in dialog &&
      dialog._cardConfig !== undefined &&
      !this._ownsConfig(dialog._cardConfig),
    );
  }

  public isSaveClick(event: Event): boolean {
    const dialog = this._dialog ?? this._findDialog();
    if (!dialog) return false;
    const path = event.composedPath();
    return (
      path.includes(dialog) &&
      path.some(
        (item) => item instanceof HTMLElement && item.slot === "primaryAction",
      )
    );
  }

  /** HA provides the owning section to its card element editor. */
  public get sectionColumnSpan(): number | undefined {
    const editor = this._findAncestor(CARD_ELEMENT_EDITOR_TAG) as
      (HTMLElement & { sectionConfig?: { column_span?: number } }) | undefined;
    const section = editor?.sectionConfig;
    if (!section || this.isNestedCardEdit()) return undefined;
    return section.column_span ?? 1;
  }

  private _findDialog(): HomeAssistantEditCardDialog<T> | undefined {
    return this._findAncestor(EDIT_CARD_DIALOG_TAG) as
      HomeAssistantEditCardDialog<T> | undefined;
  }

  private _findAncestor(tagName: string): HTMLElement | undefined {
    let node: Node | null = this._host;
    for (let depth = 0; node && depth < 32; depth += 1) {
      if (node instanceof HTMLElement && node.tagName === tagName) return node;
      const root = node.getRootNode();
      node =
        node.parentElement ??
        (root instanceof ShadowRoot ? root.host : node.parentNode);
    }
    return undefined;
  }
}
