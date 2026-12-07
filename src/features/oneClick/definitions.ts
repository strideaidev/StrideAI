// The one-click actions' tool definitions, kept apart from their pipelines so the chat page loads only these few lines;
// the prompts and the code behind each action load the first time it runs (lazyTools.ts).
import { defineTool, ToolDefinition } from "../../assistant/chatClient";

export const SUGGEST_ESTIMATE = "suggest_estimate";
export const CHECK_TEST_COVERAGE = "check_test_coverage";
export const IMPROVE_WORK_ITEM = "improve_work_item";
export const DESCRIBE_PULL_REQUEST = "describe_pull_request";
export const WRITE_RELEASE_NOTES = "write_release_notes";
export const ANALYZE_DELIVERY = "analyze_delivery";
export const FIND_IMPLEMENTATION = "find_implementation";
export const INSPECT_BUG = "inspect_bug";
export const CHECK_ITEM_QUALITY = "check_item_quality";
export const APPLY_TASK_TEMPLATE = "apply_task_template";
export const DRAFT_SPRINT_GOAL = "draft_sprint_goal";
export const CHECK_CHECKLIST = "check_checklist";

export const ESTIMATE_TOOLS: ToolDefinition[] = [
  defineTool(
    SUGGEST_ESTIMATE,
    "Suggest a story point value for one backlog item, sized against the team's own past estimates (the closest stories, the ones under the same parent, and one per scale value), with complexity, effort, uncertainty, the stories it was compared with, open questions and a split when it is too big. The item's current value is not used. The result is a card where the person picks the value and applies it, so don't call update_work_item for it and don't repeat the card in text.",
    { id: { type: "integer", description: "The backlog item to estimate" } },
    ["id"],
  ),
];

export const COVERAGE_TOOLS: ToolDefinition[] = [
  defineTool(
    CHECK_TEST_COVERAGE,
    "Check which requirements of a backlog item its linked test cases (Tested By) already cover, and write test cases only for what is missing, with Given/When/Then steps, a priority and test data. With focus, write that kind of test cases instead (smoke, negative and edge, security, accessibility, performance); a bug always gets regression tests. Use it whenever the user asks for test cases or test coverage of one item, instead of writing test cases yourself. The result is a card that lists what is covered and by which test case, what is missing, and the proposed test cases, which the person selects and creates with one approval. Don't repeat the card in text and don't call create_work_items yourself.",
    {
      id: { type: "integer", description: "The backlog item, such as a user story, or a bug" },
      focus: { type: "string", enum: ["smoke", "negative", "security", "accessibility", "performance"] },
    },
    ["id"],
  ),
];

export const IMPROVE_TOOLS: ToolDefinition[] = [
  defineTool(
    IMPROVE_WORK_ITEM,
    "Improve one work item field by field: title, description and acceptance criteria change only where they are unclear, incomplete or not testable, each with a reason; a good field in another language is translated; and the child items the work still needs are listed. The result is a card with the differences marked, where the person picks the fields to apply and the missing items to create. Use it when the user asks to improve, refine or clean up one item. Don't repeat the card in text.",
    {
      id: { type: "integer" },
      language: { type: "string", description: "Language code of the result, such as en or tr; leave out for the project's language." },
    },
    ["id"],
  ),
];

export const FIND_TOOLS: ToolDefinition[] = [
  defineTool(
    FIND_IMPLEMENTATION,
    "Find where one work item will be implemented in the project's code: repositories, folders and files, each with the reason, from a code search for the item's terms. On a Story, Feature or Epic it is the code impact: its child items are read too and each place says which child item lands there. Repositories the item's past commits and pull requests touched rank first. It reads code with the user's permissions and never changes it. The result is a card the person can save to the work item as a comment, and where they can choose the repositories. Use it when the user asks where something is or will be implemented, or what code a Story or Feature will touch.",
    {
      id: { type: "integer" },
      repositories: {
        type: "array",
        items: { type: "string" },
        description: "Only these repositories; leave out to use the person's last choice (all repositories when none).",
      },
    },
    ["id"],
  ),
];

export const INSPECT_TOOLS: ToolDefinition[] = [
  defineTool(
    INSPECT_BUG,
    "Inspect one bug for the developer who fixes it: reads the repro steps, system info, comments, parent item and linked test cases, searches the project's code for the error messages and names in it (repositories its past commits and pull requests touched rank first), and gives the likely root cause with a confidence, the files and folders where the fix most likely goes, a fix plan, how to verify it and what the report lacks. It reads code with the user's permissions and never changes it. The result is a card the person can save to the bug as a comment, turn into regression tests, or run again on other repositories. Use it when the user asks where a bug is, why it happens or how to fix it. Don't repeat the card in text.",
    {
      id: { type: "integer", description: "The bug" },
      repositories: {
        type: "array",
        items: { type: "string" },
        description: "Only these repositories; leave out to use the person's last choice (all repositories when none).",
      },
    },
    ["id"],
  ),
];

