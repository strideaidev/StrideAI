import { addWorkItemComment, addWorkItemRelation, uploadAttachment, workItemUrl } from "../../platform/ado";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { requireId, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { cleanWireframe, COMPONENT_TYPES, layoutScreen, MAX_SCREENS, REGION_TYPES, toSvg } from "./wireframe";

export const DRAFT_WIREFRAME = "draft_wireframe";
export const ATTACH_WIREFRAME = "attach_wireframe";

const component = {
  type: "object",
  properties: {
    type: { type: "string", enum: [...COMPONENT_TYPES] },
    label: { type: "string" },
    items: { type: "array", items: { type: "string" }, description: "Options, tabs, list rows, or several button labels." },
    columns: { type: "array", items: { type: "string" }, description: "Table columns." },
    rows: { type: "integer", description: "Rows to draw in a table or list." },
    primary: { type: "boolean", description: "The main button of the screen." },
    note: { type: "string", description: "A numbered callout explaining this element, for example which story it comes from." },
    span: { type: "integer", minimum: 1, maximum: 12, description: "Width in twelfths of the row; leave out for the full row." },
  },
  required: ["type"],
};

const TOOLS: ToolDefinition[] = [
  defineTool(
    DRAFT_WIREFRAME,
    `Draws low-fidelity wireframes (grey boxes, no colours or branding) from a story, a feature, or a description, as a screen spec: up to ${MAX_SCREENS} screens, each with regions (header, nav, sidebar, content, footer) made of components. Read the work items first and draw only what they ask for; put inferred elements in a note. The card renders the screens, so don't describe each element in text.`,
    {
      title: { type: "string" },
      screens: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", description: "Short id such as 'list' or 'detail'." },
            name: { type: "string" },
            size: { type: "string", enum: ["phone", "tablet", "desktop"] },
            regions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  type: { type: "string", enum: [...REGION_TYPES] },
                  components: { type: "array", items: component },
                },
                required: ["type", "components"],
              },
            },
            next: { type: "array", items: { type: "string" }, description: "Ids of the screens this one leads to." },
          },
          required: ["id", "name", "regions"],
        },
      },
      workItemIds: { type: "array", items: { type: "integer" }, description: "Work items the wireframe was drawn from." },
    },
    ["title", "screens"],
  ),
  defineTool(
    ATTACH_WIREFRAME,
    "Attaches a wireframe screen (SVG) to a work item and mentions it in a comment. The user must approve it; the card offers this after drafting.",
    {
      workItemId: { type: "integer" },
      name: { type: "string", description: "File name without extension." },
      svg: { type: "string", description: "The SVG file content from the wireframe card." },
      comment: { type: "string", description: "Optional comment text." },
    },
    ["workItemId", "name", "svg"],
  ),
];

export const wireframeTools: ToolModule = {
  tools: TOOLS,
  writeTools: { [ATTACH_WIREFRAME]: "workItemsUpdated" },
  label(name, args) {
    if (name === DRAFT_WIREFRAME) return t("toolDraftWireframe", { count: Array.isArray(args.screens) ? args.screens.length : 0 });
    if (name === ATTACH_WIREFRAME) return t("toolAttachWireframe", { id: String(args.workItemId || "") });
    return undefined;
  },
  async run(ctx, name, args) {
    if (name === DRAFT_WIREFRAME) {
      const { wireframe, issues } = cleanWireframe(args);
      if (!wireframe) return { error: issues.join(" ") };
      const ids = (Array.isArray(args.workItemIds) ? args.workItemIds : [])
        .map(Number)
        .filter((id) => Number.isSafeInteger(id) && id > 0)
        .slice(0, 20);
      return {
        title: wireframe.title,
        screens: wireframe.screens.map((screen) => {
          const drawing = layoutScreen(screen);
          return { ...screen, width: drawing.width, height: drawing.height, notes: drawing.notes, svg: toSvg(screen, drawing) };
        }),
        issues,
        workItems: ids.map((id) => ({ id, url: workItemUrl(ctx.project, id) })),
        next: "The screens are drawn on a card with download and attach buttons. In text, say what you assumed and offer changes; don't list the elements.",
      };
    }
    if (name === ATTACH_WIREFRAME) {
      const id = requireId(args.workItemId);
      const svg = String(args.svg || "");
      if (!/^\s*<svg[\s>]/.test(svg) || /<script|javascript:|on\w+=/i.test(svg)) throw new Error("The file is not a plain SVG drawing.");
      const base =
        String(args.name || "wireframe")
          .replace(/[\\/:*?"<>|]/g, "-")
          .slice(0, 80) || "wireframe";
      const upload = await uploadAttachment(ctx.project, `${base}.svg`, new Blob([svg], { type: "image/svg+xml" }));
      await addWorkItemRelation(ctx.project, id, "AttachedFile", upload.url, { comment: "Wireframe drawn with StrideAI" });
      const comment = String(args.comment || "").trim();
      if (comment) await addWorkItemComment(ctx.project, id, `${comment}\n\nWireframe: [${base}.svg](${upload.url})`);
      return { workItemId: id, url: workItemUrl(ctx.project, id), attached: `${base}.svg`, commentPosted: !!comment };
    }
    return undefined;
  },
};
