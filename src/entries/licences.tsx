// Licence usage in Organization settings. Its own small page, so it doesn't load the chat.
import * as React from "react";
import { createRoot } from "react-dom/client";
import * as SDK from "azure-devops-extension-sdk";
import { LicencesApp } from "../features/licences/licencesApp";
import { watchTheme } from "../platform/theme";
import { installZoom } from "../platform/zoom";
import "../style.css";

watchTheme();
installZoom();
SDK.init({ loaded: false, applyTheme: true });
void SDK.ready().then(() => SDK.notifyLoadSucceeded());
createRoot(document.getElementById("root") as HTMLElement).render(<LicencesApp />);
