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
} from "../../core/constants";
import type {
  HomeAssistant,
  HomeAssistantApi,
} from "../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import {
  listCameraGroups,
  saveCameraGroup,
  deleteCameraGroup,
  reorderCameraGroups,
  type CameraGroup,
  type CameraGroupListResult,
  type CameraGroupMutationResult,
} from "../../api/camera-groups";
import type { SortableReorderDetail } from "../../ui/sortable-list";
import { renderIcon } from "../../ui/icons";
import { ToastManager } from "../../ui/toast/manager";
import { cameraGroupsPanelStyles } from "./panel.styles";

const listTag = unsafeStatic(SORTABLE_LIST_TAG);
const tileTag = unsafeStatic(SORTABLE_TILE_TAG);
const toastTag = unsafeStatic(TOAST_REGION_TAG);
const reorderEvent = unsafeStatic(SORTABLE_REORDER_EVENT);
interface GroupDraft {
  baseRevision: number;
  id?: string;
  scopeId: string;
  name: string;
  entityIds: string[];
}

/** Shared persisted groups are independent from the enclosing card draft. */
export class CameraGroupsPanel extends LitElement {
  static properties = {
    active: { attribute: false },
    api: { attribute: false },
    hass: { attribute: false },
    entityIds: { attribute: false },
    localize: { attribute: false },
    _result: { state: true },
    _order: { state: true },
    _draft: { state: true },
    _busy: { state: true },
    _loading: { state: true },
    _deleteId: { state: true },
  };
  public active = true;
  public api?: HomeAssistantApi;
  public hass?: HomeAssistant;
  public entityIds: readonly string[] = [];
  public localize: LocalizeFunction = englishLocalize;
  private _result?: CameraGroupListResult;
  private _order: string[] = [];
  private _orderBaseRevision?: number;
  private _draft?: GroupDraft;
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
      this._order = [];
      this._orderBaseRevision = undefined;
      this._draft = undefined;
      this._deleteId = undefined;
    }
    if (changed.has("active") && !this.active) {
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
  private get _groups(): CameraGroup[] {
    const byId = new Map(
      this._result?.groups.map((group) => [group.id, group]),
    );
    return this._order.flatMap((id) => {
      const group = byId.get(id);
      return group ? [group] : [];
    });
  }
  private get _orderChanged(): boolean {
    return (
      JSON.stringify(this._order) !==
      JSON.stringify(this._result?.groups.map((group) => group.id) ?? [])
    );
  }
  private get _orderStale(): boolean {
    return (
      this._orderChanged && this._orderBaseRevision !== this._result?.revision
    );
  }
  private get _draftStale(): boolean {
    return !!this._draft && this._draft.baseRevision !== this._result?.revision;
  }
  private get _canSave(): boolean {
    const draft = this._draft;
    if (
      !draft ||
      !this._result?.can_manage ||
      this._draftStale ||
      this._busy ||
      this._loading ||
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
      JSON.stringify([...original.entity_ids].sort()) !==
        JSON.stringify([...draft.entityIds].sort())
    );
  }
  protected render() {
    const result = this._result;
    const draft = this._draft;
    const scope = result?.scopes.find((item) => item.id === draft?.scopeId);
    const group = result?.groups.find((item) => item.id === draft?.id);
    const eligible = draft?.scopeId
      ? (scope?.entity_ids ?? [])
      : Object.keys(this.hass?.states ?? {}).filter((id) =>
          id.startsWith("camera."),
        );
    return staticHtml`<${toastTag} mode="inline" .notices=${this._toasts.notices}></${toastTag}>
      <p class="guidance">${this.localize("camera_groups.shared_guidance", { app: APP_NAME })}</p>
      ${this._loading ? html`<p role="status">${this.localize("camera_groups.loading")}</p>` : nothing}
      ${!this._loading && !result ? html`<ha-button @click=${() => void this._load()}>${this.localize("camera_groups.retry")}</ha-button>` : nothing}
      ${
        result
          ? staticHtml`
        ${!result.can_manage ? html`<p class="hint">${this.localize("camera_groups.read_only")}</p>` : nothing}
        <${listTag} aria-label=${this.localize("camera_groups.title")} @${reorderEvent}=${this._reorder}>
          ${repeat(
            this._groups,
            (group) => group.id,
            (
              group,
            ) => staticHtml`<${tileTag} item-key=${group.id} .localize=${this.localize} .disabled=${this._pending || !result.can_manage}>
            <div class="copy"><strong>${group.name}</strong><small class="source">${this._sourceName(group)} · ${this.localize("camera_groups.camera_count", { count: group.entity_ids.length })}${group.unmapped_count ? ` · ${this.localize("camera_groups.unmapped_count", { count: group.unmapped_count })}` : ""}</small>${group.source === "provider" && result.scopes.find((scope) => scope.id === group.scope_id)?.available === false ? html`<small class="hint">${this.localize("camera_groups.source_unavailable")}</small>` : nothing}</div>
            <button slot="actions" class="wzc-icon-button" type="button" ?disabled=${this._pending || !result.can_manage || !group.can_edit} title=${this.localize("camera_groups.edit", { name: group.name })} aria-label=${this.localize("camera_groups.edit", { name: group.name })} @click=${() => this._edit(group)}>${renderIcon("edit")}</button>
            <button slot="actions" class="wzc-icon-button" type="button" ?disabled=${this._pending || !result.can_manage || !group.can_edit} title=${this.localize("camera_groups.remove", { name: group.name })} aria-label=${this.localize("camera_groups.remove", { name: group.name })} @click=${() => {
              this._deleteId = group.id;
            }}>${renderIcon("remove")}</button>
          </${tileTag}>`,
          )}
        </${listTag}>
        ${!result.groups.length ? html`<p class="empty">${this.localize("camera_groups.empty")}</p>` : nothing}
        <div class="actions"><ha-button ?disabled=${this._pending || !result.can_manage || !!draft} @click=${this._add}>${this.localize("camera_groups.add")}</ha-button><ha-button ?disabled=${this._pending || !result.can_manage || !this._orderChanged || this._orderStale} @click=${() => void this._saveOrder()}>${this.localize("camera_groups.save_order")}</ha-button><ha-button ?disabled=${this._pending || !this._orderChanged} @click=${() => {
          this._order = result.groups.map((group) => group.id);
          this._orderBaseRevision = result.revision;
        }}>${this.localize("camera_groups.reset_order")}</ha-button></div>
        <p class="hint">${this.localize("camera_groups.order_guidance", { app: APP_NAME })}</p>
        ${this._orderStale ? html`<p class="hint" role="status">${this.localize("camera_groups.order_stale")}</p>` : nothing}
        <ha-button ?disabled=${this._busy || this._loading} @click=${() => void this._load()}>${this.localize("camera_groups.reload")}</ha-button>
      `
          : nothing
      }
      ${
        this._deleteId
          ? html`<div class="confirm">
              <span
                >${this.localize("camera_groups.remove_confirm", { name: result?.groups.find((group) => group.id === this._deleteId)?.name ?? "" })}</span
              ><ha-button
                ?disabled=${this._pending}
                @click=${() => void this._remove()}
                >${this.localize("camera_groups.confirm_remove")}</ha-button
              ><ha-button
                ?disabled=${this._pending}
                @click=${() => {
                  this._deleteId = undefined;
                }}
                >${this.localize("common.cancel")}</ha-button
              >
            </div>`
          : nothing
      }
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
              <ha-selector
                .hass=${this.hass}
                .label=${this.localize("camera_groups.source")}
                .value=${draft.scopeId}
                .disabled=${this._pending || !!draft.id}
                .selector=${{ select: { options: [{ value: "", label: this.localize("camera_groups.custom_source", { app: APP_NAME }) }, ...result!.scopes.filter((scope) => scope.can_manage).map((scope) => ({ value: scope.id, label: scope.name }))], mode: "dropdown" } }}
                @value-changed=${(event: CustomEvent<{ value: string }>) => {
                  this._draft = {
                    ...draft,
                    scopeId: event.detail.value,
                    entityIds: [],
                  };
                }}
              ></ha-selector>
              <ha-input
                .label=${this.localize("camera_groups.name")}
                .value=${draft.name}
                .disabled=${this._pending}
                .maxlength=${80}
                @input=${(event: Event) => {
                  this._draft = {
                    ...draft,
                    name: (
                      event.currentTarget as HTMLElement & { value: string }
                    ).value,
                  };
                }}
              ></ha-input>
              <ha-selector
                .hass=${this.hass}
                .label=${this.localize("camera_groups.members")}
                .value=${draft.entityIds}
                .disabled=${this._pending}
                .selector=${{ entity: { filter: { domain: "camera" }, multiple: true, include_entities: [...new Set([...eligible, ...draft.entityIds])] } }}
                @value-changed=${(event: CustomEvent<{ value: unknown }>) => {
                  if (Array.isArray(event.detail.value))
                    this._draft = {
                      ...draft,
                      entityIds: [
                        ...new Set(
                          event.detail.value.filter(
                            (id): id is string =>
                              typeof id === "string" && eligible.includes(id),
                          ),
                        ),
                      ],
                    };
                }}
              ></ha-selector>
              ${
                this._draftStale
                  ? html`<p class="hint" role="status">
                        ${this.localize("camera_groups.draft_stale")}
                      </p>
                      <ha-button
                        .disabled=${this._pending}
                        @click=${() => this._reopenDraft()}
                        >${this.localize(draft.id ? "camera_groups.reopen" : "camera_groups.continue_new")}</ha-button
                      >`
                  : nothing
              }
              ${group?.unmapped_count ? html`<p class="hint">${this.localize("camera_groups.unmapped_preserved")}</p>` : nothing}
              <div class="actions">
                <ha-button
                  .disabled=${!this._canSave}
                  @click=${() => void this._save()}
                  >${draft.scopeId ? this.localize("camera_groups.save_source", { source: scope?.name ?? group?.scope_name ?? "" }) : this.localize("camera_groups.save_custom")}</ha-button
                ><ha-button
                  .disabled=${this._pending}
                  @click=${() => {
                    this._draft = undefined;
                  }}
                  >${this.localize("common.cancel")}</ha-button
                >
              </div>
            </form>`
          : nothing
      }`;
  }
  private _sourceName(group: CameraGroup): string {
    return group.source === "custom"
      ? this.localize("camera_groups.custom_source", { app: APP_NAME })
      : (group.scope_name ?? this.localize("camera_groups.provider_source"));
  }
  private readonly _add = (): void => {
    if (!this._result?.can_manage || this._busy) return;
    this._deleteId = undefined;
    this._draft = {
      baseRevision: this._result.revision,
      scopeId: "",
      name: "",
      entityIds: [],
    };
  };
  private _edit(group: CameraGroup): void {
    if (!this._result?.can_manage || !group.can_edit || this._pending) return;
    this._deleteId = undefined;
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
  private readonly _reorder = (
    event: CustomEvent<SortableReorderDetail>,
  ): void => {
    event.stopPropagation();
    if (this._pending || !this._result?.can_manage) return;
    const { fromIndex, toIndex, itemKey } = event.detail;
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      toIndex >= this._order.length ||
      this._order[fromIndex] !== itemKey
    )
      return;
    if (!this._orderChanged) this._orderBaseRevision = this._result.revision;
    const next = [...this._order];
    const [id] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, id);
    this._order = next;
  };
  private async _load(): Promise<boolean> {
    const api = this.api;
    const generation = ++this._loadGeneration;
    const ownerGeneration = this._generation;
    if (!api || !this.isConnected || !this.active) return false;
    const pendingOrder = this._orderChanged ? [...this._order] : undefined;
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
      if (!pendingOrder) this._orderBaseRevision = result.revision;
      const nextIds = result.groups.map((group) => group.id);
      this._order = pendingOrder
        ? [
            ...pendingOrder.filter((id) => nextIds.includes(id)),
            ...nextIds.filter((id) => !pendingOrder.includes(id)),
          ]
        : nextIds;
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
    const sentRevision = this._result.revision;
    const editedGroupId = this._draft?.id;
    this._busy = true;
    try {
      const result = await action(this.api, sentRevision);
      if (generation !== this._generation || !this.isConnected) return;
      if (this._orderBaseRevision === sentRevision)
        this._orderBaseRevision = result.revision;
      const savedId = result.id;
      if (editedGroupId && savedId && savedId !== editedGroupId)
        this._order = this._order.map((id) =>
          id === editedGroupId ? savedId : id,
        );
      this._draft = undefined;
      this._deleteId = undefined;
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
  private async _saveOrder(): Promise<void> {
    if (!this._orderChanged || this._orderStale) return;
    await this._mutate((api, revision) =>
      reorderCameraGroups(api, revision, this._order),
    );
  }
  private async _remove(): Promise<void> {
    const id = this._deleteId;
    if (!id || !this._result?.groups.find((group) => group.id === id)?.can_edit)
      return;
    await this._mutate((api, revision) => deleteCameraGroup(api, revision, id));
  }
  static styles = cameraGroupsPanelStyles;
}
if (!customElements.get(CAMERA_GROUPS_PANEL_TAG))
  customElements.define(CAMERA_GROUPS_PANEL_TAG, CameraGroupsPanel);
