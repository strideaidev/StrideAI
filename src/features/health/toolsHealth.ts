import { getFieldDefinitions, getWorkItemsMany, personName, workItemUrl } from "../../platform/ado";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { AgentContext, htmlToText, optionalString, POINT_FIELDS, ToolArgs, ToolModule } from "../../assistant/toolkit";
import { selectBacklogItems } from "../../assistant/tools/shared";
import { t } from "../../i18n";
import { availableLenses, findLens, HealthRun, ItemScore, Lens, MAX_ITEMS, previousRun, scoreItem, summarizeHealth } from "./lenses";
import { loadRuns, saveRun } from "./healthStore";

const CHECK = "check_backlog_health";
const SCORE = "score_backlog_health";

const TOOLS: ToolDefinition[] = [
  defineTool(
    CHECK,
    "Backlog Health, step 1: reads work items and the lens to judge them with (a set of criteria such as 'Clear story', 'Testable', 'Ready for a sprint'). Returns each item's content and the criteria. You then score every item against every criterion and call score_backlog_health. Use it for questions about the quality, readiness, or health of stories and the backlog, or when asked to check items against INVEST, a Definition of Ready, or a lens by name.",
    {
      lens: { type: "string", description: "Lens ID or name; call without it to get the list of lenses when the user hasn't chosen one." },
      team: { type: "string", description: "Team name. Defaults to the current team." },
      scope: { type: "string", enum: ["backlog", "sprint", "ids", "query"], description: "backlog (default), sprint, ids, or query." },
      sprint: { type: "string", description: "For scope sprint: current (default), previous, next, or a sprint name." },
      ids: { type: "array", items: { type: "integer" }, description: "For scope ids: the work items to check (up to 40)." },
      wiql: { type: "string", description: "For scope query: a WIQL query selecting the items." },
    },
  ),
  defineTool(
    SCORE,
    "Backlog Health, step 2: hands in your scores from check_backlog_health. Score every item on every criterion of the lens: 0 missing, 1 weak, 2 fair, 3 strong, each with one sentence of evidence quoted or paraphrased from the item. The result shows as a scorecard, so don't repeat the scores in text; say what to fix first.",
    {
      lens: { type: "string", description: "The lens ID from step 1." },
      scope: { type: "string", description: "The scope label from step 1, copied as is." },
      items: {
        type: "array",
        description: "One entry per item from step 1.",
        items: {
          type: "object",
          properties: {
            id: { type: "integer" },
            note: { type: "string", description: "One line: the most useful improvement for this item." },
            scores: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  criterion: { type: "string", description: "Criterion ID" },
                  score: { type: "integer", minimum: 0, maximum: 3 },
                  na: { type: "boolean", description: "True when the lens allows it and the criterion does not apply to the item." },
                  evidence: { type: "string" },
                },
                required: ["criterion", "score"],
              },
            },
          },
          required: ["id", "scores"],
        },
      },
    },
    ["lens", "scope", "items"],
  ),
];

export const healthTools: ToolModule = {
  tools: TOOLS,
  label(name) {
    return name === CHECK ? t("toolHealthCheck") : name === SCORE ? t("toolHealthScore") : undefined;
  },
  async run(ctx, name, args) {
    if (name === CHECK) return check(ctx, args);
    if (name === SCORE) return score(ctx, args);
    return undefined;
  },
};

/** The lenses that score items; a quadrant lens such as SWOT only works on one item (check_item_quality). */
function lensesOf(ctx: AgentContext): Lens[] {
  return (ctx.lenses?.length ? ctx.lenses : availableLenses({ lenses: [], hidden: [] })).filter((lens) => lens.kind !== "quadrant");
}

const lensCatalog = (lenses: Lens[]) =>
  lenses.map((lens) => ({ id: lens.id, name: lens.name, description: lens.description, criteria: lens.criteria.length }));

