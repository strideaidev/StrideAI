// Reads what one item's checklist needs: its type, state category and area, the templates that fit it (a team's only
// when the item is in that team's areas), and its ticks and own lines. Shared by the box and the AI check.
import { AdoProject, getTeamAreas, getWorkItemsBatch, listWorkItemTypes } from "../../platform/ado";
import { guessCategory, StateCategory } from "../../lib/rollup";
import { ownsArea } from "../taskTemplates/templates";
import { loadChecklistTemplates, loadItemChecklist } from "./checklistStore";
import { ChecklistTemplate, ItemChecklist, templatesForItem } from "./checklists";

export interface LoadedChecklist {
  type: string;
  state: string;
  category: StateCategory;
  area: string;
  /** The templates this item shows, in the order the box shows them. */
  applicable: ChecklistTemplate[];
  /** Every template of the project, for the Templates view. */
  all: ChecklistTemplate[];
  item: ItemChecklist;
}

/** The state category of `state` on `type`, from the process; a guess from the name when the process doesn't say. */
export async function stateCategoryOf(project: AdoProject, type: string, state: string): Promise<StateCategory> {
  const types = await listWorkItemTypes(project).catch(() => []);
  const category = types
    .find((entry) => entry.name.toLowerCase() === type.toLowerCase())
    ?.states?.find((entry) => entry.name.toLowerCase() === state.toLowerCase())?.category;
  return (
    (["Proposed", "InProgress", "Resolved", "Completed", "Removed"] as const).find((value) => value === category) || guessCategory(state)
  );
}

/** The IDs of the teams, among those with a template, whose areas hold `area`. Only those teams are asked. */
export async function owningTeams(project: AdoProject, templates: readonly ChecklistTemplate[], area: string): Promise<string[]> {
  const teamIds = [...new Set(templates.map((template) => template.team?.id).filter((team): team is string => !!team))];
  const owning = await Promise.all(
    teamIds.map(async (team) => (ownsArea(await getTeamAreas(project, { id: team, name: "" }).catch(() => []), area) ? team : undefined)),
  );
  return owning.filter((team): team is string => !!team);
}

export async function loadChecklist(project: AdoProject, id: number): Promise<LoadedChecklist> {
  const [items, all, item] = await Promise.all([
    getWorkItemsBatch(project, [id], ["System.Id", "System.WorkItemType", "System.State", "System.AreaPath"]),
    loadChecklistTemplates(project.id),
    loadItemChecklist(project.id, id),
  ]);
  const fields = items[0]?.fields || {};
  const type = String(fields["System.WorkItemType"] || "");
  const state = String(fields["System.State"] || "");
  const area = String(fields["System.AreaPath"] || "");
  const [category, ownTeams] = await Promise.all([stateCategoryOf(project, type, state), owningTeams(project, all, area)]);
  return { type, state, category, area, applicable: templatesForItem(all, type, ownTeams), all, item };
}
