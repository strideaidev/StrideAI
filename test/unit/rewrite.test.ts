// Rewrite with diff and Generate files: the word diff, the clean-up, both tools against a fetch stand-in, routing, and the cards.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { AgentContext } from "../../src/assistant/toolkit";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { buildSystemPrompt } from "../../src/assistant/prompt";
import { ApiMessage } from "../../src/assistant/chatClient";
import { chooseSkills } from "../../src/assistant/skills";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { CardActionsContext } from "../../src/chat/cards";
import { changeRatio, cleanRewrites, wordDiff } from "../../src/features/rewrite/rewrite";
import { rewriteTools } from "../../src/features/rewrite/toolsRewrite";
import { setLanguage } from "../../src/i18n";

(globalThis as any).document = { documentElement: { lang: "en" } };
(globalThis as any).window = globalThis;
(globalThis as any).DOMParser = class {
  parseFromString(text: string) {
    return { body: { textContent: text.replace(/<[^>]+>/g, "") } };
  }
};
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

// ---- Diff ----
const diff = wordDiff("As a user I want to export orders", "As a sales rep I want to export orders as CSV");
check(
  "diff: common words kept, additions marked, removal marked",
  diff.some((part) => part.kind === "removed" && part.text.includes("user")) &&
    diff.some((part) => part.kind === "added" && part.text.includes("sales rep")) &&
    diff.some((part) => part.kind === "added" && part.text.includes("CSV")) &&
    diff.filter((part) => part.kind === "same").length >= 2,
  diff,
);
check(
  "diff: before and after are reconstructed from the parts",
  diff
    .filter((part) => part.kind !== "added")
    .map((part) => part.text)
    .join("") === "As a user I want to export orders" &&
    diff
      .filter((part) => part.kind !== "removed")
      .map((part) => part.text)
      .join("") === "As a sales rep I want to export orders as CSV",
);
check(
  "diff: identical text is one same part",
  wordDiff("same text", "same text").every((part) => part.kind === "same"),
);
check(
  "diff: empty before is all added",
  wordDiff("", "new text").every((part) => part.kind === "added"),
);
check("ratio: identical is 0, all new is 1", changeRatio(wordDiff("a b", "a b")) === 0 && changeRatio(wordDiff("", "x")) === 1);
const big = Array.from({ length: 5000 }, (_, i) => `w${i}`).join(" ");
const bigDiff = wordDiff(big, big + " extra");
check(
  "diff: very long texts fall back to a coarse diff instead of hanging",
  bigDiff.length >= 1 && bigDiff.some((part) => part.kind === "added"),
);

// ---- Clean-up ----
const cleaned = cleanRewrites(
  [
    { field: "System.Title", after: "Export orders as CSV" },
    { field: "system.description", after: "New description" },
    { field: "System.Description", after: "Duplicate" },
    { field: "System.Title", after: "Export orders" },
    { field: "System.Tags", after: "x" },
    { field: "Microsoft.VSTS.Common.AcceptanceCriteria", after: "   " },
    null,
  ],
  { "System.Title": "Export orders", "System.Description": "Old description" },
);
check(
  "clean: known fields only, case-insensitive, first wins, unchanged and empty dropped with reasons",
  cleaned.rewrites.length === 2 &&
    cleaned.rewrites[0].field === "System.Title" &&
    cleaned.rewrites[0].before === "Export orders" &&
    cleaned.rewrites[1].field === "System.Description" &&
    cleaned.issues.length >= 2,
  cleaned,
);

