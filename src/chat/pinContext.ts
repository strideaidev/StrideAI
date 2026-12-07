import * as React from "react";
import type { AdoProject } from "../platform/ado";

/** The tool call behind a chart in the chat, so it can be pinned to a board and run again there. */
export interface PinTarget {
  tool: string;
  /** The call's arguments as JSON. */
  args: string;
}

export const PinTargetContext = React.createContext<PinTarget | undefined>(undefined);

export interface PinActions {
  boards(): Promise<string[]>;
  /** Pins the chart and returns the address of the Boards page and where the pin is. */
  pin(target: PinTarget, title: string, board: string): Promise<{ url: string; boardId: string; pinId: string }>;
  /** The project, when Add to dashboard is on: a pinned chart can then go on a team dashboard too. */
  dashboardProject?: AdoProject;
}

export const PinActionsContext = React.createContext<PinActions | undefined>(undefined);
