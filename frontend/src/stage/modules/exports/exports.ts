import { html, LitElement, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";

import {
  createCase,
  deleteCase,
  updateCase,
  type ExportCase,
} from "../../../api/cases";
import {
  assignExportToCase,
  deleteExport,
  renameExport,
  type ExportItem,
} from "../../../api/exports";
import { EXPORTS_TAG } from "../../../core/constants";
import { CLIENT_PROFILE } from "../../../core/client-profile";
import {
  MAX_CASE_DESCRIPTION_LENGTH,
  MAX_CASE_NAME_LENGTH,
  normalizeCaseDescription,
  normalizeCaseName,
} from "../../../features/cases";
import {
  formatHomeAssistantEventDate,
  formatHomeAssistantTime,
} from "../../../core/date-time";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  isExportJob,
  isExportStalled,
  MAX_EXPORT_TITLE_LENGTH,
  normalizeExportTitle,
  type ExportJob,
  type ExportLibraryItem,
} from "../../../features/exports";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { openRecordedMedia } from "../../../core/recorded-media";
import { buttonBaseStyles } from "../../../ui/controls/button.styles";
import { renderIcon } from "../../../ui/icons";
import {
  BottomSheetController,
  bottomSheetStyles,
  renderBottomSheetHandle,
} from "../../../ui/bottom-sheet";
import { ScrollTopVisibilityController } from "../../../ui/scroll-top";
import { PagedCarouselController } from "../../../ui/paged-carousel.controller";
import { pagedCarouselStyles } from "../../../ui/paged-carousel.styles";
import { ToastManager } from "../../../ui/toast/manager";
import { ThumbnailPreviewPressController } from "../../../ui/activity-list/thumbnail-preview-press.controller";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type { ExportFilterContext } from "../../export-filter-context";
import { ExportsController } from "./exports.controller";
import { exportsStyles } from "./exports.styles";
import { tabStyles } from "../../../ui/tab.styles";

/** Mixed-camera persistent export library. */
export class ExportsModule extends LitElement {
  public static properties = {
    api: { attribute: false },
    cameraSelection: { attribute: false },
    exportFilter: { attribute: false },
    hoverPreviewEnabled: { attribute: false, type: Boolean },
    roundedCorners: { attribute: false, type: Boolean },
    shadows: { attribute: false, type: Boolean },
    localize: { attribute: false },
    placeableId: { attribute: false },
    presentation: { attribute: false },
    targetModuleId: { attribute: false },
    _deleting: { state: true },
    _draftTitle: { state: true },
    _editing: { state: true },
    _activePage: { state: true },
    _assigning: { state: true },
    _assignmentCaseId: { state: true },
    _assignmentMode: { state: true },
    _caseDescription: { state: true },
    _caseEntityId: { state: true },
    _caseName: { state: true },
    _creatingCase: { state: true },
    _editingCase: { state: true },
    _deletingCase: { state: true },
    _failedThumbnailKeys: { state: true },
    _failedThumbnailVideoKeys: { state: true },
    _layout: { state: true },
    _mutating: { state: true },
    _selectedCase: { state: true },
    _thumbnailVideoUrls: { state: true },
  };

  public api?: HomeAssistantApi;
  public cameraSelection?: CameraSelectionContext;
  public exportFilter?: ExportFilterContext;
  public hoverPreviewEnabled = true;
  public roundedCorners = true;
  public shadows = true;
  public localize: LocalizeFunction = englishLocalize;
  public placeableId = "";
  public presentation: "standard" | "thumbnail" = "standard";
  public targetModuleId = "";

  private _deleting?: ExportItem;
  private _activePage: "cases" | "exports" = "exports";
  private _assigning?: ExportItem;
  private _assignmentCaseId = "";
  private _assignmentMode: "existing" | "new" = "existing";
  private _caseDescription = "";
  private _caseEntityId = "";
  private _caseName = "";
  private _creatingCase = false;
  private _editingCase?: ExportCase;
  private _deletingCase?: ExportCase;
  private _failedThumbnailKeys = new Set<string>();
  private _failedThumbnailVideoKeys = new Set<string>();
  private _draftTitle = "";
  private _editing?: ExportItem;
  private _hoverPreviewGeneration = 0;
  private _hoveredPreviewId?: string;
  private _hoveredPreviewUrl?: string;
  private _lastMousePreviewPoint?: { readonly x: number; readonly y: number };
  private _layout: "grid" | "list" = "list";
  private _mutating = false;
  private _selectedCase?: ExportCase;
  private readonly _thumbnailVideoPendingKeys = new Set<string>();
  private _thumbnailVideoUrls = new Map<string, string>();
  private readonly _bottomSheet = new BottomSheetController(
    () => CLIENT_PROFILE.isPhone,
    () => this.renderRoot.querySelector("dialog"),
    () => this._finishDialogClose(),
  );
  private readonly _scrollTopVisibility = new ScrollTopVisibilityController(
    this,
    () =>
      this.presentation === "thumbnail"
        ? null
        : this.renderRoot.querySelector<HTMLElement>(".scroller"),
  );
  private readonly _touchPreview = new ThumbnailPreviewPressController<string>(
    this,
    {
      activate: (itemId) => {
        const item = this._exports.items.find(
          (candidate): candidate is ExportItem =>
            !isExportJob(candidate) && candidate.id === itemId,
        );
        if (item) void this._showHoverPreview(item);
      },
      deactivate: (itemId) => this._clearHoverPreview(itemId),
    },
  );
  private readonly _toasts = new ToastManager(this);
  private readonly _exports = new ExportsController(
    this,
    () => ({
      api: this.api,
      cameraSelection: this.cameraSelection,
      exportFilter: this.exportFilter,
      placeableId: this.placeableId,
      targetModuleId: this.targetModuleId,
    }),
    () =>
      this._toasts.error(this.localize("exports.load_failed"), {
        key: "exports-load-failed",
      }),
  );

  public constructor() {
    super();
    new PagedCarouselController(this, {
      viewport: () => this.renderRoot.querySelector<HTMLElement>(".scroller"),
      itemSelector: ".tile, .case-tile",
      enabled: () => this.presentation === "thumbnail",
      onManipulation: () => {
        this._touchPreview.cancel();
        this._clearHoverPreview();
      },
    });
  }

