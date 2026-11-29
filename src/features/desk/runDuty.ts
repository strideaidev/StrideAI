import { AdoProject, findSavedQuery, listMyTeams, listProjectTeams, listTeamIterations, queryIds } from "../../platform/ado";
import { MAX_WORKBENCH_ITEMS, resolveScope } from "../workbench/workbench";
import { Duty, dutyPrompt, dutyScopeLabel } from "./desk";

export interface PreparedDuty {
  prompt: string;
  ids: number[];
  label: string;
}

/** Finds the items a duty applies to and writes its question; undefined when the scope has no items right now. */
export async function prepareDuty(project: AdoProject, duty: Duty): Promise<PreparedDuty | undefined> {
  let ids: number[];
  let label = dutyScopeLabel(duty.scope);
  if (duty.scope.kind === "sprint") {
    const teams = await listMyTeams(project).then((mine) => (mine.length ? mine : listProjectTeams(project)));
    const team = teams[0];
    if (!team) return undefined;
    const iterations = await listTeamIterations(project, team);
    const iteration = iterations.find(
      (entry) => String(entry.attributes?.timeFrame).toLowerCase() === "current" || entry.attributes?.timeFrame === 1,
    );
    if (!iteration) return undefined;
    const resolved = await resolveScope(project, { kind: "sprint", team, iteration });
    ids = resolved.ids;
    label = resolved.label;
  } else if (duty.scope.kind === "query") {
    const query = await findSavedQuery(project, duty.scope.value);
    if (!query) throw new Error(`The saved query "${duty.scope.value}" wasn't found.`);
    const resolved = await resolveScope(project, { kind: "query", query });
    ids = resolved.ids;
    label = resolved.label;
  } else if (duty.scope.kind === "wiql") {
    ids = (await queryIds(project, duty.scope.value, MAX_WORKBENCH_ITEMS)).slice(0, MAX_WORKBENCH_ITEMS);
  } else {
    ids = [...new Set((duty.scope.value.match(/\d+/g) || []).map(Number).filter((id) => id > 0))].slice(0, MAX_WORKBENCH_ITEMS);
  }
  if (!ids.length) return undefined;
  return { prompt: dutyPrompt(duty, ids, label), ids, label };
}
