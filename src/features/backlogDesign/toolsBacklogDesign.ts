// The tools of Backlog design:
// - design_backlog reads the attached document and designs the backlog with the passes; the draft is kept in this
//   browser and the chat gets a short summary and a card that opens the designer.
// - create_backlog creates (or updates) what the person kept in the designer, after one approval and a pre-check.
// - recycle_backlog_items undoes a creation by moving those items to the Recycle Bin, after its own approval.
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import type { ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";

export const DESIGN_BACKLOG = "design_backlog";
export const CREATE_BACKLOG = "create_backlog";
export const RECYCLE_BACKLOG = "recycle_backlog_items";

/** Above this many model calls the person confirms on a card before the design runs. */
export const CONFIRM_ABOVE_CALLS = 12;

const TOOLS: ToolDefinition[] = [
  defineTool(
    DESIGN_BACKLOG,
    "Design a full, delivery-ready backlog (epics, features, stories with Gherkin acceptance criteria, tasks, bugs, test cases, estimates, dependencies, and the project's own fields) from the attached document(s), or from text you pass. It reads the whole document itself in several careful passes with the team's model, so don't summarise the document into the call. The result opens in the Backlog designer, where the person reviews and creates the items; don't list the items in text and don't call create_work_items. Ask the intake questions first when scope, users, or priorities are unclear, and pass the answers in guidance.",
    {
      source: { type: "string", description: "Short name of the source, such as the document name." },
      guidance: {
        type: "string",
        description: "What the person asked for and their answers to the intake questions (scope, users, what to leave out, priorities).",
      },
      text: { type: "string", description: "Only when nothing is attached: the source text, such as notes or a wiki page you read." },
      underId: { type: "integer", description: "Design under this existing Epic or Feature instead of from the top." },
      team: { type: "string", description: "The team whose area, sprints, and velocity to use; the person's own team when left out." },
      confirmed: { type: "boolean", description: "Set only by the designer card after the person confirms a large design." },
    },
    ["source"],
  ),
  defineTool(
    CREATE_BACKLOG,
    "Create the work items a person kept in the Backlog designer. Only the designer proposes this.",
    {
      draftId: { type: "string" },
      title: { type: "string", description: "The document's name." },
      counts: { type: "object", additionalProperties: true },
      applySprints: { type: "boolean" },
    },
    ["draftId"],
  ),
  defineTool(
    RECYCLE_BACKLOG,
    "Move work items created by the Backlog designer to the Recycle Bin, to undo a creation. Only the designer proposes this.",
    {
      draftId: { type: "string" },
      ids: { type: "array", items: { type: "integer" } },
      title: { type: "string" },
    },
    ["ids"],
  ),
];

export const backlogDesignTools: ToolModule = {
  tools: TOOLS,
  writeTools: { [CREATE_BACKLOG]: "workItemsCreated", [RECYCLE_BACKLOG]: "workItemsUpdated" },
  label(name, args) {
    if (name === DESIGN_BACKLOG) return t("toolDesignBacklog", { source: String(args.source || "") });
    if (name === CREATE_BACKLOG) return t("toolCreateBacklog", { source: String(args.title || "") });
    if (name === RECYCLE_BACKLOG) return t("toolRecycleBacklog", { count: Array.isArray(args.ids) ? args.ids.length : 0 });
    return undefined;
  },
  async run(ctx, name, args) {
    if (name !== DESIGN_BACKLOG && name !== CREATE_BACKLOG && name !== RECYCLE_BACKLOG) return undefined;
    const run = await import(/* webpackChunkName: "backlog-design" */ "./runBacklogDesign");
    if (name === DESIGN_BACKLOG) return run.design(ctx, args);
    if (name === CREATE_BACKLOG) return run.create(ctx, args);
    return run.recycle(ctx, args);
  },
};
