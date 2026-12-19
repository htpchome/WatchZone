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
