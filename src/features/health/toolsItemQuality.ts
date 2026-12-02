import { getWorkItem, listBacklogLevels, WorkItem, workItemUrl } from "../../platform/ado";
import { htmlToText, POINT_FIELDS, requireId, ToolContext, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { levelOf } from "../../lib/backlogLevels";
import { CHECK_ITEM_QUALITY, QUALITY_TOOLS } from "../oneClick/definitions";
import { askJson, contentLanguageName } from "../oneClick/modelJson";
import {
  checkKey,
  defaultLensId,
  ItemFacts,
  lastCheck,
  lastLensOf,
  parseQuality,
  qualitySystemPrompt,
  qualityUserPrompt,
  TARGET_SCORE,
} from "./itemQuality";
import { loadItemChecks, saveItemCheck } from "./itemQualityStore";
import { availableLenses, findLens, Lens } from "./lenses";

const FIELDS = {
  title: "System.Title",
  description: "System.Description",
  criteria: "Microsoft.VSTS.Common.AcceptanceCriteria",
  repro: "Microsoft.VSTS.TCM.ReproSteps",
} as const;
/** Longer HTML is not offered for fixes: appending to it could hit the field's size limit. */
const MAX_HTML = 60_000;
const LONG = 8000;

const links = (item: WorkItem, rel: string) => (item.relations || []).filter((relation) => relation.rel === rel).length;

export async function checkItemQuality(ctx: ToolContext, id: number, wanted?: string): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const lenses: Lens[] = ctx.lenses?.length ? ctx.lenses : availableLenses({ lenses: [], hidden: [] });
  const [item, levels, checks] = await Promise.all([
    getWorkItem(project, id),
    listBacklogLevels(project).catch(() => []),
    loadItemChecks(project.id),
  ]);
  const type = String(item.fields["System.WorkItemType"] || "");
  const isBug = type.toLowerCase() === "bug";
  const level = levelOf(levels, type)?.kind || "";
  const lens = findLens(lenses, wanted) || lenses.find((entry) => entry.id === defaultLensId(level, isBug, lastLensOf(checks, id), lenses));
  if (!lens) throw new Error("No lens is available. Turn one on in Settings > Health.");
  // Bugs keep their content in the repro steps; they stand in for the description there.
  const descriptionRef = isBug && !item.fields[FIELDS.description] ? FIELDS.repro : FIELDS.description;
  const html = {
    description: String(item.fields[descriptionRef] || ""),
    criteria: String(item.fields[FIELDS.criteria] || ""),
  };
  const facts: ItemFacts = {
    id,
    type,
    state: String(item.fields["System.State"] || ""),
    level,
    text: {
      title: String(item.fields[FIELDS.title] || ""),
      description: htmlToText(html.description, LONG),
      criteria: htmlToText(html.criteria, LONG),
    },
    tags: String(item.fields["System.Tags"] || "") || undefined,
    estimate: POINT_FIELDS.map((name) => item.fields[name]).find((value): value is number => typeof value === "number"),
    parent: Number(item.fields["System.Parent"]) || undefined,
    children: links(item, "System.LinkTypes.Hierarchy-Forward"),
    tests: links(item, "Microsoft.VSTS.Common.TestedBy-Forward"),
    related: links(item, "System.LinkTypes.Related"),
  };
  const { value: answer, calls } = await askJson(
    ctx,
    qualitySystemPrompt(lens, contentLanguageName(ctx)),
    qualityUserPrompt(facts),
    (raw) => parseQuality(raw, lens, facts.text),
  );
  const now = Date.now();
  const key = checkKey(id, lens.id);
  const previous = lastCheck(checks, key, now);
  if (lens.kind !== "quadrant")
    void saveItemCheck(project.id, {
      key,
      at: now,
      percent: answer.percent,
      scores: Object.fromEntries(answer.criteria.map((entry) => [entry.id, entry.na ? -1 : entry.score])),
      by: ctx.userName,
    }).catch(() => undefined);
  // Azure DevOps leaves empty fields out, so a bug without acceptance criteria may simply not have the field.
  const criteriaWritable = !isBug || FIELDS.criteria in item.fields;
  return {
    item: { id, type, title: facts.text.title, state: facts.state, url: workItemUrl(project, id) },
    lens: {
      id: lens.id,
      name: lens.name,
      description: lens.description,
      source: lens.source,
      kind: lens.kind,
      allowNa: !!lens.allowNa,
      criteria: lens.criteria.map((criterion) => ({ id: criterion.id, name: criterion.name, weight: criterion.weight })),
    },
    lenses: lenses.map((entry) => ({ id: entry.id, name: entry.name })),
    ...answer,
    target: TARGET_SCORE,
    previous: previous ? { at: previous.at, percent: previous.percent, scores: previous.scores } : undefined,
    text: facts.text,
    html: {
      description: html.description.length <= MAX_HTML ? html.description : undefined,
      criteria: criteriaWritable && html.criteria.length <= MAX_HTML ? html.criteria : undefined,
    },
    refs: { title: FIELDS.title, description: descriptionRef, criteria: FIELDS.criteria },
    calls,
    brief: answer.summary,
    next: "The check is shown as a card with the radar, the evidence in the item's text and the fixes, which the person applies with approval. In text, say in one sentence what to fix first; don't repeat the card.",
  };
}

export const itemQualityTools: ToolModule = {
  tools: QUALITY_TOOLS,
  label: (name, args) => (name === CHECK_ITEM_QUALITY ? t("toolItemQuality", { id: String(args.id ?? "") }) : undefined),
  async run(ctx, name, args) {
    if (name !== CHECK_ITEM_QUALITY) return undefined;
    return checkItemQuality(ctx, requireId(args.id), typeof args.lens === "string" ? args.lens : undefined);
  },
};
