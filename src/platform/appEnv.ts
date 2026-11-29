import * as React from "react";
import { AdoProject } from "./ado";

/** Who is using StrideAI and where, for cards that read and write shared project data such as planning poker. */
export interface AppEnv {
  project: AdoProject;
  userId: string;
  userName: string;
  /** Whether this person can send a message now: a model is ready and no limit stops them. */
  canAsk: boolean;
}

export const AppEnvContext = React.createContext<AppEnv | undefined>(undefined);
