"""Constants for the CameraOptics integration."""

DOMAIN = "camera_optics"
NAME = "CameraOptics"
VERSION = "0.0.5-dev.388"
CONFIG_ENTRY_VERSION = 3

DATA_RUNTIME = "runtime"

CONF_DIAGNOSTIC_LOGGING = "diagnostic_logging"
CONF_WEBRTC_LAN_HOST = "webrtc_lan_host"
CONF_WEBRTC_CANDIDATES = "webrtc_candidates"
DEFAULT_DIAGNOSTIC_LOGGING = False

CONF_DASHBOARD_NAVBARS = "dashboard_navbars"
CONF_SWIPE_NAVIGATION = "swipe_navigation"

CONF_HLS_PREWARM_CAMERAS = "hls_prewarm_cameras"
MAX_HLS_PREWARM_CAMERAS = 12
LEGACY_PRELOAD_SUBENTRY_TYPE = "camera_preload"

CARD_FILENAME = "camera-optics.js"
FRONTEND_URL_BASE = f"/{DOMAIN}/frontend"
CARD_MODULE_URL = f"{FRONTEND_URL_BASE}/{CARD_FILENAME}?v={VERSION}"

ADMINISTRATION_FILENAME = "administration.js"
ADMINISTRATION_PATH = f"{DOMAIN}-settings"
ADMINISTRATION_TAG = "wzc-administration"
ADMINISTRATION_MODULE_URL = f"{FRONTEND_URL_BASE}/{ADMINISTRATION_FILENAME}?v={VERSION}"

DIAGNOSTICS_STATE_EVENT = f"{DOMAIN}_diagnostics_state"
