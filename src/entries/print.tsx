// The Print cards panel, opened from the StrideAI context menu. Its own small page, so it doesn't load the chat.
import * as React from "react";
import { createRoot } from "react-dom/client";
import * as SDK from "azure-devops-extension-sdk";
import { PrintApp } from "../features/printCards/printApp";
import { watchTheme } from "../platform/theme";
import "../style.css";
import { markStart } from "../platform/startTimes";

markStart("scripts");

watchTheme();
SDK.init({ loaded: false, applyTheme: true });
createRoot(document.getElementById("root") as HTMLElement).render(<PrintApp />);
