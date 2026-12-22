import { html, LitElement } from "lit";

import {
  APP_NAME,
  APP_VERSION,
  EDITOR_GENERAL_INFO_TAG,
} from "../core/constants";
import { formatHomeAssistantTimeZone } from "../core/date-time";
import {
  createHomeAssistantApi,
  type HomeAssistant,
} from "../core/home-assistant";
import {
  localizeAdditionalCatalog,
  LocalizationController,
} from "../core/localization";
import generalInfoEnglish from "../locales/editor/general-info-en.json";
import administrationOverview from "../locales/integration-settings/en.json";
import { renderIcon } from "../ui/icons";
import { generalSettingsInfoStyles } from "./general-settings-info.styles";
import "./height-mode-info";
import { ADMINISTRATION_PATH } from "./settings-sections";
import { SystemInfoController } from "./system-info.controller";

const generalSettingsEnglish = {
  ...generalInfoEnglish,
  ...administrationOverview,
};

function timeZoneProfilePath(version: string | undefined): string {
  const release = version?.match(/^(\d{4})\.(1[0-2]|[1-9])\.\d+/u);
  if (!release) return "/profile";

  const year = Number(release[1]);
  const month = Number(release[2]);
  // Home Assistant 2026.10 moved the time zone setting to Localization.
  return year > 2026 || (year === 2026 && month >= 10)
    ? "/profile/localization"
    : "/profile/general";
}

export class GeneralSettingsInfo extends LitElement {
  public static properties = {
    hass: { attribute: false },
  };

  public static styles = generalSettingsInfoStyles;

  private _hass?: HomeAssistant;
  private readonly _localization = new LocalizationController(this);
  private readonly _systemInfo = new SystemInfoController(this);

  public set hass(value: HomeAssistant | undefined) {
    this._hass = value;
    if (value) {
      this._localization.setLanguage(value.locale?.language ?? value.language);
      this._systemInfo.sync(createHomeAssistantApi(value));
    }
  }

  public get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  protected render() {
    const t = localizeAdditionalCatalog(
      generalSettingsEnglish,
      this._hass?.locale?.language ?? this._hass?.language,
    );
    const frigate = this._systemInfo.info?.providers?.find(
      ({ provider_id }) => provider_id === "frigate_go2rtc",
    );
    const pendingValue = this._systemInfo.pending
      ? t("editor.system_info_loading")
      : t("editor.system_info_unavailable");
    const frigateVersion = frigate?.product_versions.length
      ? frigate.product_versions.join(", ")
      : pendingValue;
    const integrationStatus = frigate
      ? frigate.integration_installed
        ? frigate.integration_version
          ? t("editor.integration_installed_version", {
              version: frigate.integration_version,
            })
          : t("editor.integration_installed")
        : t("editor.integration_not_installed")
      : pendingValue;
    const locale = this._hass
      ? createHomeAssistantApi(this._hass).locale
      : undefined;
    const timeZone = formatHomeAssistantTimeZone(locale);
    const homeAssistantVersion =
      this._hass?.config?.version ??
      this._systemInfo.info?.home_assistant_version;
    const profilePath = timeZoneProfilePath(homeAssistantVersion);
    const profileUrl = this._hass?.hassUrl(profilePath) ?? profilePath;
    const administrationUrl =
      this._hass?.hassUrl(ADMINISTRATION_PATH) ?? ADMINISTRATION_PATH;
    return html`
      <section
        class="system-summary"
        aria-label=${t("editor.system_information")}
      >
        <span class="system-summary-icon">${renderIcon("packageOutline")}</span>
        <div class="system-summary-content">
          <strong>${APP_NAME} ${t("editor.card")}</strong>
          <dl>
            <div>
              <dt>${t("editor.card_version")}</dt>
              <dd>v${APP_VERSION}</dd>
            </div>
            <div>
              <dt>${t("editor.home_assistant_version")}</dt>
              <dd>${homeAssistantVersion ?? pendingValue}</dd>
            </div>
            <div>
              <dt>${t("editor.frigate_version")}</dt>
              <dd>${frigateVersion}</dd>
            </div>
            <div>
              <dt>${t("editor.frigate_integration")}</dt>
              <dd>${integrationStatus}</dd>
            </div>
          </dl>
        </div>
      </section>
      <section class="settings-summary timezone-summary">
        <div class="settings-copy">
          <strong>${t("editor.timezone")}</strong>
          <small>
            ${t("editor.timezone_description_before")}
            <a href=${profileUrl}>${t("editor.home_assistant_profile")}</a>.
          </small>
        </div>
        <span class="timezone-value">
          ${renderIcon("clock")}
          <span>${timeZone}</span>
        </span>
      </section>
      <section
        class="settings-summary administration-summary"
        aria-labelledby="integration-settings-heading"
      >
        <div class="settings-copy">
          <strong id="integration-settings-heading"
            >${t("administration.title")}</strong
          >
          <small
            >${t("administration.editorHelp", {
              app: APP_NAME,
            })}</small
          >
          <ul>
            <li>${t("administration.cameras")}</li>
            <li>${t("administration.groups")}</li>
            <li>${t("administration.swipe")}</li>
            <li>${t("administration.navbar")}</li>
            <li>${t("administration.diagnostics")}</li>
          </ul>
          <small>
            <a href=${administrationUrl} target="_blank" rel="noopener"
              >${t("administration.editorOpen")}</a
            >
          </small>
        </div>
      </section>
    `;
  }
}

if (!customElements.get(EDITOR_GENERAL_INFO_TAG)) {
  customElements.define(EDITOR_GENERAL_INFO_TAG, GeneralSettingsInfo);
}

declare global {
  interface HTMLElementTagNameMap {
    [EDITOR_GENERAL_INFO_TAG]: GeneralSettingsInfo;
  }
}
