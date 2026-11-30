import {
  AdoProject,
  getWorkItem,
  getWorkItemComments,
  getWorkItemsBatch,
  getWorkItemsMany,
  getWorkItemTypeFields,
  listBacklogLevels,
  queryIds,
  WorkItem,
  workItemUrl,
} from "../../platform/ado";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { htmlToText, requireId, ToolContext, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { levelOf } from "../../lib/backlogLevels";
import { POINT_FIELDS } from "../../lib/rollup";
import { askJson, contentLanguageName } from "../oneClick/modelJson";
import {
  DEFAULT_SPLIT_FROM,
  estimateSystemPrompt,
  estimateUserPrompt,
  isAutomatedComment,
  parseEstimate,
  PoolStory,
  poolWiql,
  rankPool,
  scaleFromHistory,
  selectExamples,
  siblingsWiql,
  StoryContext,
} from "./estimate";

export const SUGGEST_ESTIMATE = "suggest_estimate";

const POOL_MAX = 500;
const WINDOW_DAYS = 365;
const CHILDREN_MAX = 15;
const LONG = 20000;
const DEPENDENCY_LINKS = new Set([
  "System.LinkTypes.Dependency-Forward",
  "System.LinkTypes.Dependency-Reverse",
  "System.LinkTypes.Related",
]);

const TOOLS: ToolDefinition[] = [
  defineTool(
    SUGGEST_ESTIMATE,
    "Suggest a story point value for one backlog item, sized against the team's own past estimates (the closest stories, the ones under the same parent, and one per scale value), with complexity, effort, uncertainty, the stories it was compared with, open questions and a split when it is too big. The item's current value is not used. The result is a card where the person picks the value and applies it, so don't call update_work_item for it and don't repeat the card in text.",
    { id: { type: "integer", description: "The backlog item to estimate" } },
    ["id"],
  ),
];

const tagsOf = (item: WorkItem) =>
  String(item.fields["System.Tags"] || "")
    .split(";")
    .map((tag) => tag.trim())
    .filter(Boolean);
const idOfUrl = (url: string) => Number(url.split("/").pop()) || undefined;
const textOf = (item: WorkItem, field: string) => htmlToText(item.fields[field], LONG);
const hoursOf = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/** The field the item's estimate lives in: the one an admin mapped as job size, otherwise Story Points, Effort or Size. */
async function pointsField(ctx: ToolContext, type: string): Promise<{ ref: string; name: string } | undefined> {
  const fields = await getWorkItemTypeFields(ctx.project, type).catch(() => []);
  const wanted = [ctx.fields?.jobSize, ...POINT_FIELDS].filter((ref): ref is string => !!ref);
  for (const ref of wanted) {
    const field = fields.find((candidate) => candidate.referenceName.toLowerCase() === ref.toLowerCase());
    if (field) return { ref: field.referenceName, name: field.name };
  }
  return undefined;
}

async function readPool(project: AdoProject, wiql: string, top: number, types: string[], field: string): Promise<PoolStory[]> {
  const ids = (await queryIds(project, wiql, top)).slice(0, top);
  const items = ids.length
    ? await getWorkItemsMany(project, ids, [
        "System.Title",
        "System.Description",
        "Microsoft.VSTS.Common.AcceptanceCriteria",
        "System.AreaPath",
        "System.Tags",
        "System.Parent",
        "System.WorkItemType",
        field,
      ])
    : [];
  const wanted = new Set(types.map((type) => type.toLowerCase()));
  return items
    .filter((item) => wanted.has(String(item.fields["System.WorkItemType"] || "").toLowerCase()) && Number(item.fields[field]) > 0)
    .map((item) => ({
      id: item.id,
      title: String(item.fields["System.Title"] || ""),
      description: htmlToText(item.fields["System.Description"], 2000),
      criteria: htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 2000),
      points: Number(item.fields[field]),
      areaPath: String(item.fields["System.AreaPath"] || ""),
      parentId: Number(item.fields["System.Parent"]) || undefined,
      tags: tagsOf(item),
    }));
}