export const ANALYZE_TOOLS: ToolDefinition[] = [
  defineTool(
    ANALYZE_DELIVERY,
    "Analyze how the delivery of one Feature (its stories, bugs, test cases and risks) or one backlog item (description against acceptance criteria, tasks, pull requests, test results and bugs) is going. Code counts the facts and the result is a card with an overall status, one verdict per area with the reasons, and next steps, which the person can save as a comment or into a rich-text field. Use it when the user asks how an item is going, for a delivery or status report of one item, or what is at risk. Don't repeat the card in text.",
    { id: { type: "integer", description: "The Feature or backlog item" } },
    ["id"],
  ),
];

export const DESCRIBE_TOOLS: ToolDefinition[] = [
  defineTool(
    DESCRIBE_PULL_REQUEST,
    "Write the description of one pull request from its code changes and linked work items: what changed, the expected impact, whether it meets the acceptance criteria, what reviewers should check, and how to test it. Text people already wrote is kept and an earlier generated block is replaced. The result is a card the person applies with approval, so don't call update_pull_request_description yourself and don't repeat the description in text.",
    { id: { type: "integer", description: "Pull request ID" } },
    ["id"],
  ),
];

export const RELEASE_NOTES_TOOLS: ToolDefinition[] = [
  defineTool(
    WRITE_RELEASE_NOTES,
    "Write release notes for one sprint of a team: the features, stories and bugs completed in it, each in plain language for users, grouped by parent, with highlights; items tagged no-release-notes are left out. The result is a card where the person picks the entries and another sprint, copies the notes, or saves them to the wiki with approval. Use it for release notes or 'what did we ship'. Don't repeat the notes in text.",
    {
      sprint: { type: "string", description: "Sprint name or path, or current or previous; leave out for the current sprint" },
      team: { type: "string", description: "Team name; leave out for the default team" },
    },
    [],
  ),
];

export const QUALITY_TOOLS: ToolDefinition[] = [
  defineTool(
    CHECK_ITEM_QUALITY,
    "Quality Lens for one work item: judges its title, description and acceptance criteria against one public framework or team lens (INVEST, Six Cs, INCOSE characteristics, EARS patterns, SMART, Card-Conversation-Confirmation, MoSCoW fit, STRIDE threats, FURPS+, ISO/IEC 25010, SWOT, Testable, Ready and the team's own). Each criterion gets a score with the exact words from the item that show it, what is missing and a fix to paste in; code works out the score and how much each fix adds, and compares it with the item's last check. The result is a card with a radar chart, the evidence highlighted in the item's text and the fixes, which the person applies with one approval. Use it when the user asks how good, clear, ready or complete one item is, or to check one item with a named framework. For many items, use check_backlog_health. Don't repeat the card in text.",
    {
      id: { type: "integer", description: "The work item" },
      lens: {
        type: "string",
        description: "Lens ID or name, such as invest or incose; leave out for the item's last lens or one that fits its level.",
      },
      fresh: {
        type: "boolean",
        description:
          "Score again although nothing in the item has changed since its last check. Only when the person asks for a new score; otherwise the last result is kept, so the score doesn't move without an edit.",
      },
    },
    ["id"],
  ),
];

export const TEMPLATE_TOOLS: ToolDefinition[] = [
  defineTool(
    APPLY_TASK_TEMPLATE,
    "Show the task templates saved for one work item's type: sets of child items, such as the Dev, Test and Review tasks every story gets. The result is a card where the person picks a template, edits its child items and creates them with one approval. No model is asked. Don't list the items in text and don't call create_work_items yourself.",
    { id: { type: "integer", description: "The work item the child items are added to" } },
    ["id"],
  ),
];

export const GOAL_TOOLS: ToolDefinition[] = [
  defineTool(
    DRAFT_SPRINT_GOAL,
    "Draft a sprint goal for one team's sprint from the backlog items planned in it: one outcome the team can say yes or no to at the end, and the items that carry it. The result is a card where the person edits the goal, ticks the items and saves it; nothing is saved before that. Use it when the user asks for a sprint goal. Don't repeat the goal or the items in text.",
    {
      team: { type: "string", description: "Team name; leave out for the default team" },
      sprint: { type: "string", description: "Sprint name or path; leave out for the current sprint" },
      goal: { type: "string", description: "Set by the sprint's Goal tab; leave out" },
    },
    [],
  ),
];

export const CHECKLIST_TOOLS: ToolDefinition[] = [
  defineTool(
    CHECK_CHECKLIST,
    "Check one work item against its checklist lines: the team's Definition of Ready and Definition of Done, the checklists for its type and the lines added to it. The model says for each line whether the item's own text shows it (met, unclear or missing) with the evidence. The result is a card next to the ticks. Nothing is ticked and the item is not changed. Use it when the user asks whether an item is ready, done, or meets its checklist or DoD/DoR.",
    { id: { type: "integer", description: "The work item to check" } },
    ["id"],
  ),
];
