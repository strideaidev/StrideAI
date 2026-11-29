import { getFieldDefinitions, getWorkItemsMany, personName, queryIds, WorkItem } from "../../platform/ado";
import { AgentContext, findTeam, htmlToText, optionalString, POINT_FIELDS, requireId, ToolArgs, ToolModule } from "../../assistant/toolkit";
import { newId } from "../boards/boards";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import { qualityIssues, similarity } from "../metrics/insights";
import { DECK_NAMES, DeckName, encryptionAvailable, INSECURE_PAGE, newKeys, PokerItem, PokerSession, Reference } from "./poker";
import { createSession } from "./pokerStore";
import { stateCategories, wiqlList } from "../../assistant/toolkit";

const MAX_ITEMS = 20;
// agent.ts imports this module, so its exports are only read when a tool runs.
const estimateFields = () => [...POINT_FIELDS, "Microsoft.VSTS.Scheduling.OriginalEstimate"];

const POKER_TOOLS: ToolDefinition[] = [
  defineTool(
    "start_planning_poker",
    "Start a planning poker session, or a confidence vote (fist of five), that teammates join from their own StrideAI. Votes stay sealed until the person who started it reveals them. Before voting, StrideAI flags items that aren't ready and finds similar finished stories with their estimates as reference. For a confidence vote on a sprint or PI plan, use kind confidence with a topic.",
    {
      title: { type: "string", description: "For example Sprint 15 estimation." },
      kind: { type: "string", enum: ["poker", "confidence"] },
      ids: { type: "array", items: { type: "integer" }, description: `For poker: up to ${MAX_ITEMS} work items to estimate, in order.` },
      topic: { type: "string", description: "For a confidence vote: what people vote on, for example Sprint 15 plan." },
      deck: {
        type: "string",
        enum: DECK_NAMES.filter((name) => name !== "confidence"),
        description: "fibonacci (default), tshirt, or powers.",
      },
      field: { type: "string", description: "The estimate field to save agreed values to. Defaults to story points, effort, or size." },
      team: { type: "string", description: "The team that votes; StrideAI shows who hasn't voted yet." },
    },
    ["title"],
  ),
];

export const pokerTools: ToolModule = { tools: POKER_TOOLS, label: pokerToolLabel, run: runPokerTool };

function pokerToolLabel(name: string): string | undefined {
  return name === "start_planning_poker" ? t("toolPoker") : undefined;
}

async function runPokerTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  return name === "start_planning_poker" ? startPoker(ctx, args) : undefined;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