  protected updated(): void {
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog");
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    this._bottomSheet.open();
  }

  public disconnectedCallback(): void {
    this._bottomSheet.disconnect();
    super.disconnectedCallback();
  }

  protected render() {
    const items = this._exports
      .filteredItems()
      .filter((item) => isExportJob(item) || item.case_id == null);
    const casesSupported = this._exports.caseScopes.length > 0;
    const hasCases = this._exports.cases.length > 0;
    const activePage = hasCases ? this._activePage : "exports";
    const selectedCase = activePage === "cases" ? this._activeCase : undefined;
    const visibleRows =
      this._exports.loading && this._exports.items.length === 0
        ? 5
        : Math.max(
            3,
            Math.min(
              5,
              activePage === "cases"
                ? this._exports.cases.length
                : items.length,
            ),
          );
    return html`<div
        class=${`viewport${this.presentation === "thumbnail" ? " thumbnail-presentation" : ""}${this.presentation === "thumbnail" && selectedCase ? " case-open" : ""}`}
        style=${styleMap({
          "--wzc-export-list-visible-rows": String(visibleRows),
          "--wzc-export-tile-radius": this.roundedCorners ? undefined : "0px",
          "--wzc-export-tile-shadow": this.shadows ? undefined : "none",
        })}
      >
        ${this._renderCaseNavigation(
          casesSupported,
          hasCases,
          activePage === "exports" || this._selectedCase !== undefined,
        )}
        ${this.presentation === "thumbnail" && selectedCase ? this._renderCaseSummary(selectedCase) : nothing}
        <div class="scroller" @scroll=${this._handleScroll}>
          ${
            activePage === "cases"
              ? this._renderCases()
              : this._exports.loading && this._exports.items.length === 0
                ? html`<div class="empty" aria-busy="true">
                    ${this.localize("exports.loading")}
                  </div>`
                : items.length === 0
                  ? html`<div class="empty">
                      ${this.localize("exports.empty")}
                    </div>`
                  : html`<div
                      id="exports-collection"
                      class=${`collection ${this._layout}`}
                      aria-label=${this.localize("exports.list")}
                    >
                      ${repeat(
                        items,
                        (item) =>
                          isExportJob(item)
                            ? item.requestId
                            : `${item.entity_id}:${item.id}`,
                        (item) => this._renderItem(item),
                      )}
                    </div>`
          }
        </div>
        <wzc-scroll-top
          .label=${this.localize("common.top")}
          ?hidden=${this.presentation === "thumbnail" || !this._scrollTopVisibility.visible}
          @click=${this._scrollToTop}
        ></wzc-scroll-top>
      </div>
      <wzc-toast-region .notices=${this._toasts.notices}></wzc-toast-region>
      ${this._renderDialog()}`;
  }

  private _renderCaseNavigation(
    casesSupported: boolean,
    hasCases: boolean,
    showLayout: boolean,
  ) {
    return html`<div class="case-navigation">
      ${
        casesSupported && hasCases
          ? html`<div
              class="case-tabs"
              role="tablist"
              aria-label=${this.localize("cases.navigation")}
            >
              <button
                class="tab"
                type="button"
                role="tab"
                aria-selected=${this._activePage === "exports"}
                @click=${this._showExports}
              >
                <span aria-hidden="true">${renderIcon("export")}</span>
                <span>${this.localize("navigation.exports")}</span>
              </button>
              <button
                class="tab"
                type="button"
                role="tab"
                aria-selected=${this._activePage === "cases"}
                @click=${this._showCases}
              >
                <ha-icon
                  icon="mdi:briefcase-outline"
                  aria-hidden="true"
                ></ha-icon>
                <span>${this.localize("cases.header")}</span>
              </button>
            </div>`
          : html`<span></span>`
      }
      <div class="case-actions">
        ${
          casesSupported
            ? html`<button
                class="case-control case-add wzc-icon-button"
                type="button"
                title=${this.localize("cases.add")}
                aria-label=${this.localize("cases.add")}
                @click=${this._beginCreateCase}
              >
                <ha-icon
                  icon="mdi:briefcase-plus-outline"
                  aria-hidden="true"
                ></ha-icon>
              </button>`
            : nothing
        }
        ${showLayout && this.presentation !== "thumbnail" ? this._renderLayoutToggle() : nothing}
      </div>
    </div>`;
  }

  private _renderLayoutToggle() {
    const label = this.localize(
      this._layout === "list" ? "exports.show_grid" : "exports.show_list",
    );
    return html`<button
      class="case-control layout-toggle wzc-icon-button"
      type="button"
      title=${label}
      aria-label=${label}
      aria-controls="exports-collection"
      aria-pressed=${this._layout === "grid"}
      @click=${this._toggleLayout}
    >
      ${renderIcon(this._layout === "list" ? "viewGrid" : "viewList")}
    </button>`;
  }

  private get _activeCase(): ExportCase | undefined {
    return this._selectedCase
      ? this._exports.cases.find(
          (item) =>
            item.id === this._selectedCase?.id &&
            item.scope_id === this._selectedCase.scope_id,
        )
      : undefined;
  }

  private _renderCases() {
    const selected = this._activeCase;
    if (selected) return this._renderCaseContents(selected);
    if (this._exports.cases.length === 0) {
      return html`<div class="empty">${this.localize("cases.empty")}</div>`;
    }
    return html`<div
      class="case-collection"
      aria-label=${this.localize("cases.list")}
    >
      ${repeat(
        this._exports.cases,
        (item) => `${item.scope_id}:${item.id}`,
        (item) => this._renderCase(item),
      )}
    </div>`;
  }

