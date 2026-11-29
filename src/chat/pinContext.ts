import * as React from "react";

/** The tool call behind a chart in the chat, so it can be pinned to a board and run again there. */
export interface PinTarget {
  tool: string;
  /** The call's arguments as JSON. */
  args: string;
}

export const PinTargetContext = React.createContext<PinTarget | undefined>(undefined);

export interface PinActions {
  boards(): Promise<string[]>;
  /** Pins the chart and returns the address of the Boards page. */
  pin(target: PinTarget, title: string, board: string): Promise<string>;
}

export const PinActionsContext = React.createContext<PinActions | undefined>(undefined);
