import { HOST_MODE } from "../platform/host";
import { startWidget, startWidgetConfiguration } from "../features/boards/widgets";
import { watchTheme } from "../platform/theme";
import "../style.css";

watchTheme();
if (HOST_MODE === "widget-config") startWidgetConfiguration();
else startWidget();