  private _renderCase(item: ExportCase) {
    const items = this._caseItems(item);
    const firstExport = items.find((value) => value.thumbnail_path !== null);
    const metadata = this._caseMetadata(item, items);
    return html`<article
      class="case-tile"
      @click=${(event: MouseEvent) => this._activateCase(event, item)}
    >
      <button
        class="case-tile-open"
        type="button"
        title=${this.localize("cases.open", { name: item.name })}
        aria-label=${this.localize("cases.open", { name: item.name })}
      ></button>
      <span class="case-thumbnail" aria-hidden="true">
        ${firstExport ? this._renderThumbnail(firstExport) : renderIcon("export")}
      </span>
      <span class="case-details">
        <span class="title" title=${item.name}>${item.name}</span>
        ${
          this.presentation === "thumbnail"
            ? html`<time class="metadata"
                >${formatHomeAssistantTime(new Date(item.created_time * 1000), this.api?.locale)}</time
              >`
            : html`${item.description ? html`<span class="metadata case-description-preview">${item.description}</span>` : nothing}
                <span class="metadata">${metadata} · ${item.scope_name}</span>`
        }
      </span>
      ${this._renderCaseActions(item)}
      <ha-icon
        class="case-chevron"
        icon="mdi:chevron-right"
        aria-hidden="true"
      ></ha-icon>
    </article>`;
  }

  private _renderCaseActions(item: ExportCase) {
    return this._renderActionDisclosure(
      html`<div
        class="actions case-item-actions"
        role="group"
        aria-label=${this.localize("cases.actions")}
      >
        ${this._action("mdi:pencil", this.localize("cases.edit"), () => this._beginEditCase(item), this._mutating, "case-edit")}
        ${this._action("mdi:delete", this.localize("cases.remove"), () => this._beginDeleteCase(item), this._mutating, "case-remove delete")}
        ${this._action("mdi:download", this.localize("cases.download"), () => void this._downloadCase(item), this._mutating, "case-download")}
      </div>`,
      this.localize("cases.actions"),
    );
  }

  private _renderCaseContents(item: ExportCase) {
    const items = this._caseItems(item);
    return html`<div class="case-detail">
      ${this.presentation === "thumbnail" ? nothing : this._renderCaseSummary(item)}
      ${
        items.length === 0
          ? html`<div class="empty">${this.localize("cases.no_exports")}</div>`
          : html`<div class=${`collection ${this._layout}`}>
              ${repeat(
                items,
                (exportItem) => `${exportItem.entity_id}:${exportItem.id}`,
                (exportItem) => this._renderItem(exportItem),
              )}
            </div>`
      }
    </div>`;
  }

  private _renderCaseSummary(item: ExportCase) {
    return html` <section class="case-summary">
      <div class="case-summary-heading">
        <button
          class="case-back wzc-icon-button"
          type="button"
          title=${this.localize("cases.back")}
          aria-label=${this.localize("cases.back")}
          @click=${this._showCases}
        >
          <ha-icon icon="mdi:arrow-left" aria-hidden="true"></ha-icon>
        </button>
        <div class="case-summary-copy">
          <h3 class="case-title" title=${item.name}>${item.name}</h3>
          ${this.presentation === "thumbnail" ? nothing : html`<span class="metadata">${this._caseMetadata(item, this._caseItems(item))} · ${item.scope_name}</span>`}
        </div>
        ${this.presentation === "thumbnail" ? nothing : this._renderCaseActions(item)}
      </div>
      ${this.presentation !== "thumbnail" && item.description ? html`<p class="case-description">${item.description}</p>` : nothing}
    </section>`;
  }

  private _activateCase(event: MouseEvent, item: ExportCase): void {
    if (this._isActionEvent(event)) return;
    this._selectedCase = item;
  }

  private _caseItems(item: ExportCase): readonly ExportItem[] {
    return this._exports.items.filter(
      (value) =>
        value.case_id === item.id && value.case_scope_id === item.scope_id,
    );
  }

  private _caseMetadata(
    item: ExportCase,
    exports: readonly ExportItem[],
  ): string {
    const exportCount = exports.length;
    const cameraCount = new Set(exports.map((value) => value.camera)).size;
    const date = formatHomeAssistantEventDate(
      new Date(item.created_time * 1_000),
      this.api?.locale,
    );
    return this.localize("cases.metadata", {
      date,
      exports: this.localize(
        exportCount === 1 ? "cases.export_count_one" : "cases.export_count",
        { count: exportCount },
      ),
      cameras: this.localize(
        cameraCount === 1 ? "cases.camera_count_one" : "cases.camera_count",
        { count: cameraCount },
      ),
    });
  }

  private _renderItem(item: ExportLibraryItem) {
    if (isExportJob(item)) return this._renderDraft(item);
    const stalled = isExportStalled(item);
    const camera = this._exports.cameraLabel(item.entity_id, item.camera);
    const title = this.localize("exports.open", { title: item.name });
    return html`<article
      class="tile"
      @click=${(event: MouseEvent) => this._activateTile(event, item)}
      @pointermove=${(event: PointerEvent) =>
        this._handlePreviewPointerMove(event, item)}
      @pointerdown=${(event: PointerEvent) =>
        this._startTouchPreview(event, item)}
      @pointerup=${(event: PointerEvent) => this._touchPreview.end(event)}
      @pointercancel=${() => this._touchPreview.cancel()}
      @pointerleave=${(event: PointerEvent) =>
        this._handlePreviewPointerLeave(event, item.id)}
      @contextmenu=${(event: Event) =>
        this._touchPreview.preventContextMenu(event)}
    >
      ${
        item.in_progress
          ? nothing
          : html`<button
              class="tile-player"
              data-recorded-media-opener="true"
              type="button"
              title=${title}
              aria-label=${title}
            ></button>`
      }
      <div class="thumbnail">
        ${
          item.in_progress || !item.thumbnail_path
            ? renderIcon("export")
            : this._renderThumbnail(item)
        }
        ${
          !item.in_progress &&
          this.hoverPreviewEnabled &&
          this._hoveredPreviewId === item.id &&
          this._hoveredPreviewUrl
            ? html`<video
                class="hover-preview"
                src=${this._hoveredPreviewUrl}
                autoplay
                loop
                muted
                playsinline
                preload="metadata"
                @loadedmetadata=${this._setPreviewRate}
              ></video>`
            : nothing
        }
        ${
          item.in_progress
            ? html`<span class="processing"
                >${this.localize(
                  stalled ? "exports.stalled" : "exports.processing",
                )}</span
              >`
            : nothing
        }
      </div>
      <div class="details">
        <span class="title" title=${item.name}>${item.name}</span>
        ${
          this.presentation === "thumbnail"
            ? html`<time class="metadata"
                >${formatHomeAssistantTime(new Date(item.created_time * 1000), this.api?.locale)}</time
              >`
            : html`<span class="metadata"
                  ><span class="camera-prefix">${camera} · </span
                  >${formatHomeAssistantEventDate(new Date(item.created_time * 1000), this.api?.locale)}
                  ${formatHomeAssistantTime(new Date(item.created_time * 1000), this.api?.locale)}</span
                >
                <span class="metadata provider-name"
                  >${item.provider_name}</span
                >`
        }
      </div>
      ${this._renderActionDisclosure(
        html` <div class="actions">
          ${this._action(
            "mdi:pencil",
            this.localize("exports.edit_title"),
            () => this._beginEdit(item),
            item.in_progress,
          )}
          ${this._action(
            "mdi:delete",
            this.localize("exports.remove"),
            () => this._beginDelete(item),
            item.in_progress && !stalled,
            "delete",
          )}
          ${this._action(
            "mdi:download",
            this.localize("exports.download"),
            () => void this._download(item),
            item.in_progress,
          )}
          ${
            item.case_id
              ? this._action(
                  "mdi:briefcase-remove-outline",
                  this.localize("cases.remove_export"),
                  () => void this._removeFromCase(item),
                  item.in_progress,
                )
              : this._action(
                  "mdi:briefcase-plus-outline",
                  this.localize("cases.assign_export"),
                  () => this._beginAssignCase(item),
                  item.in_progress ||
                    (this._matchingCases(item).length === 0 &&
                      !this._hasCaseScope(item)),
                )
          }
        </div>`,
        this.localize("exports.actions"),
      )}
    </article>`;
  }

