// Reads where a work item's change went: its linked pull requests, the builds linked to it (or, when none is, the
// run on the target branch after the merge proven to hold the merge commit), each build's deployment stages, and linked classic releases. For a
// Feature or Epic, the same for the Stories and Bugs below it. Only reads; no AI is involved.
import { AgentContext, requireId, stateCategories, ToolArgs } from "../../assistant/toolkit";
import { getBugType, getWorkItem, getWorkItemsMany, getWorkItemsWithRelations, WorkItem } from "../../platform/ado";
import { descendantIds } from "../detailsBox/loadRollup";
import { environmentColumns, VerdictPart } from "./delivered";
import { DeliveredItem as ReadItem, readDeliveries } from "./readDeliveries";

export type DeliveredItem = Omit<ReadItem, "deployments">;

export const MAX_DELIVERY_ITEMS = 40;

const text = (value: unknown) => String(value ?? "");

export interface DeliveryResult {
  root: { id: number; title: string; type: string };
  /** The item itself, or the Stories and Bugs below a Feature or Epic. */
  items: DeliveredItem[];
  environments: string[];
  truncated?: number;
  /** Some pull requests, builds or releases couldn't be read with this person's access. */
  partial?: boolean;
  generated: string;
  summary: string;
}

export async function getDelivery(ctx: AgentContext, args: ToolArgs): Promise<DeliveryResult> {
  const project = ctx.project;
  const id = requireId(args.id ?? args.workItemId);
  const root = await getWorkItem(project, id);
  const rootType = text(root.fields["System.WorkItemType"]);

  // A Feature or Epic is delivered through the Stories and Bugs below it; anything else through itself.
  let items: WorkItem[] = [root];
  let truncated: number | undefined;
  if ((root.relations || []).some((relation) => relation.rel === "System.LinkTypes.Hierarchy-Forward")) {
    const [states, bugType, below] = await Promise.all([
      stateCategories(project),
      getBugType(project),
      descendantIds(project, id).catch(() => [] as number[]),
    ]);
    const wanted = new Set([...states.requirementTypes, ...(bugType ? [bugType] : [])].map((type) => type.toLowerCase()));
    const summaries = below.length
      ? await getWorkItemsMany(project, below, ["System.Id", "System.WorkItemType", "System.State"]).catch(() => [])
      : [];
    const delivering = summaries.filter((item) => wanted.has(text(item.fields["System.WorkItemType"]).toLowerCase()));
    if (delivering.length && !wanted.has(rootType.toLowerCase())) {
      truncated = delivering.length > MAX_DELIVERY_ITEMS ? delivering.length - MAX_DELIVERY_ITEMS : undefined;
      items = await getWorkItemsWithRelations(
        project,
        delivering.slice(0, MAX_DELIVERY_ITEMS).map((item) => item.id),
      );
    }
  }

  const read = await readDeliveries(project, items);
  const partial = read.partial;
  // The track's per-deployment list isn't part of the card's answer.
  const delivered = read.items.map(({ deployments: _deployments, ...item }) => item);

  const environments = environmentColumns(delivered);
  const reached = (name: string) =>
    delivered.filter((item) => item.reach.some((entry) => entry.name.toLowerCase() === name.toLowerCase() && entry.result === "succeeded"))
      .length;
  const summary =
    delivered.length === 1
      ? `#${delivered[0].id}: ${describe(delivered[0].verdict)}`
      : `${delivered.length} items below #${id}. ${environments.map((name) => `${name}: ${reached(name)} of ${delivered.length} reached`).join("; ") || "No environment reached yet"}. Merged: ${delivered.filter((item) => item.pullRequests.some((pr) => pr.status === "completed")).length}, in review: ${delivered.filter((item) => item.pullRequests.some((pr) => pr.status === "active")).length}.`;
  return {
    root: { id: root.id, title: text(root.fields["System.Title"]), type: rootType },
    items: delivered,
    environments,
    ...(truncated ? { truncated } : {}),
    ...(partial ? { partial } : {}),
    generated: new Date().toISOString(),
    summary,
  };
}

/** The verdict in English for the model; the card words it in the person's language. */
export function describe(parts: readonly VerdictPart[]): string {
  return parts
    .map((part) => {
      switch (part.key) {
        case "nothingLinked":
          return "no pull request, build or release is linked yet";
        case "inReview":
          return `${part.count} pull request(s) in review since ${part.since.slice(0, 10)}`;
        case "abandoned":
          return "its pull requests were abandoned";
        case "merged":
          return `merged to ${part.branch} on ${part.at.slice(0, 10)}`;
        case "notBuilt":
          return "no build has run with it yet";
        case "built":
          return `built on ${part.at.slice(0, 10)}`;
        case "buildFailed":
          return `its build failed on ${part.at.slice(0, 10)}`;
        case "inEnvironment":
          return `in ${part.name} since ${part.at.slice(0, 10)}`;
        case "failedIn":
          return `deployment to ${part.name} failed${part.at ? ` on ${part.at.slice(0, 10)}` : ""}`;
        case "notYetIn":
          return `not yet in ${part.name}`;
      }
    })
    .join(", ");
}
