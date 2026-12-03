// Task templates, the reading half: the item, the levels below it, the saved templates for its type and which fields
// its child types have for hours and activity. No model is asked; the card does the rest.
import { getTeamAreas, getWorkItem, getWorkItemTypeFields, listBacklogLevels, listMyTeams, workItemUrl } from "../../platform/ado";
import { htmlToText, requireId, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { outlineLevels, TaskFieldsByType } from "../breakdown/outline";
import { APPLY_TASK_TEMPLATE, TEMPLATE_TOOLS } from "../oneClick/definitions";
import { contentLanguageName } from "../oneClick/modelJson";
import { loadTemplates } from "./templateStore";
import { ownsArea, taskFieldsOf, templatesFor } from "./templates";

const pathText = (value: unknown) => (typeof value === "string" ? value : undefined);

export const templateTools: ToolModule = {
  tools: TEMPLATE_TOOLS,
  label(name, args) {
    return name === APPLY_TASK_TEMPLATE ? t("toolTemplates", { id: String(args.id ?? "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== APPLY_TASK_TEMPLATE) return undefined;
    const id = requireId(args.id);
    const [item, backlog, stored, myTeams] = await Promise.all([
      getWorkItem(ctx.project, id),
      listBacklogLevels(ctx.project).catch(() => []),
      loadTemplates(ctx.project.id),
      listMyTeams(ctx.project).catch(() => []),
    ]);
    const type = String(item.fields["System.WorkItemType"] || "");
    const levels = outlineLevels(backlog, type);
    if (!levels) return { error: `#${id} is a ${type}, which has no backlog level below it, so a template has no child items to add.` };
    const area = pathText(item.fields["System.AreaPath"]);
    const forType = templatesFor(stored, type, []);
    // Only the teams that have a template for this type are asked for their areas.
    const teamIds = [...new Set(forType.map((template) => template.team?.id).filter((team): team is string => !!team))];
    const owning = (
      await Promise.all(
        teamIds.map(async (team) =>
          ownsArea(await getTeamAreas(ctx.project, { id: team, name: "" }).catch(() => []), area) ? team : undefined,
        ),
      )
    ).filter((team): team is string => !!team);
    const types = [...new Set(levels.flatMap((level) => level.types))];
    const taskFields: TaskFieldsByType = Object.fromEntries(
      await Promise.all(
        types.map(
          async (name) => [name.toLowerCase(), taskFieldsOf(await getWorkItemTypeFields(ctx.project, name).catch(() => []))] as const,
        ),
      ),
    );
    const templates = templatesFor(forType, type, owning);
    return {
      projectId: ctx.project.id,
      user: ctx.userName,
      language: contentLanguageName(ctx),
      root: {
        id,
        type,
        title: String(item.fields["System.Title"] || ""),
        description: htmlToText(item.fields["System.Description"], 2000),
        area,
        iteration: pathText(item.fields["System.IterationPath"]),
        url: workItemUrl(ctx.project, id),
      },
      levels,
      templates,
      ownTeams: owning,
      teams: myTeams,
      taskFields,
      count: templates.length,
      next: "The templates are shown as a card where the user picks one, edits its child items and creates them with one approval. Don't list the templates or their items in text and don't call create_work_items yourself.",
    };
  },
};