// ---- Tools ----
const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
};
const toolCtx = { ...ctx, runTool: async () => "" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
(globalThis as any).fetch = async (input: string) => {
  const url = new URL(input);
  if (/\/workitems\/4312$/.test(url.pathname))
    return json({
      id: 4312,
      rev: 3,
      fields: {
        "System.Title": "Export orders",
        "System.WorkItemType": "User Story",
        "System.Description": "<div>As a user I want to export orders</div>",
        "Microsoft.VSTS.Common.AcceptanceCriteria": "",
      },
    });
  return json({ message: "not found" }, 404);
};

async function main() {
  const rewrite = (await rewriteTools.run(toolCtx, "propose_rewrite", {
    workItemId: 4312,
    intent: "Sharper persona and format",
    rewrites: [
      { field: "System.Title", after: "Export orders as CSV" },
      { field: "System.Description", after: "As a sales rep I want to export orders as CSV" },
      { field: "Microsoft.VSTS.Common.AcceptanceCriteria", after: "- Given 10 orders, when I export, then I get a CSV with 10 rows" },
    ],
  })) as any;
  check(
    "propose_rewrite: current text comes from the item (HTML stripped), diff and changed % per field, URL, next hint",
    rewrite.workItemId === 4312 &&
      rewrite.rewrites.length === 3 &&
      rewrite.rewrites[1].before === "As a user I want to export orders" &&
      rewrite.rewrites[1].diff.some((part: any) => part.kind === "added") &&
      rewrite.rewrites[1].changed > 0 &&
      rewrite.rewrites[2].before === "" &&
      rewrite.rewrites[2].changed === 100 &&
      rewrite.url.includes("/4312") &&
      typeof rewrite.next === "string",
    rewrite,
  );
  const nothing = (await rewriteTools.run(toolCtx, "propose_rewrite", {
    workItemId: 4312,
    intent: "x",
    rewrites: [{ field: "System.Title", after: "Export orders" }],
  })) as any;
  check("propose_rewrite: unchanged rewrite is an error, not a card", typeof nothing.error === "string");
  const missing = (await rewriteTools
    .run(toolCtx, "propose_rewrite", { workItemId: 999, intent: "x", rewrites: [{ field: "System.Title", after: "y" }] })
    .catch((error: Error) => ({ error: error.message }))) as any;
  check("propose_rewrite: missing item surfaces as an error", typeof missing.error === "string");

  const files = (await rewriteTools.run(toolCtx, "generate_files", {
    title: "Playwright tests for #4312",
    repository: "web",
    workItemIds: [4312, "x", -1],
    files: [
      {
        path: "/tests/e2e/export-orders.spec.ts",
        content: "import { test } from '@playwright/test';\r\ntest('exports', async () => {});\n",
        note: "Happy path",
      },
      { path: "tests/e2e/helpers.py", content: "def rows(): pass" },
      { path: "", content: "ignored" },
      { path: "x.txt", content: "   " },
    ],
    covers: ["Given 10 orders, export yields 10 rows"],
    gaps: ["Empty export is not covered"],
  })) as any;
  check(
    "generate_files: leading slash trimmed, CRLF normalised, language guessed, empty entries dropped, item links and counts",
    files.files.length === 2 &&
      files.files[0].path === "tests/e2e/export-orders.spec.ts" &&
      !files.files[0].content.includes("\r") &&
      files.files[0].language === "typescript" &&
      files.files[1].language === "python" &&
      files.workItems.length === 1 &&
      files.workItems[0].url.includes("/4312") &&
      files.lines >= 3 &&
      files.covers.length === 1 &&
      files.gaps.length === 1,
    files,
  );
  const none = (await rewriteTools.run(toolCtx, "generate_files", { title: "x", files: [] })) as any;
  check("generate_files: no files is an error", typeof none.error === "string");

  // ---- Registration and routing ----
  const names = TOOLS.map((tool) => tool.function.name);
  check(
    "registry: both tools registered, neither is a write tool",
    names.includes("propose_rewrite") &&
      names.includes("generate_files") &&
      !WRITE_TOOLS.has("propose_rewrite") &&
      !WRITE_TOOLS.has("generate_files"),
  );
  check("cards: both tools have a card", CARD_TOOLS.has("propose_rewrite") && CARD_TOOLS.has("generate_files"));
  const ask = (text: string): ApiMessage[] => [{ role: "user", content: text }];
  const codeSkills = chooseSkills(ask("Generate Playwright tests for #4312"));
  const prompt = buildSystemPrompt(ctx, { skills: codeSkills });
  check(
    "routing: 'generate tests' loads the code skill and the prompt knows propose_rewrite",
    codeSkills.has("code") && prompt.includes("propose_rewrite") && prompt.includes("generate_files"),
    { codeSkills: [...codeSkills] },
  );

  // ---- Cards ----
  const proposals: unknown[] = [];
  const asked: string[] = [];
  const actions = {
    ask: (text: string) => asked.push(text),
    propose: (tool: string, args: unknown) => proposals.push({ tool, args }),
    approve: () => undefined,
    decline: () => undefined,
  } as any;
  const rewriteHtml = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: actions },
      React.createElement(ResultCard, { name: "propose_rewrite", content: JSON.stringify(rewrite), collapsed: false }),
    ),
  );
  check(
    "rewrite card: fields, before/after panes, marks, apply button with field count",
    rewriteHtml.includes("Rewrite of #4312") &&
      rewriteHtml.includes("Acceptance criteria") &&
      rewriteHtml.includes('class="removed"') &&
      rewriteHtml.includes('class="added"') &&
      rewriteHtml.includes("Apply to 3 fields") &&
      rewriteHtml.includes("% changed"),
    rewriteHtml.slice(0, 800),
  );
  const filesHtml = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: actions },
      React.createElement(ResultCard, { name: "generate_files", content: JSON.stringify(files), collapsed: false }),
    ),
  );
  check(
    "files card: tabs per file, header with path and language, code, coverage, commit and download",
    filesHtml.includes("export-orders.spec.ts") &&
      filesHtml.includes("helpers.py") &&
      filesHtml.includes("typescript") &&
      filesHtml.includes("@playwright/test") &&
      filesHtml.includes("Not covered yet") &&
      filesHtml.includes("Commit in a pull request") &&
      filesHtml.includes("Download this file"),
    filesHtml.slice(0, 800),
  );

  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.exitCode = failures ? 1 : 0;
}

void main();
