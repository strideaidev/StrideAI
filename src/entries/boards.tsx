import * as React from "react";
import { createRoot } from "react-dom/client";
import * as SDK from "azure-devops-extension-sdk";
import { BoardsApp } from "../features/boards/boardsApp";
import { watchTheme } from "../platform/theme";
import { installZoom } from "../platform/zoom";
import "../style.css";
import { markStart } from "../platform/startTimes";

markStart("scripts");

watchTheme();
installZoom();
SDK.init({ loaded: false, applyTheme: true });
createRoot(document.getElementById("root") as HTMLElement).render(<BoardsApp />);
