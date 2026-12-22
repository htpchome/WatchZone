import { lastFocusedCamera } from "../../core/camera-navigation";
import { composedParentElement } from "../../core/composed-tree";
import { CARD_TAG, CARD_TYPE } from "../../core/constants";
import type {
  LayoutRuntime,
  StageNavigationSnapshot,
} from "../../stage/layout-runtime";

const EDIT_DIALOG = "hui-dialog-edit-card";
const MAX_RETAINED_CARDS = 128;

type Card = HTMLElement & { preview?: boolean };
type FocusedCamera = ReturnType<typeof lastFocusedCamera>;
type LayoutElement = HTMLElement & {
  readonly cards?: readonly HTMLElement[];
  readonly path?: readonly (string | number)[];
  readonly index?: number;
  readonly lovelace?: { readonly urlPath?: string | null };
};

interface CardNavigation {
  readonly camera: FocusedCamera;
  readonly stage: StageNavigationSnapshot;
}

interface CardBinding {
  readonly key?: string;
  readonly runtime: LayoutRuntime;
}

interface EditorSession {
  readonly origin: Card;
  readonly key?: string;
  readonly initialCamera: FocusedCamera;
  dialog?: HTMLElement;
  preview?: Card;
}

const documents = new WeakMap<Document, HomeAssistantCardNavigation>();

export function bindCardNavigation(card: Card, runtime: LayoutRuntime): void {
  const document = card.ownerDocument;
  let navigation = documents.get(document);
  if (!navigation) {
    navigation = new HomeAssistantCardNavigation(document);
    documents.set(document, navigation);
  }
  navigation.bind(card, runtime);
}

export function cardEditorDialog(
  element: HTMLElement,
): HTMLElement | undefined {
  return ancestors(element).find(({ localName }) => localName === EDIT_DIALOG);
}

export function releaseCardNavigation(card: Card): void {
  documents.get(card.ownerDocument)?.release(card);
}

class HomeAssistantCardNavigation {
  private readonly _bindings = new WeakMap<Card, CardBinding>();
  private readonly _mounted = new Map<string, Card>();
  private readonly _remembered = new Map<string, CardNavigation>();
  private _opening?: EditorSession;
  private _editor?: EditorSession;

  constructor(private readonly _document: Document) {
    _document.addEventListener("ll-edit-card", this._onEdit, true);
    _document.addEventListener("show-dialog", this._onShowDialog, true);
    _document.addEventListener("dialog-closed", this._onCloseDialog, true);
  }

  public bind(card: Card, runtime: LayoutRuntime): void {
    if (!card.isConnected) return;
    const binding = this._bindings.get(card);
    const chain = ancestors(card);
    const dialog = chain.find(({ localName }) => localName === EDIT_DIALOG);
    if (dialog) {
      if (binding || !card.preview) return;
      const editor = this._editor;
      if (!editor || (editor.dialog && editor.dialog !== dialog)) return;
      editor.dialog = dialog;
      const camera = editor.preview
        ? (lastFocusedCamera(editor.preview) ?? editor.initialCamera)
        : editor.initialCamera;
      editor.preview = card;
      this._bindings.set(card, { runtime });
      openCamera(runtime, camera);
      return;
    }

    const key = this._dashboardKey(chain);
    if (!key) return;
    const previous = this._mounted.get(key);
    if (previous && previous !== card) this.release(previous);
    this._mounted.set(key, card);
    if (binding?.key === key) return;
    this._bindings.set(card, { key, runtime });
    const saved = this._remembered.get(key);
    if (saved) {
      openCamera(runtime, saved.camera);
      runtime.restoreNavigation(saved.stage);
    }
  }

  public release(card: Card): void {
    const binding = this._bindings.get(card);
    const key = binding?.key;
    if (!binding || !key || this._mounted.get(key) !== card) return;
    const camera = lastFocusedCamera(card);
    const stage = binding.runtime.navigationSnapshot();
    this._mounted.delete(key);
    if (camera || !this._remembered.has(key))
      this._remember(key, { camera, stage });
  }

