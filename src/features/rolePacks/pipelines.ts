import * as React from "react";
import type { AgentContext } from "../../assistant/toolkit";
import { listBuildDefinitions } from "../../platform/ado";

/** The project's pipeline names for the workspace's pipeline field; empty until loaded, or when they can't be read. */
export function usePipelineNames(ctx: AgentContext, wanted: boolean): string[] {
  const [names, setNames] = React.useState<{ project: string; list: string[] }>();
  const project = ctx.project.name;
  React.useEffect(() => {
    if (!wanted || names?.project === project) return undefined;
    let live = true;
    void listBuildDefinitions(ctx.project)
      .then((definitions) => {
        if (live) setNames({ project, list: [...new Set(definitions.map((definition) => definition.name))] });
      })
      // A picker without suggestions still takes a typed name, so a failure here needs no message.
      .catch(() => {
        if (live) setNames({ project, list: [] });
      });
    return () => {
      live = false;
    };
  }, [ctx.project, project, wanted, names?.project]);
  return names?.project === project ? names.list : [];
}
