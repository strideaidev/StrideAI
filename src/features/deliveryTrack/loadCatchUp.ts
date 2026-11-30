// Reads what Catch me up shows: the item's newest updates, comments, linked pull requests and builds, and the items
// below it that changed, all after the person's last look. Only reads; no AI is involved in what it finds.
import { AgentContext, requireId, ToolArgs } from "../../assistant/toolkit";
import { mapLimit } from "../../lib/async";
import {
  getBuild,
  getFieldDefinitions,
  getPullRequest,
  getWorkItem,
  getWorkItemComments,
  getWorkItemsMany,
  getWorkItemUpdates,
} from "../../platform/ado";
import { descendantIds } from "../detailsBox/loadRollup";
import { artifactIds } from "./track";
import { changesSince, DEFAULT_WINDOW, FieldChange, LinkChange, lastLook, valueText, visitOf } from "./catchUp";

const MAX_LINKED = 10;
const MAX_CHILDREN = 20;

export interface CatchUpResult {
  id: number;
  title: string;
  type: string;
  since: string;
  /** visit: since the person's last look in this browser; asked: a date given in the chat; week: no earlier visit. */
  from: "visit" | "asked" | "week";
  fields: (FieldChange & { name: string })[];
  links: LinkChange[];
  comments: { by: string; at: string; text: string }[];
  pullRequests: { id: number; title: string; repository: string; event: "opened" | "completed" | "abandoned"; at: string }[];
  builds: { id: number; number: string; pipeline: string; result: string; at: string }[];
  children: { id: number; title: string; type: string; state: string; by: string; at: string }[];
  people: string[];
  total: number;
  summary: string;
}

const after = (value: unknown, since: number) => {
  const at = Date.parse(String(value || ""));
  return Number.isFinite(at) && at > since;
};

/** A date the chat gave ("2026-11-28" or a full time), or undefined. */
function askedSince(value: unknown, now: number): number | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const days = /^(\d{1,3})\s*d(ays?)?$/i.exec(value.trim());
  if (days) return now - Number(days[1]) * 86_400_000;
  const at = Date.parse(value.trim());
  return Number.isFinite(at) && at < now ? at : undefined;
}

export async function catchUp(ctx: AgentContext, args: ToolArgs): Promise<CatchUpResult> {
  if (ctx.features && ctx.features.deliveryTrack === false)
    throw new Error("Catch me up is turned off for this project in Settings > Features.");
  const project = ctx.project;
  const id = requireId(args.id ?? args.workItemId);
  const now = Date.now();
  const asked = askedSince(args.since, now);
  const seen = asked === undefined ? lastLook(visitOf(project.id, ctx.userId, id), now) : undefined;
  const since = asked ?? seen ?? now - DEFAULT_WINDOW;
  const from: CatchUpResult["from"] = asked !== undefined ? "asked" : seen !== undefined ? "visit" : "week";

  const root = await getWorkItem(project, id);
  const hasChildren = (root.relations || []).some((relation) => relation.rel === "System.LinkTypes.Hierarchy-Forward");
  const linked = artifactIds(root.relations);
  const [updates, comments, definitions, childIds] = await Promise.all([
    getWorkItemUpdates(project, id, Math.max(0, (root.rev || 0) - 200)),
    getWorkItemComments(project, id, 50).catch(() => []),
    getFieldDefinitions(project).catch(() => new Map<string, { name: string }>()),
    hasChildren ? descendantIds(project, id).catch(() => [] as number[]) : Promise.resolve([] as number[]),
  ]);
  const history = changesSince(updates, since);

  const pullRequests: CatchUpResult["pullRequests"] = [];
  await mapLimit(linked.pullRequests.slice(-MAX_LINKED), 5, async (prId) => {
    const pr = await getPullRequest(project, prId).catch(() => undefined);
    if (!pr) return;
    const base = { id: prId, title: pr.title, repository: pr.repository?.name || "" };
    if ((pr.status === "completed" || pr.status === "abandoned") && after(pr.closedDate, since))
      pullRequests.push({ ...base, event: pr.status, at: String(pr.closedDate) });
    else if (after(pr.creationDate, since)) pullRequests.push({ ...base, event: "opened", at: String(pr.creationDate) });
  });
  const builds: CatchUpResult["builds"] = [];
  await mapLimit(linked.builds.slice(-MAX_LINKED), 5, async (buildId) => {
    const build = await getBuild(project, buildId).catch(() => undefined);
    if (!build || !after(build.finishTime, since)) return;
    builds.push({
      id: buildId,
      number: build.buildNumber,
      pipeline: build.definition?.name || "",
      result: build.result || build.status || "",
      at: String(build.finishTime),
    });
  });
  const children = childIds.length
    ? (
        await getWorkItemsMany(project, childIds.slice(0, 200), [
          "System.Id",
          "System.Title",
          "System.WorkItemType",
          "System.State",
          "System.ChangedDate",
          "System.ChangedBy",
        ]).catch(() => [])
      )
        .filter((item) => after(item.fields["System.ChangedDate"], since))
        .sort((a, b) => String(b.fields["System.ChangedDate"]).localeCompare(String(a.fields["System.ChangedDate"])))
        .slice(0, MAX_CHILDREN)
        .map((item) => ({
          id: item.id,
          title: String(item.fields["System.Title"] || ""),
          type: String(item.fields["System.WorkItemType"] || ""),
          state: String(item.fields["System.State"] || ""),
          by: valueText(item.fields["System.ChangedBy"]),
          at: String(item.fields["System.ChangedDate"]),
        }))
    : [];
  const newComments = comments
    .filter((comment) => after(comment.createdDate, since))
    .map((comment) => ({ by: comment.createdBy, at: comment.createdDate, text: valueText(comment.text, 400) }));

  const fields = history.fields.map((change) => ({ ...change, name: definitions.get(change.field.toLowerCase())?.name || change.field }));
  const byTime = <T extends { at: string }>(list: T[]) => list.sort((a, b) => b.at.localeCompare(a.at));
  const total = fields.length + history.links.length + newComments.length + pullRequests.length + builds.length + children.length;
  const people = [...new Set([...history.people, ...newComments.map((comment) => comment.by).filter(Boolean)])];
  const sinceText = new Date(since).toISOString();
  const summary = total
    ? [
        `Changes on #${id} since ${sinceText} (${from === "visit" ? "the person's last look" : from === "asked" ? "the date asked" : "the last 7 days"}):`,
        fields.length ? `fields ${fields.map((change) => `${change.name}: "${change.from}" → "${change.to}"`).join("; ")}` : "",
        history.links.length ? `${history.links.length} link changes` : "",
        newComments.length ? `${newComments.length} new comments` : "",
        pullRequests.length ? `pull requests ${pullRequests.map((pr) => `${pr.id} ${pr.event}`).join(", ")}` : "",
        builds.length ? `builds ${builds.map((build) => `${build.number} ${build.result}`).join(", ")}` : "",
        children.length ? `${children.length} items below changed` : "",
        people.length ? `by ${people.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join(" ")
    : `Nothing changed on #${id} since ${sinceText}.`;
  return {
    id,
    title: String(root.fields["System.Title"] || ""),
    type: String(root.fields["System.WorkItemType"] || ""),
    since: sinceText,
    from,
    fields: byTime(fields),
    links: byTime(history.links),
    comments: byTime(newComments),
    pullRequests: byTime(pullRequests),
    builds: byTime(builds),
    children,
    people,
    total,
    summary,
  };
}