  private _renderDraft(job: ExportJob) {
    const camera = this._exports.cameraLabel(job.entityId, job.camera);
    const failed = job.status === "failed";
    const status = failed
      ? html`<span class="draft-status failed"
          >${this.localize("reviews.export_failed_status")}</span
        >`
      : html`<span class="draft-status progress">
          <ha-spinner size="small"></ha-spinner>
          <span
            >${
              job.progressPercent === undefined
                ? this.localize("exports.processing")
                : this.localize("exports.processing_progress", {
                    progress: Math.round(job.progressPercent),
                  })
            }</span
          >
        </span>`;
    return html`<article class=${`tile draft ${failed ? "failed" : ""}`}>
      <div class="thumbnail">
        ${renderIcon("export")}${this.presentation === "thumbnail" ? status : nothing}
      </div>
      <div class="details">
        <span class="title" title=${job.name}>${job.name}</span>
        ${
          this.presentation === "thumbnail"
            ? html`<time class="metadata"
                >${formatHomeAssistantTime(new Date(job.createdTime * 1000), this.api?.locale)}</time
              >`
            : html`<span class="metadata"
                >${camera} ·
                ${formatHomeAssistantEventDate(
                  new Date(job.createdTime * 1000),
                  this.api?.locale,
                )}
                ${formatHomeAssistantTime(
                  new Date(job.createdTime * 1000),
                  this.api?.locale,
                )}</span
              >`
        }
        ${this.presentation === "thumbnail" ? nothing : status}
      </div>
      <div class="actions" aria-hidden="true"></div>
    </article>`;
  }

  private _renderActionDisclosure(content: TemplateResult, label: string) {
    if (this.presentation !== "thumbnail") return content;
    return html`<details
      class="thumbnail-actions actions"
      @toggle=${() => this.requestUpdate()}
    >
      <summary title=${label} aria-label=${label}>
        ${renderIcon("dotsVertical")}
      </summary>
      ${content}
    </details>`;
  }

  private _action(
    icon: string,
    label: string,
    action: () => void,
    disabled: boolean,
    className = "",
  ) {
    return html`<button
      class=${`action wzc-icon-button ${className}`}
      type="button"
      title=${label}
      aria-label=${label}
      ?disabled=${disabled}
      @click=${action}
    >
      <ha-icon icon=${icon}></ha-icon>
    </button>`;
  }