async function startPoker(ctx: AgentContext, args: ToolArgs) {
  if (!encryptionAvailable()) return { error: INSECURE_PAGE };
  const { project } = ctx;
  const title = text(args.title, 150);
  if (!title) throw new Error("Give the session a title.");
  const kind = args.kind === "confidence" ? "confidence" : "poker";
  const team = optionalString(args.team) ? (await findTeam(project, args.team)).name : undefined;
  let deck: DeckName = "confidence";
  let items: PokerItem[];
  let field: string | undefined;
  let fieldName: string | undefined;
  if (kind === "confidence") {
    const topic = text(args.topic, 200) || title;
    items = [{ key: "topic", title: topic, readiness: [], references: [], round: 1 }];
  } else {
    deck = (DECK_NAMES as string[]).includes(String(args.deck)) && args.deck !== "confidence" ? (args.deck as DeckName) : "fibonacci";
    const ids = [...new Set((Array.isArray(args.ids) ? args.ids : []).map(requireId))];
    if (!ids.length) throw new Error("Give the work items to estimate.");
    if (ids.length > MAX_ITEMS) throw new Error(`Estimate up to ${MAX_ITEMS} items in one session.`);
    const definitions = await getFieldDefinitions(project).catch(() => new Map());
    const wanted = optionalString(args.field)?.toLowerCase();
    const named = wanted
      ? definitions.get(wanted) || [...definitions.values()].find((item) => item.name.toLowerCase() === wanted)
      : undefined;
    if (wanted && !named) throw new Error(`Field '${args.field}' doesn't exist in this project.`);
    field = named?.referenceName || estimateFields().find((name) => definitions.has(name.toLowerCase()));
    fieldName = field ? definitions.get(field.toLowerCase())?.name || field : undefined;
    const has = (name: string) => definitions.has(name.toLowerCase());
    const criteria = "Microsoft.VSTS.Common.AcceptanceCriteria";
    const states = await stateCategories(project);
    const loaded = await getWorkItemsMany(project, ids, [
      "System.Id",
      "System.Title",
      "System.WorkItemType",
      "System.State",
      "System.Description",
      "System.ChangedDate",
      "System.AssignedTo",
      ...(has(criteria) ? [criteria] : []),
      ...(field ? [field] : []),
    ]);
    const byId = new Map(loaded.map((item) => [item.id, item]));
    const references =
      field && deck !== "tshirt"
        ? await finishedStories(ctx, field, states.requirementTypes, states.statesIn(["Completed"], states.requirementTypes))
        : [];
    items = ids
      .filter((id) => byId.has(id))
      .map((id, index) => {
        const item = byId.get(id) as WorkItem;
        const type = String(item.fields["System.WorkItemType"] || "");
        const estimate = field ? Number(item.fields[field]) : NaN;
        const issues = qualityIssues({
          id,
          title: String(item.fields["System.Title"] || ""),
          type,
          state: String(item.fields["System.State"] || ""),
          description: htmlToText(String(item.fields["System.Description"] || ""), 2000),
          acceptanceCriteria: has(criteria) ? htmlToText(String(item.fields[criteria] || ""), 2000) : undefined,
          estimate: Number.isFinite(estimate) && estimate > 0 ? estimate : undefined,
          assignedTo: personName(item.fields["System.AssignedTo"]),
          changed: String(item.fields["System.ChangedDate"] || ""),
          inSprint: false,
          isRequirement: states.requirementTypes.some((name) => name.toLowerCase() === type.toLowerCase()),
        }).filter((issue) => ["noDescription", "noAcceptanceCriteria", "tooBig", "vagueTitle"].includes(issue));
        const titleText = String(item.fields["System.Title"] || "");
        const similar: Reference[] = references
          .filter((reference) => reference.id !== id)
          .map((reference) => ({ reference, score: similarity(titleText, "", reference.title, "") }))
          .filter((entry) => entry.score >= 0.2)
          .sort((a, b) => b.score - a.score)
          .slice(0, 2)
          .map((entry) => entry.reference);
        return {
          key: String(index + 1),
          workItemId: id,
          title: titleText.slice(0, 200),
          type,
          current: Number.isFinite(estimate) && estimate > 0 ? String(estimate) : undefined,
          readiness: issues,
          references: similar,
          round: 1,
        };
      });
    if (!items.length) throw new Error("None of these work items were found.");
  }
  const keys = await newKeys();
  const session: PokerSession = {
    id: newId(),
    type: "session",
    kind,
    title,
    team,
    deck,
    field,
    fieldName,
    facilitator: { id: ctx.userId, name: ctx.userName },
    publicKey: keys.publicKey,
    createdAt: new Date().toISOString(),
    current: 0,
    items,
  };
  await createSession(project.id, session, keys.privateKey);
  return {
    sessionId: session.id,
    kind,
    title,
    deck,
    team,
    field: fieldName,
    facilitator: ctx.userName,
    items: items.map((item) => ({ id: item.workItemId, title: item.title, readiness: item.readiness, references: item.references })),
    note: "Teammates see the session at the top of their StrideAI chat and join from there. Votes stay sealed until you reveal them.",
  };
}

/** Recently finished backlog items with an estimate, to compare new items with. */
async function finishedStories(ctx: AgentContext, field: string, types: string[], done: string[]): Promise<Reference[]> {
  if (!done.length) return [];
  const ids = await queryIds(
    ctx.project,
    [
      "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
      `AND [System.WorkItemType] IN ${wiqlList(types)} AND [System.State] IN ${wiqlList(done)}`,
      `AND [${field}] > 0 AND [System.ChangedDate] >= @Today - 365 ORDER BY [System.ChangedDate] DESC`,
    ].join(" "),
    300,
  ).catch(() => [] as number[]);
  const items = await getWorkItemsMany(ctx.project, ids.slice(0, 300), ["System.Id", "System.Title", field]).catch(() => [] as WorkItem[]);
  return items.map((item) => ({
    id: item.id,
    title: String(item.fields["System.Title"] || "").slice(0, 160),
    value: String(item.fields[field] ?? ""),
  }));
}