  private _dashboardKey(chain: readonly LayoutElement[]): string | undefined {
    const wrapper = chain.find(({ localName }) => localName === "hui-card");
    if (!wrapper) return undefined;
    const view = chain.find(({ localName }) => localName === "hui-view");
    const section = chain.find(({ localName }) => localName === "hui-section");
    const dashboard =
      view?.lovelace?.urlPath ?? this._document.location.pathname.split("/")[1];
    // Old frontends supply view and section indexes instead of a config path.
    for (const layout of chain) {
      const index = Array.isArray(layout.cards)
        ? layout.cards.indexOf(wrapper)
        : -1;
      if (index < 0) continue;
      let path = layout.path;
      if (!Array.isArray(path)) {
        if (typeof view?.index !== "number") continue;
        path = ["views", view.index];
        if (section) {
          if (typeof section.index !== "number") continue;
          path = [...path, "sections", section.index];
        }
      }
      return JSON.stringify([dashboard, ...path, "cards", index]);
    }
    return undefined;
  }

  private _remember(key: string, selection: CardNavigation): void {
    this._remembered.delete(key);
    this._remembered.set(key, selection);
    if (this._remembered.size > MAX_RETAINED_CARDS)
      this._remembered.delete(this._remembered.keys().next().value!);
  }

  private readonly _onEdit = (event: Event): void => {
    this._opening = undefined;
    const wrapper = event
      .composedPath()
      .find(
        (node): node is HTMLElement =>
          node instanceof HTMLElement &&
          (node.localName === "hui-card-edit-mode" ||
            node.localName === "hui-card-options"),
      );
    const cards = wrapper?.querySelectorAll<Card>(CARD_TAG);
    const origin = cards?.length === 1 ? cards[0] : undefined;
    if (!origin) return;
    const chain = ancestors(origin);
    if (chain.some(({ localName }) => localName === EDIT_DIALOG)) return;
    const key = this._bindings.get(origin)?.key ?? this._dashboardKey(chain);
    const opening = {
      origin,
      key,
      initialCamera:
        lastFocusedCamera(origin) ??
        (key ? this._remembered.get(key)?.camera : undefined),
    };
    this._opening = opening;
    queueMicrotask(() => {
      if (this._opening === opening) this._opening = undefined;
    });
  };

  private readonly _onShowDialog = (event: Event): void => {
    const detail = (
      event as CustomEvent<{
        dialogTag?: string;
        dialogParams?: { cardConfig?: { type?: string }; isNew?: boolean };
      }>
    ).detail;
    if (detail?.dialogTag !== EDIT_DIALOG) return;
    this._editor =
      !detail.dialogParams?.isNew &&
      detail.dialogParams?.cardConfig?.type === CARD_TYPE
        ? this._opening
        : undefined;
    this._opening = undefined;
  };

  private readonly _onCloseDialog = (event: Event): void => {
    const editor = this._editor;
    const dialog = event.composedPath()[0];
    if (
      !editor ||
      !(dialog instanceof HTMLElement) ||
      dialog.localName !== EDIT_DIALOG ||
      (editor.dialog && editor.dialog !== dialog)
    )
      return;
    this._editor = undefined;
    const camera = editor.preview && lastFocusedCamera(editor.preview);
    if (
      !camera ||
      (camera.entityId === editor.initialCamera?.entityId &&
        camera.presentation === editor.initialCamera.presentation)
    )
      return;

    const { origin, key } = editor;
    const mounted = origin.isConnected
      ? origin
      : key
        ? this._mounted.get(key)
        : undefined;
    const runtime = mounted && this._bindings.get(mounted)?.runtime;
    if (runtime) openCamera(runtime, camera);
    else if (key) {
      const previous = this._remembered.get(key);
      if (previous) this._remember(key, { ...previous, camera });
    }
  };
}

function ancestors(element: HTMLElement): LayoutElement[] {
  const chain: LayoutElement[] = [];
  for (let node: HTMLElement | undefined = element; node;) {
    chain.push(node);
    node = composedParentElement(node);
  }
  return chain;
}

function openCamera(runtime: LayoutRuntime, camera: FocusedCamera): void {
  if (camera)
    runtime.stageNavigation?.openCamera(camera.entityId, camera.presentation);
}