/** The item with what surrounds it; a read that failed is kept apart from an empty one, so the estimate can say so. */
async function readStory(project: AdoProject, item: WorkItem): Promise<StoryContext & { parentId?: number }> {
  const relations = item.relations || [];
  const parentId = relations
    .filter((relation) => relation.rel === "System.LinkTypes.Hierarchy-Reverse")
    .map((relation) => idOfUrl(relation.url))
    .find((id): id is number => !!id);
  const childIds = relations
    .filter((relation) => relation.rel === "System.LinkTypes.Hierarchy-Forward")
    .map((relation) => idOfUrl(relation.url))
    .filter((id): id is number => !!id);
  const asked = childIds.slice(0, CHILDREN_MAX);
  const [parent, children, comments] = await Promise.all([
    parentId ? getWorkItem(project, parentId).catch(() => null) : Promise.resolve(undefined),
    asked.length
      ? getWorkItemsBatch(project, asked, [
          "System.Title",
          "Microsoft.VSTS.Scheduling.OriginalEstimate",
          "Microsoft.VSTS.Scheduling.RemainingWork",
        ]).catch(() => null)
      : Promise.resolve([] as WorkItem[]),
    getWorkItemComments(project, item.id, 30).catch(() => null),
  ]);
  const people: string[] = [];
  let automated = 0;
  for (const comment of comments || []) {
    const plain = htmlToText(comment.text.replace(/<img\b[^>]*>/gi, " [image] "), 2000);
    if (!plain) continue;
    if (isAutomatedComment(plain)) automated++;
    else if (people.length < 10) people.push(plain);
  }
  const read = children || [];
  const gaps: NonNullable<StoryContext["gaps"]> = {};
  if (parentId && parent === null) gaps.parent = parentId;
  if (childIds.length > read.length)
    gaps.children = { total: childIds.length, unread: children ? asked.length - read.length : asked.length };
  if (comments === null) gaps.comments = true;
  return {
    id: item.id,
    type: String(item.fields["System.WorkItemType"] || ""),
    title: String(item.fields["System.Title"] || ""),
    description: textOf(item, "System.Description"),
    criteria: textOf(item, "Microsoft.VSTS.Common.AcceptanceCriteria"),
    ...(parent
      ? {
          parent: {
            id: parent.id,
            type: String(parent.fields["System.WorkItemType"] || ""),
            title: String(parent.fields["System.Title"] || ""),
            description: textOf(parent, "System.Description"),
          },
        }
      : {}),
    children: read.map((child) => ({
      title: String(child.fields["System.Title"] || ""),
      originalHours: hoursOf(child.fields["Microsoft.VSTS.Scheduling.OriginalEstimate"]),
      remainingHours: hoursOf(child.fields["Microsoft.VSTS.Scheduling.RemainingWork"]),
    })),
    comments: people,
    commentTotal: comments?.length,
    automatedComments: automated,
    ...(Object.keys(gaps).length ? { gaps } : {}),
    dependencies: relations.filter((relation) => DEPENDENCY_LINKS.has(relation.rel)).length,
    testCases: relations.filter((relation) => relation.rel === "Microsoft.VSTS.Common.TestedBy-Forward").length,
    attachments: relations.filter((relation) => relation.rel === "AttachedFile").length,
    parentId,
  };
}