  private _renderDialog() {
    if (this._assigning) {
      const cases = this._matchingCases(this._assigning);
      return html`<dialog
        class=${CLIENT_PROFILE.isPhone ? "wzc-phone-bottom-sheet" : ""}
        @cancel=${this._cancelDialog}
        @close=${this._finishDialogClose}
      >
        ${
          CLIENT_PROFILE.isPhone
            ? renderBottomSheetHandle(this._bottomSheet)
            : nothing
        }
        <form class="dialog-content" @submit=${this._saveCaseAssignment}>
          <div class="dialog-heading">
            <div>
              <h3>${this.localize("cases.assign_export")}</h3>
              <p>${this.localize("cases.assign_export_description")}</p>
            </div>
            <button
              class="sheet-close wzc-icon-button"
              type="button"
              title=${this.localize("common.close")}
              aria-label=${this.localize("common.close")}
              @click=${this._closeDialog}
            >
              ${renderIcon("close")}
            </button>
          </div>
          <label class="assignment-selector">
            <select
              name="case"
              aria-label=${this.localize("cases.choose_case")}
              .value=${
                this._assignmentMode === "new"
                  ? "__new__"
                  : this._assignmentCaseId
              }
              @change=${this._assignmentSelectionChanged}
            >
              ${cases.map(
                (item) => html`<option value=${item.id}>${item.name}</option>`,
              )}
              <option value="__new__">
                ${this.localize("cases.new_case")}
              </option>
            </select>
          </label>
          ${
            this._assignmentMode === "new"
              ? html`
                  <label>
                    <span>${this.localize("cases.name")}</span>
                    <input
                      name="name"
                      maxlength=${String(MAX_CASE_NAME_LENGTH)}
                      .value=${this._caseName}
                      @input=${this._caseNameChanged}
                    />
                  </label>
                  <label>
                    <span>${this.localize("cases.description")}</span>
                    <textarea
                      name="description"
                      maxlength=${String(MAX_CASE_DESCRIPTION_LENGTH)}
                      .value=${this._caseDescription}
                      @input=${this._caseDescriptionChanged}
                    ></textarea>
                  </label>
                `
              : nothing
          }
          <div class="dialog-actions">
            <button
              class="wzc-button"
              type="button"
              @click=${this._closeDialog}
            >
              ${this.localize("exports.cancel")}
            </button>
            <button
              class="wzc-button primary"
              type="submit"
              ?disabled=${
                this._mutating ||
                (this._assignmentMode === "existing"
                  ? !this._assignmentCaseId
                  : !normalizeCaseName(this._caseName))
              }
            >
              ${this.localize("exports.save")}
            </button>
          </div>
        </form>
      </dialog>`;
    }
    if (this._creatingCase || this._editingCase) {
      return html`<dialog
        aria-label=${this.localize(this._editingCase ? "cases.edit" : "cases.add")}
        class=${CLIENT_PROFILE.isPhone ? "wzc-phone-bottom-sheet" : ""}
        @cancel=${this._cancelDialog}
        @close=${this._finishDialogClose}
      >
        ${
          CLIENT_PROFILE.isPhone
            ? renderBottomSheetHandle(this._bottomSheet)
            : nothing
        }
        <form class="dialog-content" @submit=${this._saveCase}>
          <div class="dialog-heading">
            <div>
              <h3>
                ${this.localize(this._editingCase ? "cases.edit" : "cases.add")}
              </h3>
              <p>
                ${this.localize(this._editingCase ? "cases.edit_description" : "cases.add_description")}
              </p>
            </div>
            ${
              CLIENT_PROFILE.isPhone
                ? html`<button
                    class="sheet-close wzc-icon-button"
                    type="button"
                    title=${this.localize("common.close")}
                    aria-label=${this.localize("common.close")}
                    @click=${this._closeDialog}
                  >
                    ${renderIcon("close")}
                  </button>`
                : nothing
            }
          </div>
          <label>
            <span>${this.localize("cases.name")}</span>
            <input
              name="name"
              maxlength=${String(MAX_CASE_NAME_LENGTH)}
              .value=${this._caseName}
              @input=${this._caseNameChanged}
            />
          </label>
          <label>
            <span>${this.localize("cases.description")}</span>
            <textarea
              name="description"
              maxlength=${String(MAX_CASE_DESCRIPTION_LENGTH)}
              .value=${this._caseDescription}
              @input=${this._caseDescriptionChanged}
            ></textarea>
          </label>
          ${
            !this._editingCase && this._exports.caseScopes.length > 1
              ? html`<label>
                  <span>${this.localize("cases.provider")}</span>
                  <select
                    .value=${this._caseEntityId}
                    @change=${this._caseScopeChanged}
                  >
                    ${this._exports.caseScopes.map(
                      (scope) =>
                        html`<option value=${scope.entity_id}>
                          ${scope.name}
                        </option>`,
                    )}
                  </select>
                </label>`
              : nothing
          }
          <div class="dialog-actions">
            <button
              class="wzc-button"
              type="button"
              @click=${this._closeDialog}
            >
              ${this.localize("exports.cancel")}
            </button>
            <button
              class="wzc-button primary"
              type="submit"
              ?disabled=${this._mutating || !normalizeCaseName(this._caseName)}
            >
              ${this.localize(this._editingCase ? "exports.save" : "cases.create")}
            </button>
          </div>
        </form>
      </dialog>`;
    }
    if (this._deletingCase) {
      return html`<dialog
        aria-label=${this.localize("cases.remove")}
        class=${CLIENT_PROFILE.isPhone ? "wzc-phone-bottom-sheet" : ""}
        @cancel=${this._cancelDialog}
        @close=${this._finishDialogClose}
      >
        ${CLIENT_PROFILE.isPhone ? renderBottomSheetHandle(this._bottomSheet) : nothing}
        <section class="dialog-content">
          <h3>${this.localize("cases.remove")}</h3>
          <p>
            ${this.localize("cases.remove_confirm", { name: this._deletingCase.name })}
          </p>
          <div class="dialog-actions">
            <button
              class="wzc-button"
              type="button"
              @click=${this._closeDialog}
            >
              ${this.localize("exports.cancel")}
            </button>
            <button
              class="wzc-button danger"
              type="button"
              ?disabled=${this._mutating}
              @click=${this._confirmDeleteCase}
            >
              ${this.localize("cases.remove")}
            </button>
          </div>
        </section>
      </dialog>`;
    }
    if (this._editing) {
      return html`<dialog
        aria-label=${this.localize("exports.edit_title")}
        class=${CLIENT_PROFILE.isPhone ? "wzc-phone-bottom-sheet" : ""}
        @cancel=${this._cancelDialog}
        @close=${this._finishDialogClose}
      >
        ${
          CLIENT_PROFILE.isPhone
            ? renderBottomSheetHandle(this._bottomSheet)
            : nothing
        }
        <form class="dialog-content" @submit=${this._saveTitle}>
          <h3>${this.localize("exports.edit_title")}</h3>
          <input
            name="title"
            maxlength=${String(MAX_EXPORT_TITLE_LENGTH)}
            .value=${this._draftTitle}
            aria-label=${this.localize("exports.title")}
            @input=${(event: InputEvent) => {
              const input = event.currentTarget as HTMLInputElement;
              const sanitized = normalizeExportTitle(input.value);
              if (input.value !== sanitized) input.value = sanitized;
              this._draftTitle = sanitized;
            }}
          />
          <div class="dialog-actions">
            <button
              class="wzc-button"
              type="button"
              @click=${this._closeDialog}
            >
              ${this.localize("exports.cancel")}
            </button>
            <button
              class="wzc-button primary"
              type="submit"
              ?disabled=${
                this._mutating || !normalizeExportTitle(this._draftTitle)
              }
            >
              ${this.localize("exports.save")}
            </button>
          </div>
        </form>
      </dialog>`;
    }
    if (this._deleting) {
      return html`<dialog
        class=${CLIENT_PROFILE.isPhone ? "wzc-phone-bottom-sheet" : ""}
        @cancel=${this._cancelDialog}
        @close=${this._finishDialogClose}
      >
        ${
          CLIENT_PROFILE.isPhone
            ? renderBottomSheetHandle(this._bottomSheet)
            : nothing
        }
        <section class="dialog-content">
          <h3>${this.localize("exports.remove_title")}</h3>
          <p>
            ${this.localize("exports.remove_confirm", {
              title: this._deleting.name,
            })}
          </p>
          <div class="dialog-actions">
            <button
              class="wzc-button"
              type="button"
              @click=${this._closeDialog}
            >
              ${this.localize("exports.cancel")}
            </button>
            <button
              class="wzc-button danger"
              type="button"
              ?disabled=${this._mutating}
              @click=${this._confirmDelete}
            >
              ${this.localize("exports.remove")}
            </button>
          </div>
        </section>
      </dialog>`;
    }
    return nothing;
  }

