import { getWorkItem, workItemUrl } from "../../platform/ado";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { htmlToText, requireId, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { changeRatio, cleanRewrites, REWRITE_FIELDS, wordDiff } from "./rewrite";

export const PROPOSE_REWRITE = "propose_rewrite";
export const GENERATE_FILES = "generate_files";

const TOOLS: ToolDefinition[] = [
  defineTool(
    PROPOSE_REWRITE,
    "Shows a rewritten version of one or more text fields of a work item next to the current text, with the differences marked, so the user can compare and apply it. Use it whenever you rewrite, improve, shorten, simplify, translate, or convert (user story, use case, Gherkin) the text of an item, instead of calling update_work_item directly. Fields: System.Title, System.Description, Microsoft.VSTS.Common.AcceptanceCriteria, Microsoft.VSTS.TCM.ReproSteps, or Custom.* text fields. Write Markdown for HTML fields.",
    {
      workItemId: { type: "integer" },
      intent: {
        type: "string",
        description: "One line: what the rewrite does, for example 'Converted to Gherkin' or 'Translated to German'.",
      },
      rewrites: {
        type: "array",
        items: {
          type: "object",
          properties: {
            field: { type: "string", enum: [...REWRITE_FIELDS] },
            after: { type: "string", description: "The complete new text of the field." },
          },
          required: ["field", "after"],
        },
      },
    },
    ["workItemId", "intent", "rewrites"],
  ),
  defineTool(
    GENERATE_FILES,
    "Shows generated files (test scripts, code, pseudocode, scripts, configuration) with their paths and languages, so the user can copy, download, or commit them through a pull request. Use it for 'generate tests for', 'write a Playwright/Selenium/pytest test for', 'scaffold', 'write the code for' requests, grounded in the work item's acceptance criteria and the repository's existing conventions (read nearby files first). Don't paste the code in your answer; describe what it covers and what the user should check.",
    {
      title: { type: "string" },
      files: {
        type: "array",
        items: {
          type: "object",
          properties: {
            path: { type: "string", description: "Relative path in the repository, for example tests/e2e/export-orders.spec.ts" },
            language: { type: "string", description: "For display: typescript, csharp, python, yaml, …" },
            content: { type: "string" },
            note: { type: "string", description: "One line on what this file does or what to check." },
          },
          required: ["path", "content"],
        },
      },
      repository: { type: "string", description: "The repository the files belong in, when known." },
      workItemIds: { type: "array", items: { type: "integer" } },
      covers: { type: "array", items: { type: "string" }, description: "The acceptance criteria or behaviours the files cover." },
      gaps: { type: "array", items: { type: "string" }, description: "What the files don't cover yet and why." },
    },
    ["title", "files"],
  ),
];

export const rewriteTools: ToolModule = {
  tools: TOOLS,
  label(name, args) {
    if (name === PROPOSE_REWRITE) return t("toolRewrite", { id: String(args.workItemId || "") });
    if (name === GENERATE_FILES) return t("toolGenerate", { count: Array.isArray(args.files) ? args.files.length : 0 });
    return undefined;
  },
  async run(ctx, name, args) {
    if (name === PROPOSE_REWRITE) {
      const id = requireId(args.workItemId);
      const item = await getWorkItem(ctx.project, id);
      const current: Record<string, string> = {};
      for (const field of Object.keys(item.fields)) {
        const value = item.fields[field];
        if (typeof value === "string") current[field] = field === "System.Title" ? value : htmlToText(value, MAX);
      }
      const { rewrites, issues } = cleanRewrites(args.rewrites, current);
      if (!rewrites.length) return { error: `Nothing to show: ${issues.join(" ") || "no rewrites were given."}` };
      return {
        workItemId: id,
        title: String(item.fields["System.Title"] || ""),
        type: item.fields["System.WorkItemType"],
        url: workItemUrl(ctx.project, id),
        intent: String(args.intent || "")
          .trim()
          .slice(0, 200),
        rewrites: rewrites.map((rewrite) => {
          const diff = wordDiff(rewrite.before, rewrite.after);
          return { ...rewrite, diff, changed: Math.round(changeRatio(diff) * 100) };
        }),
        issues,
        next: "The user sees the current and the new text side by side and can apply the change; it waits for their approval. Don't repeat the new text in your answer; say what you changed and why in two sentences.",
      };
    }
    if (name === GENERATE_FILES) {
      const files = (Array.isArray(args.files) ? args.files : [])
        .map((entry) => (entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {}))
        .map((entry) => ({
          path: String(entry.path || "")
            .trim()
            .replace(/^\/+/, "")
            .slice(0, 200),
          language:
            String(entry.language || "")
              .trim()
              .toLowerCase()
              .slice(0, 30) || guessLanguage(String(entry.path || "")),
          content: String(entry.content || "")
            .replace(/\r\n?/g, "\n")
            .slice(0, 60_000),
          note: String(entry.note || "")
            .trim()
            .slice(0, 200),
        }))
        .filter((file) => file.path && file.content.trim())
        .slice(0, 12);
      if (!files.length) return { error: "No files with a path and content were given." };
      const ids = (Array.isArray(args.workItemIds) ? args.workItemIds : [])
        .map(Number)
        .filter((value) => Number.isSafeInteger(value) && value > 0)
        .slice(0, 10);
      return {
        title:
          String(args.title || "")
            .trim()
            .slice(0, 120) || "Generated files",
        repository:
          String(args.repository || "")
            .trim()
            .slice(0, 100) || undefined,
        files,
        covers: list(args.covers),
        gaps: list(args.gaps),
        workItems: ids.map((workItemId) => ({ id: workItemId, url: workItemUrl(ctx.project, workItemId) })),
        lines: files.reduce((sum, file) => sum + file.content.split("\n").length, 0),
        next: "The files are shown with copy, download, and commit buttons. In text, say what they cover, what they don't, and what to check before merging; don't repeat the code.",
      };
    }
    return undefined;
  },
};

const MAX = 20_000;
const list = (value: unknown) =>
  Array.isArray(value)
    ? value
        .map((item) => String(item).trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 12)
    : [];

function guessLanguage(path: string): string {
  const extension = path.split(".").pop()?.toLowerCase() || "";
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    cs: "csharp",
    py: "python",
    java: "java",
    go: "go",
    rb: "ruby",
    yml: "yaml",
    yaml: "yaml",
    json: "json",
    md: "markdown",
    sql: "sql",
    feature: "gherkin",
    ps1: "powershell",
    sh: "bash",
  };
  return map[extension] || extension;
}
