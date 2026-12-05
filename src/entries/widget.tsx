import { HOST_MODE } from "../platform/host";
import { startWidget, startWidgetConfiguration } from "../features/boards/widgets";
import { watchTheme } from "../platform/theme";
import "../style.css";
import { markStart } from "../platform/startTimes";

markStart("scripts");

watchTheme();
if (HOST_MODE === "widget-config") startWidgetConfiguration();
else startWidget();