  private _beginEdit(item: ExportItem): void {
    this._editing = item;
    this._draftTitle = item.name;
  }

  private _beginDelete(item: ExportItem): void {
    this._deleting = item;
  }

  private _beginEditCase(item: ExportCase): void {
    this._editingCase = item;
    this._caseEntityId = item.entity_id;
    this._caseName = item.name;
    this._caseDescription = item.description ?? "";
  }

  private _beginDeleteCase(item: ExportCase): void {
    this._deletingCase = item;
  }

  private _beginAssignCase(item: ExportItem): void {
    const cases = this._matchingCases(item);
    if (!this._hasCaseScope(item) && cases.length === 0) return;
    this._assigning = item;
    this._assignmentMode = cases.length > 0 ? "existing" : "new";
    this._assignmentCaseId = cases[0]?.id ?? "";
    this._caseName = "";
    this._caseDescription = "";
  }

  private readonly _beginCreateCase = (): void => {
    const scope = this._exports.caseScopes[0];
    if (!scope) return;
    this._caseEntityId = scope.entity_id;
    this._caseName = "";
    this._caseDescription = "";
    this._creatingCase = true;
  };

  private readonly _showExports = (): void => {
    this._selectedCase = undefined;
    this._activePage = "exports";
  };

  private readonly _showCases = (): void => {
    this._selectedCase = undefined;
    this._activePage = "cases";
  };

  private _thumbnailKey(item: ExportItem): string {
    return `${item.entity_id}:${item.id}:${item.revision}`;
  }

  private _renderThumbnail(item: ExportItem) {
    const key = this._thumbnailKey(item);
    if (!this._failedThumbnailKeys.has(key) && item.thumbnail_path) {
      return html`<img
        src=${this.api?.resolveUrl(item.thumbnail_path) ?? item.thumbnail_path}
        alt=""
        @error=${() => this._markThumbnailFailed(item)}
      />`;
    }
    const videoUrl = this._thumbnailVideoUrls.get(key);
    if (videoUrl && !this._failedThumbnailVideoKeys.has(key)) {
      return html`<video
        src=${videoUrl}
        .muted=${true}
        playsinline
        preload="metadata"
        @loadedmetadata=${this._showThumbnailVideoFrame}
        @error=${() => this._markThumbnailVideoFailed(item)}
      ></video>`;
    }
    return renderIcon("export");
  }

  private _markThumbnailFailed(item: ExportItem): void {
    const key = this._thumbnailKey(item);
    if (this._failedThumbnailKeys.has(key)) return;
    this._failedThumbnailKeys = new Set(this._failedThumbnailKeys).add(key);
    void this._prepareThumbnailVideo(item);
  }

  private _markThumbnailVideoFailed(item: ExportItem): void {
    const key = this._thumbnailKey(item);
    if (this._failedThumbnailVideoKeys.has(key)) return;
    this._failedThumbnailVideoKeys = new Set(
      this._failedThumbnailVideoKeys,
    ).add(key);
  }

  private readonly _showThumbnailVideoFrame = (event: Event): void => {
    const video = event.currentTarget as HTMLVideoElement;
    if (video.duration > 0) video.currentTime = Math.min(0.001, video.duration);
  };

  private async _prepareThumbnailVideo(item: ExportItem): Promise<void> {
    const api = this.api;
    const key = this._thumbnailKey(item);
    if (
      !api ||
      this._thumbnailVideoPendingKeys.has(key) ||
      this._thumbnailVideoUrls.has(key) ||
      this._failedThumbnailVideoKeys.has(key)
    ) {
      return;
    }
    this._thumbnailVideoPendingKeys.add(key);
    try {
      const signed = await api.callWS<{ readonly path?: string }>({
        type: "auth/sign_path",
        path: item.video_path,
        expires: 3600,
      });
      if (!signed.path)
        throw new Error("Export thumbnail fallback signing failed.");
      this._thumbnailVideoUrls = new Map(this._thumbnailVideoUrls).set(
        key,
        api.resolveUrl(signed.path),
      );
    } catch {
      this._failedThumbnailVideoKeys = new Set(
        this._failedThumbnailVideoKeys,
      ).add(key);
    } finally {
      this._thumbnailVideoPendingKeys.delete(key);
    }
  }

  private readonly _closeDialog = (): void => {
    if (this._mutating) return;
    this._bottomSheet.requestClose();
  };

  private readonly _finishDialogClose = (): void => {
    this._bottomSheet.deactivate();
    this._creatingCase = false;
    this._editingCase = undefined;
    this._deletingCase = undefined;
    this._assigning = undefined;
    this._assignmentCaseId = "";
    this._assignmentMode = "existing";
    this._editing = undefined;
    this._deleting = undefined;
    this._caseEntityId = "";
    this._caseName = "";
    this._caseDescription = "";
    this._draftTitle = "";
  };

  private readonly _cancelDialog = (event: Event): void => {
    event.preventDefault();
    this._closeDialog();
  };

  private readonly _caseNameChanged = (event: InputEvent): void => {
    const input = event.currentTarget as HTMLInputElement;
    const value = normalizeCaseName(input.value);
    if (input.value !== value) input.value = value;
    this._caseName = value;
  };

  private readonly _caseDescriptionChanged = (event: InputEvent): void => {
    const input = event.currentTarget as HTMLTextAreaElement;
    const value = normalizeCaseDescription(input.value);
    if (input.value !== value) input.value = value;
    this._caseDescription = value;
  };

  private readonly _caseScopeChanged = (event: Event): void => {
    this._caseEntityId = (event.currentTarget as HTMLSelectElement).value;
  };