export async function suggestEstimate(ctx: ToolContext, id: number): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const [item, backlog] = await Promise.all([getWorkItem(project, id), listBacklogLevels(project).catch(() => [])]);
  const type = String(item.fields["System.WorkItemType"] || "");
  const level = levelOf(backlog, type);
  if (level && level.kind !== "requirement")
    return { error: `#${id} is a ${type}; estimates are for backlog items such as stories. Estimate its stories instead.` };
  const field = await pointsField(ctx, type);
  if (!field) return { error: `${type} has no Story Points, Effort or Size field in this project, so there is nothing to estimate into.` };
  const types = level?.types.length ? level.types : [type];
  const notes: string[] = [];
  const story = await readStory(project, item);
  if (story.gaps?.parent) notes.push(t("estimateNoteParent", { id: String(story.gaps.parent) }));
  if (story.gaps?.children?.unread) notes.push(t("estimateNoteChildren", { count: story.gaps.children.unread }));
  if (story.gaps?.comments) notes.push(t("estimateNoteComments"));
  const [siblings, pool] = await Promise.all([
    story.parentId
      ? readPool(project, siblingsWiql(types, field.ref, story.parentId, id), 50, types, field.ref).catch(() => {
          notes.push(t("estimateNoteSiblings"));
          return [] as PoolStory[];
        })
      : Promise.resolve([] as PoolStory[]),
    readPool(project, poolWiql(types, field.ref, WINDOW_DAYS, id), POOL_MAX, types, field.ref).catch(() => {
      notes.push(t("estimateNotePool"));
      return [] as PoolStory[];
    }),
  ]);
  const scale = scaleFromHistory([...pool, ...siblings].map((past) => past.points));
  const splitFrom = scale.includes(DEFAULT_SPLIT_FROM) ? DEFAULT_SPLIT_FROM : scale[scale.length - 1];
  const target = {
    id,
    title: story.title,
    description: story.description,
    criteria: story.criteria,
    areaPath: String(item.fields["System.AreaPath"] || ""),
    parentId: story.parentId,
    tags: tagsOf(item),
  };
  const ranked = rankPool(target, pool);
  const { examples, fewHistory } = selectExamples({ ranked, siblings: siblings.filter((past) => past.id !== id), scale, targetId: id });
  const { value: suggestion, calls } = await askJson(
    ctx,
    estimateSystemPrompt(contentLanguageName(ctx)),
    estimateUserPrompt({ story, examples, scale, splitFrom, fewHistory }),
    (raw) =>
      parseEstimate(raw, {
        scale,
        examples: examples.map((example) => ({ id: example.story.id, points: example.story.points })),
        splitFrom,
        fewHistory,
      }),
  );
  const current = Number(item.fields[field.ref]);
  return {
    item: {
      id,
      type,
      title: story.title,
      url: workItemUrl(project, id),
      area: target.areaPath,
      iteration: String(item.fields["System.IterationPath"] || ""),
      ...(story.parentId ? { parentId: story.parentId } : {}),
    },
    field,
    ...(Number.isFinite(current) && current > 0 ? { current } : {}),
    scale,
    splitFrom,
    suggestion,
    examples: examples.map((example) => ({
      id: example.story.id,
      title: example.story.title,
      points: example.story.points,
      source: example.source,
      url: workItemUrl(project, example.story.id),
    })),
    context: {
      ...(story.parent ? { parent: { id: story.parent.id, type: story.parent.type, title: story.parent.title } } : {}),
      siblings: siblings.length,
      criteria: story.criteria.split("\n").filter((line) => line.replace(/^[-•*\d.)\s]+/, "").trim()).length,
      children: story.children.length,
      testCases: story.testCases,
      dependencies: story.dependencies,
      pool: pool.length,
    },
    fewHistory,
    notes,
    calls,
    brief: suggestion.summary,
    next: "The estimate is shown as a card where the person picks a value and applies it. In text, say in one sentence what the value rests on; don't repeat the card.",
  };
}

export const estimateTools: ToolModule = {
  tools: TOOLS,
  label(name, args) {
    return name === SUGGEST_ESTIMATE ? t("toolEstimate", { id: String(args.id ?? "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== SUGGEST_ESTIMATE) return undefined;
    return suggestEstimate(ctx, requireId(args.id));
  },
};
