// The chat pages: the StrideAI hub, project settings, and the work item and pull request tabs.
import * as React from "react";
import { createRoot } from "react-dom/client";
import * as SDK from "azure-devops-extension-sdk";
import { ChatApp } from "../chat/chatApp";
import { PageBoundary } from "../chat/errorBoundary";
import { watchTheme } from "../platform/theme";
import { installZoom } from "../platform/zoom";
import "../style.css";
import { markStart } from "../platform/startTimes";

markStart("scripts");

watchTheme();
installZoom();
SDK.init({ loaded: false, applyTheme: true });
createRoot(document.getElementById("root") as HTMLElement).render(
  <PageBoundary>
    <ChatApp />
  </PageBoundary>,
);
