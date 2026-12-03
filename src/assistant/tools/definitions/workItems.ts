// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../workItems.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolArgs, ToolModule } from "../../toolkit";
import { t } from "../../../i18n";

export const QUERY_LIMIT = 500;
export const QUERY_DETAIL_LIMIT = 50;

export const WORK_ITEM_TOOLS: ToolDefinition[] = [
  defineTool(
    "get_work_item",
    "Read a work item with all its fields, test steps, links, child items, and recent comments.",
    {
      id: { type: "integer", description: "Work item ID" },
    },
    ["id"],
  ),
  defineTool("search_work_items", "Find work items in this project by title text, type, state, or assignment.", {
    text: { type: "string", description: "Words in the title, or a work item ID" },
    type: { type: "string", description: "Work item type, for example Bug, Task, User Story" },
    state: { type: "string", description: "Exact state name" },
    assignedToMe: { type: "boolean", description: "Only items assigned to the current user" },
    activeOnly: { type: "boolean", description: "Exclude closed, done, resolved and removed items" },
    top: { type: "integer", description: "Maximum results, up to 25" },
  }),
  defineTool(
    "run_query",
    "Run a WIQL work item query, or a saved query by name, path, or ID, and return the matching items with the selected columns. Use it for any list, count, or report that needs filters beyond search_work_items.",
    {
      wiql: {
        type: "string",
        description:
          "WIQL text, for example SELECT [System.Id], [System.Title], [System.State] FROM WorkItems WHERE [System.TeamProject] = @project AND ...",
      },
      savedQuery: {
        type: "string",
        description: "Name, path (for example Shared Queries/Open Bugs), or ID of a saved query to run instead of wiql",
      },
      team: { type: "string", description: "Team for team macros such as @CurrentIteration and @TeamAreas. Defaults to the current team." },
    },
  ),
  defineTool(
    "save_query",
    "Save a WIQL query in Azure DevOps so people can open it later. The user must approve it.",
    {
      name: { type: "string", description: "Query name" },
      wiql: { type: "string", description: "WIQL text that has already run successfully with run_query" },
      folder: {
        type: "string",
        description:
          "Parent folder: My Queries (default, private), Shared Queries, or a subfolder such as Shared Queries/Dashboards, created when missing. Dashboards, charts, and teammates need Shared Queries; queries in My Queries can't be added to a dashboard.",
      },
    },
    ["name", "wiql"],
  ),
  defineTool("list_work_item_types", "List the work item types in this project's process, with each type's states and state categories."),
  defineTool(
    "get_work_item_type_fields",
    "Get the fields of a work item type, including custom fields: reference names, display names, data types, descriptions, help text, required flags, and allowed values. Call before creating or updating items of that type.",
    {
      type: { type: "string", description: "Work item type, for example Test Case" },
    },
    ["type"],
  ),
  defineTool(
    "add_work_item_comment",
    "Post a Markdown comment to a work item's discussion. The user must approve it.",
    {
      id: { type: "integer", description: "Work item ID" },
      text: { type: "string", description: "Comment in Markdown" },
    },
    ["id", "text"],
  ),
  defineTool(
    "create_work_items",
    "Create one or more work items in a single approval, including hierarchies (for example Feature > Stories > Tasks) and test cases. Items are created in order. Projects can have custom required fields and rules: call get_work_item_type_fields first and fill every required field. When the project's rules refuse a save, the result names each field and its allowed values; ask the user for those values (use one yourself only when the request already says which), then create the items that were not created. Tell the user about any filledByRules fields.",
    {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            ref: { type: "string", description: "Local name so later items can use it as parentRef" },
            type: { type: "string", description: "Work item type" },
            title: { type: "string" },
            fields: {
              type: "object",
              description:
                'Field reference name to value, for example {"System.Description": "...", "Microsoft.VSTS.Common.Priority": 2}. Text for HTML fields may be Markdown.',
              additionalProperties: true,
            },
            parentId: { type: "integer", description: "Existing parent work item ID" },
            parentRef: { type: "string", description: "ref of an earlier item in this list to use as parent" },
            testsId: { type: "integer", description: "For test cases: ID of the work item this test case tests" },
            relatedIds: {
              type: "array",
              items: { type: "integer" },
              description: "Existing work items to link as Related, for example the story and test case a bug was found in",
            },
            steps: {
              type: "array",
              description:
                "For test cases: ordered steps. A step with sharedStepsId inserts that existing Shared Steps work item instead of its own action.",
              items: {
                type: "object",
                properties: { action: { type: "string" }, expected: { type: "string" }, sharedStepsId: { type: "integer" } },
              },
            },
            parameters: {
              type: "object",
              description:
                "For test cases written from a Scenario Outline: parameter names (the steps write each as @name) and one row of values per run",
              properties: {
                names: { type: "array", items: { type: "string" } },
                rows: { type: "array", items: { type: "array", items: { type: "string" } } },
              },
            },
          },
          required: ["type", "title"],
        },
      },
    },
    ["items"],
  ),
  defineTool(
    "update_work_item",
    "Update fields on a work item. The user must approve it. When the project's rules refuse a change, such as a state that needs another field, the result names each field and its allowed values; ask the user for them (use one yourself only when the request already says which), then try again. Tell the user about any filledByRules fields.",
    {
      id: { type: "integer" },
      fields: {
        type: "object",
        description: 'Field reference name to new value, for example {"System.State": "Active"}',
        additionalProperties: true,
      },
    },
    ["id", "fields"],
  ),
  defineTool(
    "update_work_items",
    "Set the same field values on many work items in one approval, for example moving unfinished items to the next sprint, reassigning, retagging, or changing state. Up to 200 items. The user must approve it. When the project's rules refuse a change, such as a state that needs another field, the result names each field and its allowed values; ask the user for them (use one yourself only when the request already says which), then try again. Tell the user about any filledByRules fields.",
    {
      ids: { type: "array", items: { type: "integer" }, description: "Work item IDs" },
      fields: {
        type: "object",
        description:
          'Field reference name to new value, applied to every item, for example {"System.IterationPath": "Project\\\\Sprint 13"}',
        additionalProperties: true,
      },
      summary: {
        type: "string",
        description: "One line shown to the user, for example: Move 14 unfinished items from Sprint 12 to Sprint 13",
      },
    },
    ["ids", "fields", "summary"],
  ),
];

