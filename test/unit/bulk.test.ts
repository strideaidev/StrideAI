// Bulk Run and Discovery: the plan/review/apply loop with its guardrails, and the topic exploration card.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { AgentContext } from "../../src/assistant/toolkit";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { ApiMessage } from "../../src/assistant/chatClient";
import { chooseSkills } from "../../src/assistant/skills";
import { assessRisk } from "../../src/assistant/guardrails";
import { snapshotBefore } from "../../src/assistant/undo";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { CardActionsContext } from "../../src/chat/cards";
import { cleanChanges, cleanPlan, mergeTags, summarizeChanges } from "../../src/features/bulk/bulk";
import { bulkTools } from "../../src/features/bulk/toolsBulk";
import { cleanDiscovery, countByStatus, draftMessage, groupByArea, wikiContent } from "../../src/features/discovery/discovery";
import { discoveryTools } from "../../src/features/discovery/toolsDiscovery";
import { setLanguage } from "../../src/i18n";

(globalThis as any).document = { documentElement: { lang: "en" } };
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

// ---- Bulk: pure logic ----
const plan = cleanPlan({
  instruction: " Translate titles ",
  fields: ["System.Title", "System.Id", "System.Tags", "bad field", "Microsoft.VSTS.Common.Priority"],
  comments: true,
  tags: "yes",
});
check(
  "plan: protected and invalid fields dropped, tags flag strict",
  plan.fields.join() === "System.Title,Microsoft.VSTS.Common.Priority" &&
    plan.comments &&
    !plan.tags &&
    plan.instruction === "Translate titles",
  plan,
);
const cleaned = cleanChanges(
  [
    { id: 1, fields: { "system.title": "New", "System.State": "Closed" }, comment: "Hi", addTags: ["x"], reason: "r" },
    { id: 2, fields: {}, reason: "nothing" },
    { id: 3, fields: { "System.Title": "x" }, reason: "not in run" },
    { id: 1, fields: { "System.Title": "dup" }, reason: "dup" },
    { id: "x" },
  ],
  plan,
  new Set([1, 2]),
);
check(
  "changes: field names normalized, disallowed dropped with issues, empty skipped, outsiders ignored",
  cleaned.changes.length === 2 &&
    cleaned.changes[0].fields["System.Title"] === "New" &&
    !("System.State" in cleaned.changes[0].fields) &&
    cleaned.changes[0].comment === "Hi" &&
    !cleaned.changes[0].addTags &&
    cleaned.changes[1].skipped === true &&
    cleaned.issues.length === 3,
  cleaned,
);
check(
  "tags: merge adds, removes, keeps case-insensitively unique",
  mergeTags("a; b ;c", ["B", "d"], ["c"]) === "a; b; d" && mergeTags(undefined, ["x"]) === "x",
);
check(
  "summary",
  JSON.stringify(summarizeChanges(cleaned.changes)) ===
    JSON.stringify({ items: 2, changed: 1, skipped: 1, fieldChanges: 1, comments: 1, tagChanges: 0 }),
);

// ---- Bulk: registry and guardrails ----
const ask = (content: string): ApiMessage => ({ role: "user", content });
check(
  "skill: bulk words",
  chooseSkills([ask("Translate the titles of all the stories in the sprint to English")]).has("bulk") &&
    chooseSkills([ask("Add acceptance criteria to every item in this query")]).has("bulk"),
);
check(
  "skill: discovery words",
  chooseSkills([ask("What do we know about the payment feature?")]).has("discovery") &&
    chooseSkills([ask("Explore the open questions before we build SSO")]).has("discovery"),
);
check(
  "tools: plan and review read-only with card, apply writes",
  TOOLS.some((tool) => tool.function.name === "plan_bulk_run") &&
    !WRITE_TOOLS.has("review_bulk_run") &&
    CARD_TOOLS.has("review_bulk_run") &&
    WRITE_TOOLS.has("apply_bulk_changes") &&
    CARD_TOOLS.has("apply_bulk_changes") &&
    CARD_TOOLS.has("explore_topic"),
);
const many = { summary: "x", changes: Array.from({ length: 30 }, (_, index) => ({ id: index + 1, fields: { "System.Title": "t" } })) };
check(
  "risk: bulk apply is medium for a few, high for many or removals",
  assessRisk("apply_bulk_changes", { summary: "x", changes: [{ id: 1, fields: {} }] }).level === "medium" &&
    assessRisk("apply_bulk_changes", many).level === "high" &&
    assessRisk("apply_bulk_changes", { summary: "x", changes: [{ id: 1, fields: { "System.State": "Removed" } }] }).level === "high" &&
    assessRisk("apply_bulk_changes", many).undoable,
);

