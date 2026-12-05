// The Goal tab on a team's sprint page. Its own small page, so the sprint page doesn't load the chat.
import * as React from "react";
import { createRoot } from "react-dom/client";
import * as SDK from "azure-devops-extension-sdk";
import { GoalApp } from "../features/sprintGoals/goalApp";
import { watchTheme } from "../platform/theme";
import { installZoom } from "../platform/zoom";
import "../style.css";
import { markStart } from "../platform/startTimes";

markStart("scripts");

watchTheme();
installZoom();
SDK.init({ loaded: false, applyTheme: true });
createRoot(document.getElementById("root") as HTMLElement).render(<GoalApp />);
