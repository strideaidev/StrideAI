import { getWorkItemsWithRelations, personName, workItemUrl } from "../../platform/ado";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { AgentContext, ids as toIds, stateCategories, ToolArgs, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import {
  ArtifactRef,
  artifactWebUrl,
  assessRisks,
  classifyLink,
  countByKind,
  ImpactedItem,
  impactLevel,
  ImpactReport,
  RelationKind,
} from "./impact";

export const ASSESS_IMPACT = "assess_change_impact";
const MAX_ITEMS = 120;

const TOOLS: ToolDefinition[] = [
  defineTool(
    ASSESS_IMPACT,
    "Change impact of one or more work items: everything linked to them up to two steps away (parents, children, related items, predecessors and successors, test cases, pull requests, commits, branches, builds), grouped by link kind, with the risks that follow: items in progress that build on it, successors that depend on it, test cases to re-run, other teams' areas, other sprints, open pull requests. Use it when the user asks what a change affects, who else is impacted, what to re-test, or whether it is safe to change scope, dates, or behaviour. The card shows the graph; in text, explain the two or three risks that matter and what to do about them.",
    {
      ids: { type: "array", items: { type: "integer" }, description: "The work items being changed (up to 10)." },
      id: { type: "integer", description: "One work item being changed, instead of ids." },
      change: {
        type: "string",
        description: "What is about to change, in one line, for example 'move to next sprint' or 'change the export format'.",
      },
      depth: { type: "integer", minimum: 1, maximum: 2, description: "How many link steps to follow; default 2." },
    },
    [],
  ),
];

export const impactTools: ToolModule = {
  tools: TOOLS,
  label(name, args) {
    return name === ASSESS_IMPACT
      ? t("toolImpact", {
          ids: (args.id !== undefined ? toIds([args.id], 1) : toIds(args.ids, 10)).map((id) => `#${id}`).join(", "),
        })
      : undefined;
  },
  async run(ctx, name, args) {
    return name === ASSESS_IMPACT ? assess(ctx, args) : undefined;
  },
};

async function assess(ctx: AgentContext, args: ToolArgs): Promise<ImpactReport & { change: string; truncated: boolean; next: string }> {
  const rootIds = args.id !== undefined && args.ids === undefined ? toIds([args.id], 1) : toIds(args.ids, 10);
  if (!rootIds.length) throw new Error("Give at least one work item ID.");
  const depth = args.depth === 1 ? 1 : 2;
  const { project } = ctx;
  const states = await stateCategories(project);
  const seen = new Map<number, { via: RelationKind; distance: number; from?: number }>();
  const artifacts = new Map<string, ArtifactRef>();
  const fetched = new Map<number, Awaited<ReturnType<typeof getWorkItemsWithRelations>>[number]>();
  let frontier = rootIds;
  for (const id of rootIds) seen.set(id, { via: "other", distance: 0 });
  let truncated = false;
  for (let step = 0; step <= depth && frontier.length; step++) {
    const items = await getWorkItemsWithRelations(project, frontier);
    for (const item of items) fetched.set(item.id, item);
    if (step === depth) break;
    const next: number[] = [];
    for (const item of items) {
      for (const link of item.relations || []) {
        const classified = classifyLink(link);
        if (!classified) continue;
        if (classified.artifact) {
          // Artifacts of items two steps away are noise; keep the ones on the change itself and its neighbours.
          if (step === 0 || step === 1) artifacts.set(classified.artifact.url, classified.artifact);
          continue;
        }
        if (classified.id === undefined || seen.has(classified.id)) continue;
        // Walking up from a child to its parent and down to siblings at step 2 would list the whole feature; stop at parents.
        if (step > 0 && seen.get(item.id)?.via === "parent") continue;
        if (seen.size >= MAX_ITEMS) {
          truncated = true;
          break;
        }
        seen.set(classified.id, { via: classified.kind, distance: step + 1, from: step > 0 ? item.id : undefined });
        next.push(classified.id);
      }
    }
    frontier = next;
  }
  const roots = rootIds
    .map((id) => fetched.get(id))
    .filter((item): item is NonNullable<typeof item> => !!item)
    .map((item) => ({
      id: item.id,
      title: String(item.fields["System.Title"] || ""),
      type: String(item.fields["System.WorkItemType"] || ""),
      state: String(item.fields["System.State"] || ""),
      area: item.fields["System.AreaPath"] ? String(item.fields["System.AreaPath"]) : undefined,
      iteration: item.fields["System.IterationPath"] ? String(item.fields["System.IterationPath"]) : undefined,
      url: workItemUrl(project, item.id),
    }));
  if (!roots.length) throw new Error(`Work item${rootIds.length > 1 ? "s" : ""} ${rootIds.map((id) => `#${id}`).join(", ")} not found.`);
  const impacted: ImpactedItem[] = [];
  for (const [id, info] of seen) {
    if (info.distance === 0) continue;
    const item = fetched.get(id);
    if (!item) continue;
    const stateCategory = states.category(item.fields["System.WorkItemType"], item.fields["System.State"]);
    impacted.push({
      id,
      title: String(item.fields["System.Title"] || ""),
      type: String(item.fields["System.WorkItemType"] || ""),
      state: String(item.fields["System.State"] || ""),
      stateCategory,
      assignedTo: personName(item.fields["System.AssignedTo"]) || undefined,
      area: item.fields["System.AreaPath"] ? String(item.fields["System.AreaPath"]) : undefined,
      iteration: item.fields["System.IterationPath"] ? String(item.fields["System.IterationPath"]) : undefined,
      via: info.via,
      distance: info.distance,
      url: workItemUrl(project, id),
      ...(info.from ? { from: info.from } : {}),
      level: impactLevel({ via: info.via, distance: info.distance, stateCategory }),
    });
  }
  impacted.sort((a, b) => a.distance - b.distance || (b.level ?? 0) - (a.level ?? 0) || a.via.localeCompare(b.via) || a.id - b.id);
  // The stored link identifies the artifact; what the answer and the card get is the page a person can open.
  const artifactList = [...artifacts.values()].map((artifact) => ({
    ...artifact,
    url: artifactWebUrl(project.collectionUri, project.name, artifact.url),
  }));
  return {
    change: String(args.change || "")
      .trim()
      .slice(0, 200),
    roots,
    items: impacted,
    artifacts: artifactList,
    byKind: countByKind(impacted, artifactList),
    risks: assessRisks(roots, impacted, artifactList),
    truncated,
    next: "The card shows the linked items by kind and the risks. In text, explain the two or three risks that matter for this change and what to do first (who to tell, what to re-test, which pull request to check); don't list the items.",
  };
}