// ---- Bulk: tools against a stand-in ----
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
const items: Record<number, Record<string, unknown>> = {
  101: {
    "System.Id": 101,
    "System.Title": "Bestellungen exportieren",
    "System.WorkItemType": "User Story",
    "System.State": "New",
    "System.Tags": "export",
    "System.Description": "<p>Als Buchhalter…</p>",
  },
  102: {
    "System.Id": 102,
    "System.Title": "Export orders",
    "System.WorkItemType": "User Story",
    "System.State": "New",
    "System.Description": "",
  },
};
const log: string[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
(globalThis as any).fetch = async (input: string, init: RequestInit = {}) => {
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname);
  log.push(`${init.method || "GET"} ${path}`);
  if (path.endsWith("/_apis/wit/fields"))
    return json({
      value: [
        { referenceName: "Microsoft.VSTS.Common.Priority", name: "Priority", type: "integer" },
        { referenceName: "Microsoft.VSTS.Common.AcceptanceCriteria", name: "AC", type: "html" },
      ],
    });
  if (path.endsWith("/_apis/wit/workitemsbatch")) {
    const body = JSON.parse(String(init.body)) as { ids: number[] };
    return json({ value: body.ids.filter((id) => items[id]).map((id) => ({ id, fields: items[id] })) });
  }
  if (path.endsWith("/_apis/wit/workitems")) {
    const wanted = (url.searchParams.get("ids") || "").split(",").map(Number);
    return json({ value: wanted.filter((id) => items[id]).map((id) => ({ id, fields: items[id] })) });
  }
  if (/\/_apis\/wit\/workitems\/(\d+)$/.test(path) && init.method === "PATCH") {
    const id = Number(/(\d+)$/.exec(path)![1]);
    const ops = JSON.parse(String(init.body)) as { path: string; value: unknown }[];
    for (const op of ops) items[id][op.path.replace("/fields/", "")] = op.value;
    return json({ id, rev: 2, fields: items[id] });
  }
  if (/\/comments$/i.test(path)) return json({ id: 9 });
  if (path.includes("/_apis/projects/") && path.endsWith("/teams")) return json({ value: [{ id: "t1", name: "Fabrikam Team" }] });
  if (path.endsWith("/_apis/wit/workitemtypes"))
    return json({ value: [{ name: "User Story", states: [{ name: "New", category: "Proposed" }] }] });
  return json({ message: `unexpected ${path}` }, 404);
};

