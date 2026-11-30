// What the model sees of wireframes (tool definitions, labels, the shapes it may draw) loads with the page; drawing and
// attaching load the first time a wireframe tool runs.
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import type { ToolArgs, ToolModule } from "../../assistant/toolkit";
import { lazyToolModule } from "../../assistant/lazyModule";
import { t } from "../../i18n";

export const COMPONENT_TYPES = [
  "heading",
  "text",
  "button",
  "input",
  "textarea",
  "select",
  "checkbox",
  "radio",
  "toggle",
  "search",
  "table",
  "list",
  "card",
  "image",
  "tabs",
  "badge",
  "link",
  "divider",
  "avatar",
  "chart",
] as const;
export type ComponentType = (typeof COMPONENT_TYPES)[number];

export const REGION_TYPES = ["header", "nav", "sidebar", "content", "footer"] as const;
export type RegionType = (typeof REGION_TYPES)[number];

export const MAX_SCREENS = 6;

export const DRAFT_WIREFRAME = "draft_wireframe";
export const ATTACH_WIREFRAME = "attach_wireframe";

export const component = {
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

export const TOOLS: ToolDefinition[] = [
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

export function wireframeToolLabel(name: string, args: ToolArgs): string | undefined {
  if (name === DRAFT_WIREFRAME) return t("toolDraftWireframe", { count: Array.isArray(args.screens) ? args.screens.length : 0 });
  if (name === ATTACH_WIREFRAME) return t("toolAttachWireframe", { id: String(args.workItemId || "") });
  return undefined;
}

export const wireframeTools: ToolModule = lazyToolModule(
  { tools: TOOLS, writeTools: { [ATTACH_WIREFRAME]: "workItemsUpdated" }, label: wireframeToolLabel },
  async () => (await import(/* webpackChunkName: "wireframe-tools" */ "./toolsWireframe")).wireframeTools,
);