export function workItemToolLabel(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "get_work_item":
      return t("toolReadItem", { id: str("id") });
    case "search_work_items":
      return str("text") ? t("toolSearchedItemsFor", { text: str("text") }) : t("toolSearchedItems");
    case "update_work_items":
      return t("toolUpdateMany", { count: Array.isArray(args.ids) ? args.ids.length : 0 });
    case "run_query":
      return str("savedQuery") ? t("toolRanSavedQuery", { name: str("savedQuery") }) : t("toolRanQuery");
    case "save_query":
      return t("toolSaveQuery", { name: str("name") });
    case "add_work_item_comment":
      return t("toolComment", { id: str("id") });
    case "list_work_item_types":
      return t("toolListedTypes");
    case "get_work_item_type_fields":
      return t("toolReadFields", { type: str("type") });
    case "create_work_items": {
      const items = Array.isArray(args.items) ? (args.items as ToolArgs[]) : [];
      return items.length === 1
        ? t("toolCreateOne", { type: String(items[0].type || ""), title: String(items[0].title || "") })
        : t("toolCreateMany", { count: items.length });
    }
    case "update_work_item":
      return t("toolUpdate", { id: str("id") });
    default:
      return undefined;
  }
}

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: WORK_ITEM_TOOLS,
  writeTools: {
    create_work_items: "workItemsCreated",
    update_work_item: "workItemsUpdated",
    update_work_items: "workItemsUpdated",
    add_work_item_comment: "comments",
    save_query: "planning",
  },
  label: workItemToolLabel,
};

export const workItemTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../workItems")).workItemTools,
);
