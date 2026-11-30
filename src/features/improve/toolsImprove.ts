import { getWorkItem, getWorkItemsBatch, listBacklogLevels, WorkItem, workItemUrl } from "../../platform/ado";
import { htmlToText, optionalString, requireId, ToolContext, ToolModule } from "../../assistant/toolkit";
import { LANGUAGES, Language, t } from "../../i18n";
import { childLevel } from "../../lib/backlogLevels";
import { IMPROVE_WORK_ITEM, IMPROVE_TOOLS } from "../oneClick/definitions";
import { askJson } from "../oneClick/modelJson";
import { changeRatio, wordDiff } from "../rewrite/rewrite";
import { improveSystemPrompt, improveUserPrompt, parseImprovement } from "./improve";

const LONG = 20000;
const FIELDS = {
  title: "System.Title",
  description: "System.Description",
  criteria: "Microsoft.VSTS.Common.AcceptanceCriteria",
} as const;

const idOfUrl = (url: string) => Number(url.split("/").pop()) || undefined;

function pickLanguage(ctx: ToolContext, wanted: string | undefined): Language {
  const value = (wanted || "").trim().toLowerCase();
  const match = LANGUAGES.find(
    (language) => language.code === value || language.englishName.toLowerCase() === value || language.name.toLowerCase() === value,
  );
  return match?.code || ctx.contentLanguage || ctx.uiLanguage;
}

export async function improveWorkItem(ctx: ToolContext, id: number, wanted?: string): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const [item, backlog] = await Promise.all([getWorkItem(project, id), listBacklogLevels(project).catch(() => [])]);
  const type = String(item.fields["System.WorkItemType"] || "");
  const relations = item.relations || [];
  const parentId = relations
    .filter((relation) => relation.rel === "System.LinkTypes.Hierarchy-Reverse")
    .map((relation) => idOfUrl(relation.url))
    .find((value): value is number => !!value);
  const childIds = relations
    .filter((relation) => relation.rel === "System.LinkTypes.Hierarchy-Forward")
    .map((relation) => idOfUrl(relation.url))
    .filter((value): value is number => !!value);
  const [parent, children] = await Promise.all([
    parentId ? getWorkItem(project, parentId).catch(() => undefined) : Promise.resolve(undefined),
    childIds.length
      ? getWorkItemsBatch(project, childIds.slice(0, 40), ["System.Title", "System.WorkItemType", "System.State"]).catch(
          () => [] as WorkItem[],
        )
      : Promise.resolve([] as WorkItem[]),
  ]);
  const childType = childLevel(backlog, type)?.types[0] || "Task";
  const current = {
    title: String(item.fields[FIELDS.title] || ""),
    description: htmlToText(item.fields[FIELDS.description], LONG),
    criteria: htmlToText(item.fields[FIELDS.criteria], LONG),
  };
  const language = pickLanguage(ctx, wanted);
  const languageName = LANGUAGES.find((entry) => entry.code === language)?.englishName || "English";
  const childTitles = children.map((child) => String(child.fields["System.Title"] || ""));
  const { value: improvement, calls } = await askJson(
    ctx,
    improveSystemPrompt({ type, childType, parentType: parent ? String(parent.fields["System.WorkItemType"] || "") : "" }, languageName),
    improveUserPrompt({
      type,
      ...current,
      ...(parent
        ? {
            parent: {
              type: String(parent.fields["System.WorkItemType"] || ""),
              title: String(parent.fields["System.Title"] || ""),
              description: htmlToText(parent.fields["System.Description"], 4000),
              criteria: htmlToText(parent.fields[FIELDS.criteria], 3000),
            },
          }
        : {}),
      children: children.map((child) => ({
        id: child.id,
        type: String(child.fields["System.WorkItemType"] || ""),
        title: String(child.fields["System.Title"] || ""),
        state: String(child.fields["System.State"] || ""),
      })),
      childType,
    }),
    (raw) => parseImprovement(raw, childTitles),
  );
  const rewrites = (Object.keys(FIELDS) as (keyof typeof FIELDS)[])
    .map((key) => ({ key, result: improvement[key] }))
    .filter(({ key, result }) => result.text && result.text.trim() !== current[key].trim())
    .map(({ key, result }) => {
      const before = current[key];
      const after = result.text || "";
      const diff = wordDiff(before, after);
      return { field: FIELDS[key], before, after, diff, changed: Math.round(changeRatio(diff) * 100) };
    });
  const changed = rewrites.length;
  return {
    workItemId: id,
    title: current.title,
    type,
    url: workItemUrl(project, id),
    intent: t("improveIntent", { language: LANGUAGES.find((entry) => entry.code === language)?.name || languageName }),
    language,
    rewrites,
    issues: [],
    verdicts: Object.fromEntries(
      (Object.keys(FIELDS) as (keyof typeof FIELDS)[]).map((key) => [
        FIELDS[key],
        { verdict: improvement[key].verdict, reason: improvement[key].reason },
      ]),
    ),
    inferred: improvement.inferred,
    fromContext: improvement.fromContext,
    missing: improvement.missing,
    childType,
    area: String(item.fields["System.AreaPath"] || ""),
    iteration: String(item.fields["System.IterationPath"] || ""),
    calls,
    brief: changed
      ? [improvement.title, improvement.description, improvement.criteria]
          .filter((result) => result.verdict !== "good")
          .map((result) => result.reason)
          .join(" ")
      : t("improveAllGood"),
    next: "The improvement is shown as a card with the differences marked; the person applies the fields and creates the missing items with approval. In text, say in one sentence what changed; don't repeat the text.",
  };
}

export const improveTools: ToolModule = {
  tools: IMPROVE_TOOLS,
  label(name, args) {
    return name === IMPROVE_WORK_ITEM ? t("toolImprove", { id: String(args.id ?? "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== IMPROVE_WORK_ITEM) return undefined;
    return improveWorkItem(ctx, requireId(args.id), optionalString(args.language));
  },
};