  private readonly _assignmentSelectionChanged = (event: Event): void => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    this._assignmentMode = value === "__new__" ? "new" : "existing";
    this._assignmentCaseId = value === "__new__" ? "" : value;
  };

  private readonly _saveCaseAssignment = async (
    event: SubmitEvent,
  ): Promise<void> => {
    event.preventDefault();
    const api = this.api;
    const item = this._assigning;
    if (!api || !item || this._mutating) return;
    this._mutating = true;
    try {
      let caseId = this._assignmentCaseId;
      if (this._assignmentMode === "new") {
        const created = await createCase(
          api,
          item.entity_id,
          normalizeCaseName(this._caseName),
          normalizeCaseDescription(this._caseDescription),
        );
        this._exports.addCase(created);
        caseId = created.id;
      }
      if (!caseId) throw new Error("No case was selected.");
      await assignExportToCase(api, item, caseId);
      this._exports.assignCase(item.entity_id, item.id, caseId);
      this._mutating = false;
      this._closeDialog();
      this._toasts.success(this.localize("cases.assign_export_success"), {
        key: "cases-assign-export",
      });
    } catch {
      this._mutating = false;
      this._toasts.error(this.localize("cases.assign_export_failed"), {
        key: "cases-assign-export",
      });
    }
  };

  private async _removeFromCase(item: ExportItem): Promise<void> {
    const api = this.api;
    if (!api || this._mutating) return;
    this._mutating = true;
    try {
      await assignExportToCase(api, item, null);
      this._exports.assignCase(item.entity_id, item.id, null);
      this._mutating = false;
      this._toasts.success(this.localize("cases.remove_export_success"), {
        key: "cases-remove-export",
      });
    } catch {
      this._mutating = false;
      this._toasts.error(this.localize("cases.remove_export_failed"), {
        key: "cases-remove-export",
      });
    }
  }

  private _matchingCases(item: ExportItem): readonly ExportCase[] {
    return this._exports.cases.filter(
      (value) =>
        (item.case_scope_id !== null &&
          value.scope_id === item.case_scope_id) ||
        (item.case_scope_id === null && value.entity_id === item.entity_id),
    );
  }

  private _hasCaseScope(item: ExportItem): boolean {
    return this._exports.caseScopes.some(
      (scope) =>
        scope.entity_id === item.entity_id || scope.id === item.case_scope_id,
    );
  }

  private readonly _saveCase = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    const api = this.api;
    const name = normalizeCaseName(this._caseName);
    const description = normalizeCaseDescription(this._caseDescription);
    if (!api || !this._caseEntityId || !name || this._mutating) return;
    this._mutating = true;
    const editing = this._editingCase;
    try {
      const item = editing
        ? await updateCase(api, editing, name, description)
        : await createCase(api, this._caseEntityId, name, description);
      this._exports.addCase(item);
      this._activePage = "cases";
      this._mutating = false;
      this._closeDialog();
      this._toasts.success(
        this.localize(editing ? "cases.edit_success" : "cases.create_success"),
        {
          key: "cases-save",
        },
      );
    } catch {
      this._mutating = false;
      this._toasts.error(
        this.localize(editing ? "cases.edit_failed" : "cases.create_failed"),
        {
          key: "cases-save",
        },
      );
    }
  };

  private readonly _confirmDeleteCase = async (): Promise<void> => {
    const api = this.api;
    const item = this._deletingCase;
    if (!api || !item || this._mutating) return;
    this._mutating = true;
    try {
      await deleteCase(api, item);
      this._exports.removeCase(item);
      this._selectedCase = undefined;
      this._activePage = "exports";
      this._mutating = false;
      this._closeDialog();
      this._toasts.success(this.localize("cases.remove_success"), {
        key: "cases-remove",
      });
    } catch {
      this._mutating = false;
      this._toasts.error(this.localize("cases.remove_failed"), {
        key: "cases-remove",
      });
    }
  };

  private readonly _saveTitle = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    const api = this.api;
    const item = this._editing;
    const name = normalizeExportTitle(this._draftTitle);
    if (!api || !item || !name || this._mutating) return;
    this._mutating = true;
    try {
      await renameExport(api, item, name);
      this._exports.renameItem(item.entity_id, item.id, name);
      this._mutating = false;
      this._closeDialog();
      this._toasts.success(this.localize("exports.rename_success"), {
        key: "exports-rename",
      });
    } catch {
      this._mutating = false;
      this._toasts.error(this.localize("exports.rename_failed"), {
        key: "exports-rename",
      });
    }
  };

  private readonly _confirmDelete = async (): Promise<void> => {
    const api = this.api;
    const item = this._deleting;
    if (!api || !item || this._mutating) return;
    this._mutating = true;
    try {
      await deleteExport(api, item);
      this._exports.removeItem(item.entity_id, item.id);
      this._mutating = false;
      this._closeDialog();
      this._toasts.success(this.localize("exports.remove_success"), {
        key: "exports-remove",
      });
    } catch {
      this._mutating = false;
      this._toasts.error(this.localize("exports.remove_failed"), {
        key: "exports-remove",
      });
    }
  };

  private async _download(item: ExportItem): Promise<void> {
    const api = this.api;
    if (!api) return;
    try {
      const signed = await api.callWS<{ readonly path?: string }>({
        type: "auth/sign_path",
        path: item.download_path,
        expires: 3600,
      });
      const anchor = document.createElement("a");
      anchor.href = api.resolveUrl(signed.path ?? item.download_path);
      anchor.download = `${item.name}.mp4`;
      document.body.append(anchor);
      try {
        anchor.click();
      } finally {
        anchor.remove();
      }
    } catch {
      this._toasts.error(this.localize("exports.download_failed"), {
        key: "exports-download",
      });
    }
  }

  private async _downloadCase(item: ExportCase): Promise<void> {
    const api = this.api;
    if (!api) return;
    try {
      const signed = await api.callWS<{ readonly path?: string }>({
        type: "auth/sign_path",
        path: item.download_path,
        expires: 3600,
      });
      const anchor = document.createElement("a");
      anchor.href = api.resolveUrl(signed.path ?? item.download_path);
      anchor.download = `${item.name}.zip`;
      document.body.append(anchor);
      try {
        anchor.click();
      } finally {
        anchor.remove();
      }
    } catch {
      this._toasts.error(this.localize("cases.download_failed"), {
        key: "cases-download",
      });
    }
  }

  private _open(item: ExportItem): void {
    this._clearHoverPreview();
    openRecordedMedia(this, {
      id: `${item.entity_id}:${item.id}`,
      kind: "video",
      posterUrl: item.thumbnail_path
        ? this.api?.resolveUrl(item.thumbnail_path)
        : undefined,
      preferredTransport: "file",
      presentation: "export",
      sources: [
        {
          content_type: "video/mp4",
          transport: "file",
          url: item.video_path,
        },
      ],
      title: item.name,
    });
  }

  private _activateTile(event: MouseEvent, item: ExportItem): void {
    if (
      item.in_progress ||
      this._isActionEvent(event) ||
      this._touchPreview.consumeClick(item.id)
    ) {
      return;
    }
    this._open(item);
  }

  private _isActionEvent(event: Event): boolean {
    return event
      .composedPath()
      .some(
        (target) =>
          target instanceof Element && target.classList.contains("actions"),
      );
  }

  private _updateHoverPreview(event: PointerEvent, item: ExportItem): void {
    if (
      event.pointerType !== "mouse" ||
      !this.hoverPreviewEnabled ||
      item.in_progress
    )
      return;
    if (this._isActionEvent(event)) {
      this._clearHoverPreview(item.id);
      return;
    }
    const thumbnail = (event.currentTarget as HTMLElement).querySelector(
      ".thumbnail",
    );
    if (!(thumbnail instanceof HTMLElement)) return;
    const bounds = thumbnail.getBoundingClientRect();
    const hovered =
      event.clientX >= bounds.left &&
      event.clientX <= bounds.right &&
      event.clientY >= bounds.top &&
      event.clientY <= bounds.bottom;
    if (!hovered) {
      this._clearHoverPreview(item.id);
      return;
    }
    if (item.id === this._hoveredPreviewId) return;
    void this._showHoverPreview(item);
  }

  private _startTouchPreview(event: PointerEvent, item: ExportItem): void {
    if (
      this._isActionEvent(event) ||
      !this.hoverPreviewEnabled ||
      item.in_progress ||
      !this._isInsideThumbnail(event)
    ) {
      return;
    }
    this._touchPreview.start(event, item.id);
  }

  private _handlePreviewPointerMove(
    event: PointerEvent,
    item: ExportItem,
  ): void {
    this._touchPreview.move(event);
    if (event.pointerType === "mouse") {
      const previous = this._lastMousePreviewPoint;
      this._lastMousePreviewPoint = { x: event.clientX, y: event.clientY };
      if (previous?.x === event.clientX && previous.y === event.clientY) return;
    }
    this._updateHoverPreview(event, item);
  }

  private _handlePreviewPointerLeave(
    event: PointerEvent,
    itemId: string,
  ): void {
    if (event.pointerType === "touch") this._touchPreview.cancel();
    else this._clearHoverPreview(itemId);
  }

  private _isInsideThumbnail(event: PointerEvent): boolean {
    const thumbnail = (event.currentTarget as HTMLElement).querySelector(
      ".thumbnail",
    );
    if (!(thumbnail instanceof HTMLElement)) return false;
    const bounds = thumbnail.getBoundingClientRect();
    return (
      event.clientX >= bounds.left &&
      event.clientX <= bounds.right &&
      event.clientY >= bounds.top &&
      event.clientY <= bounds.bottom
    );
  }

  private async _showHoverPreview(item: ExportItem): Promise<void> {
    const api = this.api;
    if (!api) return;
    const generation = ++this._hoverPreviewGeneration;
    this._hoveredPreviewId = item.id;
    this._hoveredPreviewUrl = undefined;
    this.requestUpdate();
    try {
      const signed = await api.callWS<{ readonly path?: string }>({
        type: "auth/sign_path",
        path: item.video_path,
        expires: 3600,
      });
      if (!signed.path) throw new Error("Export preview signing failed.");
      if (
        generation !== this._hoverPreviewGeneration ||
        this._hoveredPreviewId !== item.id
      ) {
        return;
      }
      this._hoveredPreviewUrl = api.resolveUrl(signed.path);
      this.requestUpdate();
    } catch {
      if (generation !== this._hoverPreviewGeneration) return;
      this._hoveredPreviewId = undefined;
      this._hoveredPreviewUrl = undefined;
      this.requestUpdate();
    }
  }

  private _clearHoverPreview(itemId?: string): void {
    if (itemId !== undefined && this._hoveredPreviewId !== itemId) return;
    if (this._hoveredPreviewId === undefined && !this._hoveredPreviewUrl)
      return;
    this._hoverPreviewGeneration += 1;
    this._hoveredPreviewId = undefined;
    this._hoveredPreviewUrl = undefined;
    this.requestUpdate();
  }

  private readonly _setPreviewRate = (event: Event): void => {
    (event.currentTarget as HTMLVideoElement).playbackRate = 4;
  };

  private readonly _toggleLayout = (): void => {
    this._hoverPreviewGeneration += 1;
    this._hoveredPreviewId = undefined;
    this._hoveredPreviewUrl = undefined;
    this._layout = this._layout === "list" ? "grid" : "list";
  };

  private readonly _handleScroll = (event: Event): void => {
    this._touchPreview.cancel();
    const scroller = event.currentTarget as HTMLElement;
    if (this.presentation !== "thumbnail")
      this._scrollTopVisibility.sync(scroller);
  };

  private readonly _scrollToTop = (): void => {
    this._scrollTopVisibility.scrollToTop();
  };

  static styles = [
    buttonBaseStyles,
    bottomSheetStyles,
    tabStyles,
    exportsStyles,
    pagedCarouselStyles,
  ];
}

if (!customElements.get(EXPORTS_TAG)) {
  customElements.define(EXPORTS_TAG, ExportsModule);
}

declare global {
  interface HTMLElementTagNameMap {
    [EXPORTS_TAG]: ExportsModule;
  }
}