(async () => {
  const planned = (await bulkTools.run(toolCtx, "plan_bulk_run", {
    instruction: "Translate titles to English",
    fields: ["System.Title"],
    tags: true,
    ids: [101, 102, 999],
  })) as Record<string, any>;
  check(
    "plan tool: items with content and current values, runId",
    planned.runId &&
      planned.checked === 2 &&
      planned.items[0].current["System.Title"] === "Bestellungen exportieren" &&
      planned.mayChange.tags === true &&
      /review_bulk_run/.test(planned.next),
    planned,
  );
  check(
    "plan tool: needs an instruction and something to change",
    "error" in ((await bulkTools.run(toolCtx, "plan_bulk_run", { instruction: "x", ids: [101] })) as object),
  );

  const reviewed = (await bulkTools.run(toolCtx, "review_bulk_run", {
    runId: planned.runId,
    changes: [
      { id: 101, fields: { "System.Title": "Export orders", "System.State": "Closed" }, addTags: ["translated"], reason: "German title" },
      { id: 102, reason: "already English", skipped: true },
      { id: 555, fields: { "System.Title": "x" }, reason: "outsider" },
    ],
  })) as Record<string, any>;
  check(
    "review tool: before values, disallowed field dropped, outsider reported",
    reviewed.changes.length === 2 &&
      reviewed.changes[0].before["System.Title"] === "Bestellungen exportieren" &&
      !("System.State" in reviewed.changes[0].fields) &&
      reviewed.summary.changed === 1 &&
      reviewed.issues.length === 2,
    reviewed,
  );
  check(
    "review tool: unknown run refused",
    /Unknown runId/.test(((await bulkTools.run(toolCtx, "review_bulk_run", { runId: "nope", changes: [] })) as { error: string }).error),
  );

  const snapshot = await snapshotBefore(ctx, "apply_bulk_changes", {
    summary: "x",
    changes: [{ id: 101, fields: { "System.Title": "Export orders" } }],
  });
  check("undo: snapshot taken for the items of a bulk apply", snapshot?.kind === "workItems" && snapshot.ids.join() === "101");

  const applied = (await bulkTools.run(toolCtx, "apply_bulk_changes", {
    summary: "Bulk run on 1 items",
    changes: [
      { id: 101, fields: { "System.Title": "Export orders" }, addTags: ["translated"], comment: "Translated" },
      { id: 404, fields: { "System.Title": "x" } },
    ],
  })) as Record<string, any>;
  check(
    "apply tool: patches fields and merged tags, comments, reports failures",
    applied.updated === 1 &&
      items[101]["System.Title"] === "Export orders" &&
      items[101]["System.Tags"] === "export; translated" &&
      applied.items[0].comment === true &&
      applied.failed.length === 1,
    { applied, tags: items[101]["System.Tags"] },
  );

  const proposed: unknown[] = [];
  const html = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: { ask: () => undefined, propose: (tool: string, args: unknown) => proposed.push([tool, args]) } },
      React.createElement(ResultCard, { name: "review_bulk_run", content: JSON.stringify(reviewed), collapsed: false }),
    ),
  );
  check(
    "review card: table with before → after, skipped row, apply button for the selected",
    html.includes("Dry run: 2 items") &&
      html.includes("<s>Bestellungen exportieren</s>") &&
      html.includes("Export orders") &&
      html.includes("Nothing to change") &&
      html.includes("Apply 1 changes") &&
      html.includes("+translated"),
    html.slice(0, 400),
  );
  check(
    "done card",
    renderToStaticMarkup(
      React.createElement(ResultCard, { name: "apply_bulk_changes", content: JSON.stringify(applied), collapsed: false }),
    ).includes("1 items updated"),
  );

  // ---- Discovery ----
  const raw = {
    topic: "Customer portal",
    summary: "Portal for order status. Payments are the biggest gap.",
    questions: [
      {
        id: "Users?",
        area: "Users",
        question: "Who uses it?",
        answer: "Existing B2B customers",
        status: "known",
        source: "#4300",
        url: "https://dev.azure.com/x/4300",
      },
      { area: "Scope", question: "Are payments included?", answer: "", status: "known" },
      { area: "Scope", question: "Mobile first?", answer: "Probably desktop first", status: "assumed" },
      { area: "Data", question: "", answer: "x" },
      { area: "Security", question: "How do customers sign in?", status: "open", url: "http://insecure" },
    ],
  };
  const discovery = cleanDiscovery(raw);
  check(
    "discovery: cleaned, known-without-answer becomes open with an issue, empty question dropped, insecure url dropped",
    discovery.discovery?.questions.length === 4 &&
      discovery.discovery.questions[1].status === "open" &&
      discovery.issues.length === 1 &&
      discovery.discovery.questions[3].url === undefined &&
      discovery.discovery.questions[0].id === "users",
    discovery,
  );
  const counts = countByStatus(discovery.discovery!.questions);
  check(
    "discovery: counts and areas",
    counts.known === 1 &&
      counts.assumed === 1 &&
      counts.open === 2 &&
      groupByArea(discovery.discovery!.questions)
        .map((group) => group.area)
        .join() === "Users,Scope,Security",
  );
  const page = wikiContent(discovery.discovery!);
  check(
    "discovery: wiki page with markers and sources",
    page.startsWith("# Customer portal") &&
      page.includes("## Scope") &&
      page.includes("✅ **Who uses it?**") &&
      page.includes("[#4300](https://dev.azure.com/x/4300)") &&
      page.includes("❓ **How do customers sign in?**"),
  );
  const message = draftMessage(
    discovery.discovery!,
    discovery.discovery!.questions.filter((question) => question.status === "open"),
  );
  check(
    "discovery: draft message hands open questions to Intake",
    /Draft work items from these questions/.test(message) &&
      message.includes("[open] Are payments included?") &&
      /skip the clarifying questions/.test(message),
  );
  check("discovery: topic required", !cleanDiscovery({ questions: [] }).discovery);

  const explored = (await discoveryTools.run(toolCtx, "explore_topic", raw)) as Record<string, any>;
  check(
    "discovery tool: counts, wiki path, next",
    explored.counts.open === 2 && explored.wiki.path === "/Discovery/Customer portal" && /card/.test(explored.next),
  );
  const asked: string[] = [];
  const dHtml = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: { ask: (text: string) => asked.push(text), propose: () => undefined } },
      React.createElement(ResultCard, { name: "explore_topic", content: JSON.stringify(explored), collapsed: false }),
    ),
  );
  check(
    "discovery card: title, groups, status chips, open ones preselected, actions",
    dHtml.includes("Discovery: Customer portal") &&
      dHtml.includes("4 questions") &&
      dHtml.includes(">Users<") &&
      dHtml.includes("discovery-status open") &&
      (dHtml.match(/checked=""/g) || []).length === 2 &&
      dHtml.includes("Draft work items from 2 questions") &&
      dHtml.includes("Save to wiki"),
    dHtml.slice(0, 300),
  );

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
