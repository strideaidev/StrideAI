import { getWorkItem, listBacklogLevels, workItemUrl } from "../../platform/ado";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { requireId, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { cleanOutline, MAX_OUTLINE_LINES, outlineLevels } from "./outline";

export const DRAFT_BREAKDOWN = "draft_breakdown";

const TOOLS: ToolDefinition[] = [
  defineTool(
    DRAFT_BREAKDOWN,
    `Break an existing work item down: show its new child items (and their children, when the user asks for more depth) as an outline the user edits and creates with one approval. Read the item first with get_work_item so you don't repeat children it already has. List the items in outline order, each parent before its own children; the work item type sets the level, so direct children use a type from the backlog level right below the item. Give each a short title, a description and, for backlog items such as stories, acceptance criteria. Up to ${MAX_OUTLINE_LINES} items. The outline is shown as a card, so don't list the items in text and don't call create_work_items yourself.`,
    {
      id: { type: "integer", description: "The work item being broken down" },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            type: { type: "string", description: "Work item type; it decides the level" },
            title: { type: "string" },
            description: { type: "string", description: "Markdown" },
            acceptanceCriteria: { type: "string", description: "Markdown, one criterion per line" },
          },
          required: ["type", "title"],
        },
      },
    },
    ["id", "items"],
  ),
];

const pathText = (value: unknown) => (typeof value === "string" ? value : undefined);

export const breakdownTools: ToolModule = {
  tools: TOOLS,
  label(name, args) {
    if (name !== DRAFT_BREAKDOWN) return undefined;
    return t("toolBreakdown", { id: String(args.id ?? ""), count: Array.isArray(args.items) ? args.items.length : 0 });
  },
  async run(ctx, name, args) {
    if (name !== DRAFT_BREAKDOWN) return undefined;
    const id = requireId(args.id);
    const [item, backlog] = await Promise.all([getWorkItem(ctx.project, id), listBacklogLevels(ctx.project).catch(() => [])]);
    const type = String(item.fields["System.WorkItemType"] || "");
    const levels = outlineLevels(backlog, type);
    if (!levels)
      return {
        error: backlog.some((level) => level.types.some((name) => name.toLowerCase() === type.toLowerCase()))
          ? `#${id} is a ${type} on the bottom backlog level, which has no child items. Offer to split it into sibling items instead.`
          : `#${id} is a ${type}, which isn't on a backlog level, so there is no level below it. Propose the items with create_work_items instead.`,
      };
    const { lines, issues } = cleanOutline(args.items, levels);
    if (!lines.length) return { error: "The outline has no items with a title." };
    return {
      root: {
        id,
        type,
        title: String(item.fields["System.Title"] || ""),
        area: pathText(item.fields["System.AreaPath"]),
        iteration: pathText(item.fields["System.IterationPath"]),
        url: workItemUrl(ctx.project, id),
      },
      levels,
      lines,
      issues,
      count: lines.length,
      next: "The outline is shown as a card the user edits (Tab and Shift+Tab move an item between backlog levels) and creates with one approval. In text, say in a sentence or two what you were unsure about and offer to adjust; don't repeat the items.",
    };
  },
};
