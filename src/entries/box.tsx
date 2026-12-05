// The StrideAI box on the Details tab of a work item. Its own small page, so the form doesn't load the chat.
import * as React from "react";
import { createRoot } from "react-dom/client";
import * as SDK from "azure-devops-extension-sdk";
import { DetailsBox } from "../features/detailsBox/detailsBox";
import { watchTheme } from "../platform/theme";
import "../style.css";
import { markStart } from "../platform/startTimes";

markStart("scripts");

watchTheme();
SDK.init({ loaded: false, applyTheme: true });
createRoot(document.getElementById("root") as HTMLElement).render(<DetailsBox />);
