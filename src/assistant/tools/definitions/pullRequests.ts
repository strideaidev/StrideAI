// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../pullRequests.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolArgs, ToolModule } from "../../toolkit";
import { MessageKey, t } from "../../../i18n";

export const VOTES: Record<string, number> = { approve: 10, approve_with_suggestions: 5, reset: 0, wait_for_author: -5, reject: -10 };
export const VOTE_LABELS: Record<string, MessageKey> = {
  approve: "voteApprove",
  approve_with_suggestions: "voteApproveWithSuggestions",
  reset: "voteReset",
  wait_for_author: "voteWaitForAuthor",
  reject: "voteReject",
};

export function voteLabel(vote: unknown): string {
  const key = VOTE_LABELS[String(vote)];
  return key ? t(key) : String(vote);
}

export const PULL_REQUEST_TOOLS: ToolDefinition[] = [
  defineTool("list_pull_requests", "List pull requests in this project.", {
    repository: { type: "string", description: "Repository name. Omit for all repositories." },
    status: { type: "string", enum: ["active", "completed", "abandoned", "all"] },
    mine: {
      type: "string",
      enum: ["created", "reviewing"],
      description: "Only pull requests the current user created or is a reviewer on",
    },
    top: { type: "integer", description: "Maximum results, up to 50" },
  }),
  defineTool(
    "get_pull_request",
    "Read a pull request: description, branches, reviewers and votes, policy checks, linked work items, and comment threads.",
    {
      id: { type: "integer", description: "Pull request ID" },
    },
    ["id"],
  ),
  defineTool(
    "get_pull_request_changes",
    "Without path: list the files changed in a pull request. With path: that file's diff, with new-file line numbers.",
    {
      id: { type: "integer", description: "Pull request ID" },
      path: { type: "string", description: "Changed file path, for example /src/app.ts" },
    },
    ["id"],
  ),
  defineTool(
    "add_pull_request_comment",
    "Post a Markdown comment on a pull request, optionally on a file and new-file line. The user must approve it.",
    {
      id: { type: "integer", description: "Pull request ID" },
      text: { type: "string", description: "Comment in Markdown" },
      path: { type: "string", description: "File path for an inline comment" },
      line: { type: "integer", description: "Line number in the new version of the file" },
    },
    ["id", "text"],
  ),
  defineTool(
    "vote_pull_request",
    "Vote on a pull request as the current user, optionally with a comment. The user must approve it.",
    {
      id: { type: "integer", description: "Pull request ID" },
      vote: { type: "string", enum: ["approve", "approve_with_suggestions", "wait_for_author", "reject", "reset"] },
      comment: { type: "string", description: "Optional Markdown comment explaining the vote" },
    },
    ["id", "vote"],
  ),
  defineTool(
    "update_pull_request_description",
    "Replace the description of a pull request with Markdown (at most 4,000 characters). The user must approve it. To write a description from the code changes, call describe_pull_request instead: its card proposes this change.",
    {
      id: { type: "integer", description: "Pull request ID" },
      description: { type: "string", description: "The complete new description in Markdown" },
    },
    ["id", "description"],
  ),
];

export function pullRequestToolLabel(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "list_pull_requests":
      return t("toolListPRs");
    case "get_pull_request":
      return t("toolReadPR", { id: str("id") });
    case "get_pull_request_changes":
      return str("path")
        ? t("toolPRDiff", { id: str("id"), file: str("path").split("/").pop() || str("path") })
        : t("toolPRChanges", { id: str("id") });
    case "add_pull_request_comment":
      return t("toolPRComment", { id: str("id") });
    case "update_pull_request_description":
      return t("toolPRDescription", { id: str("id") });
    case "vote_pull_request":
      return t("toolPRVote", { id: str("id"), vote: voteLabel(args.vote) });
    default:
      return undefined;
  }
}

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: PULL_REQUEST_TOOLS,
  writeTools: { add_pull_request_comment: "comments", vote_pull_request: "reviews", update_pull_request_description: "reviews" },
  label: pullRequestToolLabel,
};

export const pullRequestTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../pullRequests")).pullRequestTools,
);