async function check(ctx: AgentContext, args: ToolArgs) {
  const lenses = lensesOf(ctx);
  const lens = findLens(lenses, optionalString(args.lens));
  if (!lens) {
    return {
      lenses: lensCatalog(lenses),
      next: optionalString(args.lens)
        ? `No lens called '${optionalString(args.lens)}'. Pick one of the lenses above and call ${CHECK} again, or ask the user which they want.`
        : `Ask the user which lens to use, or pick the one that fits the question ('ready' for sprint readiness, 'testable' for acceptance criteria, 'clear-story' for general story quality), and call ${CHECK} again with it.`,
    };
  }
  const { project } = ctx;
  const selected = await selectBacklogItems(ctx, args);
  if (selected.error) return selected.error;
  const { teamInfo, scope, itemIds, sprintPath } = selected;
  if (!itemIds.length) return { lens: lens.id, scope, checked: 0, note: "No matching work items." };
  const chosen = itemIds.slice(0, MAX_ITEMS);
  const definitions = await getFieldDefinitions(project).catch(() => new Map());
  const has = (field: string) => definitions.has(field.toLowerCase());
  const pointsField = POINT_FIELDS.find(has);
  const fields = [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
    "System.AssignedTo",
    "System.Tags",
    "System.Description",
    "System.IterationPath",
    "Microsoft.VSTS.Common.AcceptanceCriteria",
    "Microsoft.VSTS.TCM.ReproSteps",
    "Microsoft.VSTS.Scheduling.RemainingWork",
    ...(pointsField ? [pointsField] : []),
    ...(has("System.Parent") ? ["System.Parent"] : []),
  ].filter((field) => field.startsWith("System.") || has(field));
  const items = await getWorkItemsMany(project, chosen, fields);
  const scopeLabel =
    scope === "sprint"
      ? `sprint:${sprintPath}`
      : scope === "backlog"
        ? `backlog:${teamInfo.name}`
        : scope === "query"
          ? "query"
          : `ids:${chosen.length}`;
  return {
    lens: { id: lens.id, name: lens.name, description: lens.description, criteria: lens.criteria },
    scope: scopeLabel,
    team: teamInfo.name,
    sprint: sprintPath,
    checked: items.length,
    skipped: itemIds.length - chosen.length,
    items: items.map((item) => {
      const estimate = pointsField ? item.fields[pointsField] : item.fields["Microsoft.VSTS.Scheduling.RemainingWork"];
      return {
        id: item.id,
        type: item.fields["System.WorkItemType"],
        title: item.fields["System.Title"],
        state: item.fields["System.State"],
        assignedTo: personName(item.fields["System.AssignedTo"]) || undefined,
        estimate: typeof estimate === "number" ? estimate : undefined,
        parent: item.fields["System.Parent"] || undefined,
        tags: item.fields["System.Tags"] || undefined,
        description: htmlToText(item.fields["System.Description"], 1500),
        acceptanceCriteria: htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 1000) || undefined,
        reproSteps: htmlToText(item.fields["Microsoft.VSTS.TCM.ReproSteps"], 600) || undefined,
      };
    }),
    next: `Score each item on every criterion (0 missing, 1 weak, 2 fair, 3 strong) with one sentence of evidence from the item, add a one-line note with the most useful improvement, and call ${SCORE} with lens '${lens.id}' and scope '${scopeLabel}'. Judge only from the item's content; missing information scores 0.${lens.allowNa ? " A criterion that clearly does not apply to an item gets na true (score 0); it is left out of the score." : ""} Don't write the scores in your answer.`,
  };
}

async function score(ctx: AgentContext, args: ToolArgs) {
  const lenses = lensesOf(ctx);
  const lens = findLens(lenses, optionalString(args.lens));
  if (!lens) return { error: `Unknown lens '${optionalString(args.lens)}'. Use the lens ID from ${CHECK}.`, lenses: lensCatalog(lenses) };
  const raw = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
  const scored: ItemScore[] = [];
  const seen = new Set<number>();
  for (const entry of raw) {
    const id = Number(String(entry?.id ?? "").replace(/^#/, ""));
    if (!Number.isSafeInteger(id) || id < 1 || seen.has(id)) continue;
    seen.add(id);
    scored.push(scoreItem(lens, id, entry.scores, entry.note));
    if (scored.length >= MAX_ITEMS) break;
  }
  if (!scored.length) return { error: "No items were scored. Send one entry per item with its scores." };
  const scopeLabel = optionalString(args.scope) || `ids:${scored.length}`;
  const titles = await getWorkItemsMany(
    ctx.project,
    scored.map((item) => item.id),
    ["System.Id", "System.Title", "System.WorkItemType", "System.State"],
  ).catch(() => []);
  const byId = new Map(titles.map((item) => [item.id, item]));
  const summary = summarizeHealth(lens, scored);
  const now = Date.now();
  const run: HealthRun = { at: now, lens: lens.id, scope: scopeLabel, count: summary.count, average: summary.average, by: ctx.userName };
  const earlier = previousRun(await loadRuns(ctx.project.id), lens.id, scopeLabel, now);
  void saveRun(ctx.project.id, run).catch(() => undefined);
  const criterionName = new Map(lens.criteria.map((criterion) => [criterion.id, criterion.name]));
  return {
    lens: {
      id: lens.id,
      name: lens.name,
      criteria: lens.criteria.map((criterion) => ({ id: criterion.id, name: criterion.name, weight: criterion.weight })),
    },
    scope: scopeLabel,
    summary,
    previous: earlier ? { at: earlier.at, average: earlier.average, count: earlier.count } : undefined,
    items: scored
      .sort((a, b) => a.percent - b.percent)
      .map((item) => {
        const known = byId.get(item.id);
        return {
          ...item,
          title: known?.fields["System.Title"] || `#${item.id}`,
          type: known?.fields["System.WorkItemType"],
          state: known?.fields["System.State"],
          url: workItemUrl(ctx.project, item.id),
          weakNames: item.weak.map((id) => criterionName.get(id) || id),
        };
      }),
  };
}
