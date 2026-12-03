// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../git.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolArgs, ToolModule } from "../../toolkit";
import { t } from "../../../i18n";

export const repository = { type: "string", description: "Repository name." };

export const TOOLS: ToolDefinition[] = [
  defineTool(
    "list_commits",
    "List commits of a repository branch, optionally only those touching a file or folder, by an author, or in a date range. Use it for file history.",
    {
      repository,
      branch: { type: "string", description: "Defaults to the default branch." },
      path: { type: "string", description: "File or folder path." },
      author: { type: "string" },
      since: { type: "string", description: "YYYY-MM-DD" },
      until: { type: "string", description: "YYYY-MM-DD" },
      top: { type: "integer", description: "Maximum commits, default 20." },
    },
    ["repository"],
  ),
  defineTool(
    "compare_branches",
    "Compare two branches: commits and changed files that target has and base does not.",
    {
      repository,
      base: { type: "string", description: "Base branch, for example main." },
      target: { type: "string", description: "Branch to compare, for example feature/login." },
    },
    ["repository", "base", "target"],
  ),
  defineTool(
    "create_branch",
    "Create a branch, optionally linked to a work item. The user must approve it.",
    {
      repository,
      name: { type: "string", description: "Branch name, for example feature/1234-login-timeout." },
      from: { type: "string", description: "Source branch. Defaults to the default branch." },
      workItemId: { type: "integer", description: "Work item to link the branch to." },
    },
    ["repository", "name"],
  ),
  defineTool(
    "commit_changes",
    "Commit file changes to a branch, creating the branch from baseBranch if it does not exist. Give the complete new content of each added or edited file. Up to 20 files. The user must approve it.",
    {
      repository,
      branch: { type: "string", description: "Branch to commit to, for example feature/1234-login-timeout." },
      baseBranch: { type: "string", description: "Branch to start from when branch does not exist. Defaults to the default branch." },
      message: { type: "string", description: "Commit message in English." },
      changes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            action: { type: "string", enum: ["add", "edit", "delete"] },
            content: { type: "string", description: "Complete new file content for add and edit." },
          },
          required: ["path", "action"],
        },
      },
      workItemId: { type: "integer", description: "Work item to link a new branch to." },
    },
    ["repository", "branch", "message", "changes"],
  ),
  defineTool(
    "create_pull_request",
    "Create a pull request, optionally linked to work items. The user must approve it.",
    {
      repository,
      source: { type: "string", description: "Source branch." },
      target: { type: "string", description: "Target branch. Defaults to the default branch." },
      title: { type: "string" },
      description: { type: "string", description: "Markdown description: what changed, why, and how it was tested." },
      workItemIds: { type: "array", items: { type: "integer" } },
      draft: { type: "boolean" },
    },
    ["repository", "source", "title"],
  ),
];

export function label(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "list_commits":
      return t("toolListCommits", { repo: str("repository") });
    case "compare_branches":
      return t("toolCompareBranches", { base: str("base"), target: str("target") });
    case "create_branch":
      return t("toolCreateBranch", { name: str("name") });
    case "commit_changes":
      return t("toolCommitChanges", { count: Array.isArray(args.changes) ? args.changes.length : 0, branch: str("branch") });
    case "create_pull_request":
      return t("toolCreatePR", { title: str("title") });
    default:
      return undefined;
  }
}

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: TOOLS,
  writeTools: {
    create_branch: "code",
    commit_changes: "code",
    create_pull_request: "code",
  },
  label: label,
};

export const gitTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../git")).gitTools,
);
