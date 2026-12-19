import { CLIENT_PROFILE } from "./core/client-profile";
import { APP_NAME, APP_VERSION } from "./core/constants";
import { startDashboardSwipe } from "./features/swipe-navigation";

console.info(
  "%c%s%c v%s",
  "background:Highlight;color:HighlightText;padding:2px",
  APP_NAME,
  "",
  APP_VERSION,
);

startDashboardSwipe();

const device = CLIENT_PROFILE.deviceClass;
if (device !== "desktop") {
  void import("./features/dashboard-navbar")
    .then(({ startDashboardNavbar }) => startDashboardNavbar(device))
    .catch(console.warn);
}
