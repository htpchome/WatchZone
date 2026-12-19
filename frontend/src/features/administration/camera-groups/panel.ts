import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { repeat } from "lit/directives/repeat.js";
import {
  APP_NAME,
  CAMERA_GROUPS_PANEL_TAG,
  SORTABLE_LIST_TAG,
  SORTABLE_TILE_TAG,
  SORTABLE_REORDER_EVENT,
  TOAST_REGION_TAG,
} from "../../../core/constants";
import type {
  HomeAssistant,
  HomeAssistantApi,
} from "../../../core/home-assistant";
import type { TranslationParameters } from "../../../core/localization";
import type english from "../../../locales/administration/en.json";
import {
  listCameraGroups,
  saveCameraGroup,
  deleteCameraGroup,
  type CameraGroup,
  type CameraGroupListResult,
  type CameraGroupMutationResult,
} from "../../../api/camera-groups";
import type { SortableReorderDetail } from "../../../ui/sortable-list";
import { renderIcon } from "../../../ui/icons";
import { cameraGroupLabel } from "../../../ui/camera-group-label";
import { ToastManager } from "../../../ui/toast/manager";
import { cameraGroupsPanelStyles } from "./panel.styles";

const listTag = unsafeStatic(SORTABLE_LIST_TAG);
const tileTag = unsafeStatic(SORTABLE_TILE_TAG);
const toastTag = unsafeStatic(TOAST_REGION_TAG);
const reorderEvent = unsafeStatic(SORTABLE_REORDER_EVENT);
const CUSTOM_GROUP_SOURCE = "custom";
type GroupLocalize = (
  key: keyof typeof english,
  parameters?: TranslationParameters,
) => string;
interface GroupDraft {
  baseRevision: number;
  id?: string;
  scopeId: string;
  name: string;
  entityIds: string[];
}

/** Integration-owned group administration; member order belongs to its draft. */
export class CameraGroupsPanel extends LitElement {
  static properties = {
    active: { attribute: false },
    api: { attribute: false },
    hass: { attribute: false },
    entityIds: { attribute: false },
    localize: { attribute: false },
    _result: { state: true },
    _draft: { state: true },
    _pendingMember: { state: true },
    _busy: { state: true },
    _loading: { state: true },
    _deleteId: { state: true },
  };
  public active = true;
  public api?: HomeAssistantApi;
  public hass?: HomeAssistant;
  public entityIds: readonly string[] = [];
  public localize!: GroupLocalize;
  private _result?: CameraGroupListResult;
  private _draft?: GroupDraft;
  private _pendingMember = "";
  private _busy = false;
  private _loading = false;
  private _deleteId?: string;
  private _generation = 0;
  private _loadGeneration = 0;
  private _mutationGeneration = 0;
  private readonly _toasts = new ToastManager(this);

  connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated && this.api && this.active) void this._load();
  }
  disconnectedCallback(): void {
    this._dismissRemoval();
    this._generation++;
    this._loadGeneration++;
    this._mutationGeneration++;
    this._busy = false;
    super.disconnectedCallback();
  }
  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (!this.isConnected) return;
    const identityChanged =
      changed.has("api") &&
      (changed.get("api") as HomeAssistantApi | undefined)?.identity !==
        this.api?.identity;
    if (identityChanged) {
      this._generation++;
      this._loadGeneration++;
      this._mutationGeneration++;
      this._busy = false;
      this._loading = false;
      this._result = undefined;
      this._draft = undefined;
      this._pendingMember = "";
      this._dismissRemoval();
    }
    if (changed.has("active") && !this.active) {
      this._dismissRemoval();
      this._loadGeneration++;
      this._loading = false;
    }
    if (
      this.active &&
      (identityChanged ||
        changed.has("active") ||
        (changed.has("entityIds") &&
          JSON.stringify(changed.get("entityIds")) !==
            JSON.stringify(this.entityIds)))
    )
      void this._load();
  }
  private get _pending(): boolean {
    return this._busy || this._loading;
  }
  private get _draftStale(): boolean {
    return !!this._draft && this._draft.baseRevision !== this._result?.revision;
  }
  private get _canSave(): boolean {
    const draft = this._draft;
    if (
      !draft ||
      !this._result?.can_manage ||
      !this.active ||
      this._draftStale ||
      this._pending ||
      !draft.name.trim() ||
      draft.name.trim().length > 80
    )
      return false;
    const original = this._result.groups.find((group) => group.id === draft.id);
    if (original && !original.can_edit) return false;
    if (
      draft.scopeId &&
      !this._result.scopes.find((scope) => scope.id === draft.scopeId)
        ?.can_manage
    )
      return false;
    if (
      this._result.groups.some(
        (group) =>
          group.id !== draft.id &&
          (group.scope_id ?? "") === draft.scopeId &&
          group.name.toLowerCase() === draft.name.trim().toLowerCase(),
      )
    )
      return false;
    return (
      !original ||
      original.name !== draft.name.trim() ||
      JSON.stringify(original.entity_ids) !== JSON.stringify(draft.entityIds)
    );
  }
  private get _eligibleMembers(): readonly string[] {
    return this._draft?.scopeId
      ? (this._result?.scopes.find((scope) => scope.id === this._draft?.scopeId)
          ?.entity_ids ?? [])
      : Object.keys(this.hass?.states ?? {}).filter((id) =>
          id.startsWith("camera."),
        );
  }
  protected render() {
    if (!this.localize) return nothing;
    const result = this._result;
    const draft = this._draft;
    const scope = result?.scopes.find((item) => item.id === draft?.scopeId);
    const group = result?.groups.find((item) => item.id === draft?.id);
    const removing = result?.groups.find((item) => item.id === this._deleteId);
    const available = this._eligibleMembers.filter(
      (id) => !draft?.entityIds.includes(id),
    );
    return staticHtml`<h2>${this.localize("camera_groups.title")}</h2><${toastTag} mode="inline" .notices=${this._toasts.notices}></${toastTag}>
      <p class="guidance">${this.localize("camera_groups.shared_guidance", { app: APP_NAME })}</p>
      ${this._loading ? html`<p role="status">${this.localize("camera_groups.loading")}</p>` : nothing}
      ${!this._loading && !result ? html`<button type="button" class="wzc-button" @click=${() => void this._load()}>${this.localize("camera_groups.retry")}</button>` : nothing}
      ${
        result
          ? html`
              ${!result.can_manage ? html`<p class="hint">${this.localize("camera_groups.read_only")}</p>` : nothing}
              <div
                class="catalog"
                role="list"
                aria-label=${this.localize("camera_groups.title")}
              >
                ${repeat(
                  result.groups,
                  (group) => group.id,
                  (group) =>
                    html`<div class="group-tile" role="listitem">
                      <div class="copy">
                        <strong>${this._groupLabel(group)}</strong
                        ><small class="source"
                          >${this._sourceName(group)} ·
                          ${this.localize("camera_groups.camera_count", { count: group.entity_ids.length })}${group.unmapped_count ? ` · ${this.localize("camera_groups.unmapped_count", { count: group.unmapped_count })}` : ""}</small
                        >${group.source === "provider" && result.scopes.find((scope) => scope.id === group.scope_id)?.available === false ? html`<small class="hint">${this.localize("camera_groups.source_unavailable")}</small>` : nothing}
                      </div>
                      <button
                        class="wzc-icon-button"
                        type="button"
                        ?disabled=${this._pending || !result.can_manage || !group.can_edit}
                        title=${this.localize("camera_groups.edit", { name: this._groupLabel(group) })}
                        aria-label=${this.localize("camera_groups.edit", { name: this._groupLabel(group) })}
                        @click=${() => this._edit(group)}
                      >
                        ${renderIcon("edit")}
                      </button>
                      <button
                        class="wzc-icon-button"
                        type="button"
                        ?disabled=${this._pending || !result.can_manage || !group.can_edit}
                        title=${this.localize("camera_groups.remove", { name: this._groupLabel(group) })}
                        aria-label=${this.localize("camera_groups.remove", { name: this._groupLabel(group) })}
                        @click=${(event: MouseEvent) => this._requestRemoval(group.id, event.currentTarget as HTMLButtonElement)}
                      >
                        ${renderIcon("remove")}
                      </button>
                    </div>`,
                )}
              </div>
              ${!result.groups.length ? html`<p class="empty">${this.localize("camera_groups.empty")}</p>` : nothing}
              <div class="actions">
                <button
                  type="button"
                  class="wzc-button"
                  ?disabled=${this._pending || !result.can_manage || !!draft}
                  @click=${this._add}
                >
                  ${this.localize("camera_groups.add")}</button
                ><button
                  type="button"
                  class="wzc-button"
                  ?disabled=${this._pending}
                  @click=${() => void this._load()}
                >
                  ${this.localize("camera_groups.reload")}
                </button>
              </div>
            `
          : nothing
      }
      <dialog
        aria-labelledby="group-removal-heading"
        aria-describedby="group-removal-description"
        @close=${this._onRemovalClosed}
      >
        <header>
          <button
            type="button"
            class="wzc-icon-button"
            title=${this.localize("common.close")}
            aria-label=${this.localize("common.close")}
            @click=${this._dismissRemoval}
          >${renderIcon("close")}</button>
          <h2 id="group-removal-heading">${this.localize("camera_groups.remove_heading")}</h2>
        </header>
        <div id="group-removal-description" class="confirm-copy">
          ${removing ? this.localize("camera_groups.remove_confirm", { name: this._groupLabel(removing) }) : nothing}
          ${removing?.source === "provider" ? html`<strong class="source-removal-warning">${this.localize("camera_groups.remove_source_warning", { provider: removing.provider_name ?? this.localize("camera_groups.provider_source"), source: this._sourceName(removing) })}</strong>` : nothing}
        </div>
        <footer>
          <button type="button" class="wzc-button" autofocus @click=${this._dismissRemoval}>
            ${this.localize("common.cancel")}
          </button>
          <button
            type="button"
            class="wzc-button danger"
            ?disabled=${!removing || this._pending}
            @click=${() => this.renderRoot.querySelector("dialog")?.close("remove")}
          >
            ${this.localize("camera_groups.confirm_remove")}
          </button>
        </footer>
      </dialog>
      ${
        draft
          ? html`<form
              @submit=${(event: SubmitEvent) => {
                event.preventDefault();
                void this._save();
              }}
            >
              <h3>
                ${this.localize(draft.id ? "camera_groups.edit_title" : "camera_groups.add")}
              </h3>
              <label class="field"
                ><span>${this.localize("camera_groups.source")}</span>
                <select
                  data-source-picker
                  ?disabled=${this._pending || !!draft.id}
                  @change=${(event: Event) => {
                    if (this._pending || draft.id) return;
                    const value = (event.currentTarget as HTMLSelectElement)
                      .value;
                    if (
                      value !== CUSTOM_GROUP_SOURCE &&
                      !result!.scopes.some(
                        (scope) => scope.id === value && scope.can_manage,
                      )
                    )
                      return;
                    this._draft = {
                      ...draft,
                      scopeId: value === CUSTOM_GROUP_SOURCE ? "" : value,
                      entityIds: [],
                    };
                    this._pendingMember = "";
                  }}
                >
                  <option
                    value=${CUSTOM_GROUP_SOURCE}
                    ?selected=${!draft.scopeId}
                  >
                    ${this.localize("camera_groups.custom_source", { app: APP_NAME })}
                  </option>
                  ${result!.scopes.filter((scope) => scope.can_manage || scope.id === draft.scopeId).map((scope) => html`<option value=${scope.id} ?selected=${draft.scopeId === scope.id}>${scope.name}</option>`)}
                </select>
              </label>
              <label class="field"
                ><span>${this.localize("camera_groups.name")}</span
                ><input
                  type="text"
                  .value=${draft.name}
                  ?disabled=${this._pending}
                  maxlength="80"
                  @input=${(event: Event) => {
                    this._draft = {
                      ...draft,
                      name: (event.currentTarget as HTMLInputElement).value,
                    };
                  }}
              /></label>
              <h3>${this.localize("camera_groups.members")}</h3>
              <p class="hint">${this.localize("camera_groups.member_order")}</p>
              ${staticHtml`<${listTag} class="members" data-members aria-label=${this.localize("camera_groups.members")} @${reorderEvent}=${this._reorderMembers}>
          ${repeat(
            draft.entityIds,
            (id) => id,
            (
              id,
            ) => staticHtml`<${tileTag} item-key=${id} .localize=${this.localize} ?disabled=${this._pending || !result?.can_manage}>
            <span class="member-name" title=${id}>${this._cameraName(id)}</span>
            <button slot="actions" type="button" class="wzc-icon-button" ?disabled=${this._pending} aria-label=${this.localize("camera_groups.remove_member", { name: this._cameraName(id) })} title=${this.localize("camera_groups.remove_member", { name: this._cameraName(id) })} @click=${() => this._removeMember(id)}>${renderIcon("remove")}</button>
          </${tileTag}>`,
          )}
        </${listTag}>`}
              ${!draft.entityIds.length ? html`<p class="empty">${this.localize("camera_groups.no_members")}</p>` : nothing}
              <div class="member-picker">
                <label class="field"
                  ><span>${this.localize("camera_groups.pending_member")}</span
                  ><select
                    data-member-picker
                    ?disabled=${this._pending || available.length === 0}
                    @change=${(event: Event) => {
                      const value = (event.currentTarget as HTMLSelectElement)
                        .value;
                      this._pendingMember = available.includes(value)
                        ? value
                        : "";
                    }}
                  >
                    <option value="" ?selected=${!this._pendingMember}>
                      ${this.localize("camera_groups.pending_member")}
                    </option>
                    ${available.map((id) => html`<option value=${id} ?selected=${this._pendingMember === id}>${this._cameraName(id)}</option>`)}
                  </select></label
                ><button
                  type="button"
                  class="wzc-button"
                  ?disabled=${this._pending || !available.includes(this._pendingMember)}
                  @click=${this._addMember}
                >
                  ${this.localize("camera_groups.add_member")}
                </button>
              </div>

              ${
                this._draftStale
                  ? html`<p class="hint" role="status">
                        ${this.localize("camera_groups.draft_stale")}
                      </p>
                      <button
                        type="button"
                        class="wzc-button"
                        ?disabled=${this._pending}
                        @click=${() => this._reopenDraft()}
                      >
                        ${this.localize(draft.id ? "camera_groups.reopen" : "camera_groups.continue_new")}
                      </button>`
                  : nothing
              }
              ${group?.unmapped_count ? html`<p class="hint">${this.localize("camera_groups.unmapped_preserved")}</p>` : nothing}
              <div class="actions">
                <button
                  type="button"
                  class="wzc-button primary"
                  ?disabled=${!this._canSave}
                  @click=${() => void this._save()}
                >
                  ${draft.scopeId ? this.localize("camera_groups.save_source", { source: scope?.name ?? group?.scope_name ?? "" }) : this.localize("camera_groups.save_custom")}</button
                ><button
                  type="button"
                  class="wzc-button"
                  ?disabled=${this._pending}
                  @click=${() => {
                    this._draft = undefined;
                    this._pendingMember = "";
                  }}
                >
                  ${this.localize("common.cancel")}
                </button>
              </div>
            </form>`
          : nothing
      }`;
  }
  private _cameraName(id: string): string {
    const friendly = this.hass?.states[id]?.attributes.friendly_name;
    return typeof friendly === "string" ? friendly : id;
  }
  private _groupLabel(group: CameraGroup): string {
    return cameraGroupLabel(
      group,
      this._result?.groups ?? [],
      this.localize("camera_groups.custom_source", { app: APP_NAME }),
      this.localize("camera_groups.provider_source"),
    );
  }
  private _sourceName(group: CameraGroup): string {
    return group.source === "custom"
      ? this.localize("camera_groups.custom_source", { app: APP_NAME })
      : (group.scope_name ?? this.localize("camera_groups.provider_source"));
  }
  private readonly _add = (): void => {
    if (!this._result?.can_manage || this._pending || !this.active) return;
    this._pendingMember = "";
    this._draft = {
      baseRevision: this._result.revision,
      scopeId: "",
      name: "",
      entityIds: [],
    };
  };
  private _edit(group: CameraGroup): void {
    if (
      !this._result?.can_manage ||
      !group.can_edit ||
      this._pending ||
      !this.active
    )
      return;
    this._pendingMember = "";
    this._draft = {
      baseRevision: this._result.revision,
      id: group.id,
      scopeId: group.scope_id ?? "",
      name: group.name,
      entityIds: [...group.entity_ids],
    };
  }
  private _reopenDraft(): void {
    if (!this._draft || !this._result || this._pending) return;
    if (this._draft.id) {
      const latest = this._result.groups.find(
        (group) => group.id === this._draft?.id,
      );
      if (latest) this._edit(latest);
      else this._draft = undefined;
    } else
      this._draft = { ...this._draft, baseRevision: this._result.revision };
  }
  private readonly _addMember = (): void => {
    if (
      !this._draft ||
      this._pending ||
      !this._result?.can_manage ||
      !this.active ||
      !this._eligibleMembers.includes(this._pendingMember) ||
      this._draft.entityIds.includes(this._pendingMember)
    )
      return;
    this._draft = {
      ...this._draft,
      entityIds: [...this._draft.entityIds, this._pendingMember],
    };
    this._pendingMember = "";
  };
  private _removeMember(id: string): void {
    if (
      !this._draft ||
      this._pending ||
      !this._result?.can_manage ||
      !this.active
    )
      return;
    this._draft = {
      ...this._draft,
      entityIds: this._draft.entityIds.filter((member) => member !== id),
    };
  }
  private readonly _reorderMembers = (
    event: CustomEvent<SortableReorderDetail>,
  ): void => {
    event.stopPropagation();
    const draft = this._draft;
    if (!draft || this._pending || !this._result?.can_manage || !this.active)
      return;
    const { fromIndex, toIndex, itemKey } = event.detail;
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      toIndex >= draft.entityIds.length ||
      draft.entityIds[fromIndex] !== itemKey
    )
      return;
    const next = [...draft.entityIds];
    const [id] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, id);
    this._draft = { ...draft, entityIds: next };
  };
  private async _load(): Promise<boolean> {
    const api = this.api;
    const generation = ++this._loadGeneration;
    const ownerGeneration = this._generation;
    if (!api || !this.isConnected || !this.active) return false;
    this._loading = true;
    try {
      const result = await listCameraGroups(api, this.entityIds, true);
      if (
        generation !== this._loadGeneration ||
        ownerGeneration !== this._generation ||
        !this.isConnected ||
        !this.active
      )
        return false;
      this._result = result;
      return true;
    } catch {
      if (
        generation === this._loadGeneration &&
        ownerGeneration === this._generation &&
        this.isConnected &&
        this.active
      )
        this._toasts.error(this.localize("camera_groups.load_failed"));
      return false;
    } finally {
      if (generation === this._loadGeneration) this._loading = false;
    }
  }
  private async _mutate(
    action: (
      api: HomeAssistantApi,
      revision: number,
    ) => Promise<CameraGroupMutationResult>,
  ): Promise<void> {
    if (
      !this.api ||
      !this._result ||
      !this.active ||
      this._pending ||
      !this._result.can_manage
    )
      return;
    const generation = this._generation;
    const mutationGeneration = ++this._mutationGeneration;
    this._busy = true;
    try {
      await action(this.api, this._result.revision);
      if (generation !== this._generation || !this.isConnected) return;
      this._draft = undefined;
      this._pendingMember = "";
      const refreshed = await this._load();
      if (refreshed) this._toasts.success(this.localize("camera_groups.saved"));
    } catch {
      if (generation === this._generation && this.isConnected)
        this._toasts.error(this.localize("camera_groups.save_failed"));
    } finally {
      if (mutationGeneration === this._mutationGeneration) this._busy = false;
    }
  }
  private async _save(): Promise<void> {
    const draft = this._draft;
    if (!draft || !this._canSave) return;
    await this._mutate((api) =>
      saveCameraGroup(api, {
        revision: draft.baseRevision,
        ...(draft.id ? { id: draft.id } : {}),
        ...(draft.scopeId ? { scope_id: draft.scopeId } : {}),
        name: draft.name.trim(),
        entity_ids: draft.entityIds,
      }),
    );
  }
  private _requestRemoval(id: string, button: HTMLButtonElement): void {
    const dialog = this.renderRoot.querySelector("dialog");
    if (!dialog || dialog.open || this._deleteId) return;
    this._deleteId = id;
    dialog.returnValue = "";
    button.focus();
    dialog.showModal();
  }
  private readonly _dismissRemoval = (): void => {
    this._deleteId = undefined;
    const dialog = this.renderRoot.querySelector("dialog");
    if (dialog?.open) dialog.close();
  };
  private readonly _onRemovalClosed = (event: Event): void => {
    const dialog = event.currentTarget as HTMLDialogElement;
    if (dialog.open) return;
    const id = this._deleteId;
    this._deleteId = undefined;
    if (
      dialog.returnValue === "remove" &&
      id &&
      this._result?.groups.find((group) => group.id === id)?.can_edit
    )
      void this._mutate((api, revision) =>
        deleteCameraGroup(api, revision, id),
      );
  };
  static styles = cameraGroupsPanelStyles;
}
if (!customElements.get(CAMERA_GROUPS_PANEL_TAG))
  customElements.define(CAMERA_GROUPS_PANEL_TAG, CameraGroupsPanel);
