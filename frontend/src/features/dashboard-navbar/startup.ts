import { CLIENT_PROFILE } from "../../core/client-profile";
import { startDashboardNavbar } from "./index";

const device = CLIENT_PROFILE.deviceClass;
if (device !== "desktop") startDashboardNavbar(device);
