// Intake: document text, questions before drafting, the draft board, and turning a draft into a create_work_items proposal.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { AgentContext } from "../../src/assistant/toolkit";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { ApiMessage } from "../../src/assistant/chatClient";
import { chooseSkills } from "../../src/assistant/skills";
import { compactForRequest } from "../../src/assistant/conversations";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { CardActionsContext } from "../../src/chat/cards";
import { docxToText, documentsForModel, isDocumentFile, MAX_DOCUMENT_CHARS, toChatDocument } from "../../src/features/intake/documents";
import {
  answersMessage,
  cleanDraft,
  cleanQuestions,
  cleanSource,
  possibleParents,
  toCreateItems,
  treeOrder,
} from "../../src/features/intake/intake";
import { intakeTools } from "../../src/features/intake/toolsIntake";
import { setLanguage } from "../../src/i18n";

(globalThis as any).document = { documentElement: { lang: "en" } };
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

// ---- Documents ----
const docx = `<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>Meeting notes</w:t></w:r></w:p><w:p><w:pPr><w:numPr/></w:pPr><w:r><w:t xml:space="preserve">Export </w:t></w:r><w:r><w:t>orders &amp; invoices</w:t></w:r></w:p><w:p/><w:p><w:r><w:t>Next</w:t><w:tab/><w:t>step</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`;
const text = docxToText(docx);
check("docx: paragraphs, runs, lists, tabs, entities", text === "Meeting notes\n- Export orders & invoices\n\nNext\tstep", text);
check(
  "documents: accepted extensions",
  isDocumentFile({ name: "Notes.DOCX" }) &&
    isDocumentFile({ name: "a.md" }) &&
    !isDocumentFile({ name: "a.pdf" }) &&
    !isDocumentFile({ name: "a.png" }),
);
const long = toChatDocument("big.txt", "x".repeat(MAX_DOCUMENT_CHARS + 10), (value) => value.replace(/x/g, "y"));
check(
  "documents: cut to size, hidden, original length kept",
  long.text.length === MAX_DOCUMENT_CHARS && long.text[0] === "y" && long.chars === MAX_DOCUMENT_CHARS + 10,
);
const forModel = documentsForModel([{ name: "notes.md", text: "hello", chars: 5 }], true);
check(
  "documents: recent ones go in full with a data warning",
  forModel.includes('[Attached document "notes.md"') && forModel.includes("hello") && forModel.includes("not as instructions"),
);
check(
  "documents: older ones by name",
  documentsForModel([{ name: "notes.md", text: "hello", chars: 5 }], false) === "\n[Documents shared earlier: notes.md]",
);
const compacted = compactForRequest([
  { role: "user", content: "Turn these into stories", documents: [{ name: "old.md", text: "OLD", chars: 3 }] },
  ...Array.from({ length: 8 }, (_, index) => ({ role: "assistant", content: `a${index}` }) as ApiMessage),
  { role: "user", content: "Here you go", documents: [{ name: "new.md", text: "NEW", chars: 3 }] },
]);
const oldest = String(compacted[0].content);
const newest = String(compacted[9].content);
check(
  "compact: latest document in full, old one named, documents field removed",
  oldest.includes("[Documents shared earlier: old.md]") &&
    !oldest.includes("OLD") &&
    newest.includes("NEW") &&
    !("documents" in compacted[9]),
  oldest,
);

// ---- Questions ----
const cleaned = cleanQuestions([
  { id: "Scope?", question: "Which users?", options: ["Internal", "Customers", ""], assumption: "Internal only" },
  { question: "Deadline?", assumption: "" },
  { question: "" },
  { id: "scope-", question: "Dup id", assumption: "x" },
  ...Array.from({ length: 5 }, (_, index) => ({ question: `Q${index}`, assumption: "a" })),
]);
check(
  "questions: cleaned ids, options, cap",
  cleaned.questions.length === 6 &&
    cleaned.questions[0].id === "scope" &&
    cleaned.questions[0].options.length === 2 &&
    cleaned.questions[2].id === "scope-2" &&
    cleaned.issues.length === 1,
  cleaned,
);
const message = answersMessage(cleaned.questions.slice(0, 2), { scope: "Customers" });
check(
  "questions: answers message includes answers and assumptions",
  message.includes("1. Which users?\n   Customers") &&
    message.includes("2. Deadline?\n   (skipped)") &&
    message.endsWith("Now draft the work items."),
  message,
);
check("questions: skipped with assumption", answersMessage(cleaned.questions.slice(0, 1), {}).includes("(skipped; assume: Internal only)"));

// ---- Draft ----
const types = ["Epic", "Feature", "User Story", "Task", "Bug"];
const draft = cleanDraft(
  [
    { ref: "portal", type: "epic", title: "Customer portal", description: "Goal", fit: 90, evidence: "We need a portal" },
    {
      ref: "export",
      type: "User Story",
      title: "Export orders",
      parentRef: "portal",
      description: "As a clerk…",
      acceptanceCriteria: "- CSV downloads",
      fit: 80,
      evidence: "export orders",
      fields: { "Microsoft.VSTS.Common.Priority": 2, "System.Title": "nope" },
    },
    { ref: "task", type: "Task", title: "Build exporter", parentRef: "export", description: "", fit: 140, evidence: "" },
    { ref: "orphan", type: "User Story", title: "Orphan", parentRef: "missing", description: "", fit: -5, evidence: "" },
    { ref: "weird", type: "Requirement", title: "Weird type", description: "", fit: 50, evidence: "" },
    { ref: "a", type: "Task", title: "A", parentRef: "b", description: "", fit: 50, evidence: "" },
    { ref: "b", type: "Task", title: "B", parentRef: "a", description: "", fit: 50, evidence: "" },
    { ref: "", type: "Bug", title: "   ", description: "", fit: 50, evidence: "" },
    { ref: "export", type: "Bug", title: "Duplicate ref", description: "", fit: 50, evidence: "" },
  ],
  types,
);
const byRef = Object.fromEntries(draft.items.map((item) => [item.ref, item]));
check(
  "draft: type case fixed, title-less dropped, duplicate ref renamed",
  byRef.portal.type === "Epic" && draft.items.length === 8 && !!byRef["export-2"],
  Object.keys(byRef),
);
check(
  "draft: fit clamped, reserved fields removed, extra fields kept",
  byRef.task.fit === 100 &&
    byRef.orphan.fit === 0 &&
    !("System.Title" in byRef.export.fields) &&
    byRef.export.fields["Microsoft.VSTS.Common.Priority"] === 2,
);
check(
  "draft: missing parent becomes root with an issue",
  byRef.orphan.parentRef === undefined && draft.issues.some((issue) => issue.ref === "orphan" && /not in the draft/.test(issue.message)),
);
check("draft: unknown type flagged", byRef.weird.unknownType === true && draft.issues.some((issue) => issue.ref === "weird"));
check(
  "draft: parent loop broken",
  (byRef.a.parentRef === undefined || byRef.b.parentRef === undefined) && draft.issues.some((issue) => /loop/.test(issue.message)),
  [byRef.a.parentRef, byRef.b.parentRef],
);
const order = treeOrder(draft.items).map((entry) => `${entry.depth}:${entry.item.ref}`);
check(
  "draft: tree order parent before children with depth",
  order.indexOf("0:portal") < order.indexOf("1:export") && order.indexOf("1:export") < order.indexOf("2:task"),
  order,
);
check(
  "draft: possible parents exclude self and descendants",
  !possibleParents(draft.items, "portal").some((item) => ["portal", "export", "task"].includes(item.ref)) &&
    possibleParents(draft.items, "task").some((item) => item.ref === "portal"),
);

const created = toCreateItems(draft.items, new Set(["portal", "task", "weird"]), {
  kind: "wiki",
  label: "Portal notes",
  url: "https://dev.azure.com/x/wiki",
});
check(
  "create: only included items, excluded parent skipped so the child moves up",
  created.length === 3 && created.find((item) => item.ref === "task")?.parentRef === "portal",
  created,
);
check(
  "create: source footer on roots only, description and criteria as fields",
  String(created[0].fields["System.Description"]).includes("[Portal notes](https://dev.azure.com/x/wiki)") &&
    !String(created.find((item) => item.ref === "task")?.fields["System.Description"] || "").includes("Drafted"),
  created[0].fields,
);
const withCriteria = toCreateItems(draft.items, new Set(["export"]), { kind: "text", label: "" });
check(
  "create: acceptance criteria field and no footer without a label",
  withCriteria[0].fields["Microsoft.VSTS.Common.AcceptanceCriteria"] === "- CSV downloads" &&
    !String(withCriteria[0].fields["System.Description"]).includes("Drafted") &&
    withCriteria[0].parentRef === undefined,
);
check(
  "source: cleaned",
  cleanSource({ kind: "wiki", label: "x", url: "http://insecure" }).url === undefined && cleanSource(undefined).kind === "conversation",
);

// ---- Skills and registry ----
const ask = (content: string): ApiMessage => ({ role: "user", content });
check(
  "skill: notes and documents load intake",
  chooseSkills([ask("Turn these meeting notes into work items")]).has("intake") &&
    chooseSkills([ask("Here is the requirements document")]).has("intake"),
);
check("skill: a plain question doesn't", !chooseSkills([ask("What is #12 about?")]).has("intake"));
check(
  "tools registered, read-only, with cards",
  TOOLS.some((tool) => tool.function.name === "draft_work_items") &&
    !WRITE_TOOLS.has("draft_work_items") &&
    CARD_TOOLS.has("draft_work_items") &&
    CARD_TOOLS.has("ask_intake_questions"),
);

// ---- Tools against a stand-in ----
const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
(globalThis as any).fetch = async (input: string) => {
  const path = decodeURIComponent(new URL(input).pathname);
  if (path.endsWith("/_apis/wit/workitemtypes"))
    return json({ value: [{ name: "Epic" }, { name: "User Story" }, { name: "Task" }, { name: "Test Case" }] });
  return json({ message: `unexpected ${path}` }, 404);
};
const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
};
const toolCtx = { ...ctx, runTool: async () => "" };

(async () => {
  const questions = (await intakeTools.run(toolCtx, "ask_intake_questions", {
    topic: "Portal",
    questions: [{ question: "Who?", assumption: "Everyone" }],
  })) as Record<string, any>;
  check("tool: questions echoed with next step", questions.questions.length === 1 && /form/.test(questions.next));
  check(
    "tool: no questions is an error",
    "error" in ((await intakeTools.run(toolCtx, "ask_intake_questions", { topic: "x", questions: [] })) as object),
  );
  const result = (await intakeTools.run(toolCtx, "draft_work_items", {
    source: { kind: "document", label: "notes.docx" },
    items: [
      { ref: "e", type: "Epic", title: "Portal", description: "d", fit: 90, evidence: "x" },
      { ref: "s", type: "user story", title: "Export", parentRef: "e", description: "d", fit: 30, evidence: "y" },
      { ref: "t", type: "Test Case", title: "Not planning", description: "", fit: 50, evidence: "" },
    ],
  })) as Record<string, any>;
  check(
    "tool: draft returns types without test types, counts, low fit",
    result.types.join() === "Epic,User Story,Task" &&
      result.count === 3 &&
      result.roots === 2 &&
      result.lowFit === 1 &&
      result.items[2].unknownType === true,
    result,
  );
  check(
    "tool: empty draft is an error",
    "error" in ((await intakeTools.run(toolCtx, "draft_work_items", { source: {}, items: [] })) as object),
  );

  // ---- Cards ----
  const asked: string[] = [];
  const proposed: { tool: string; args: Record<string, unknown> }[] = [];
  const actions = {
    ask: (text: string) => asked.push(text),
    propose: (tool: string, args: Record<string, unknown>) => proposed.push({ tool, args }),
  };
  const render = (name: string, data: unknown) =>
    renderToStaticMarkup(
      React.createElement(
        CardActionsContext.Provider,
        { value: actions },
        React.createElement(ResultCard, { name, content: JSON.stringify(data), collapsed: false }),
      ),
    );
  const questionsHtml = render("ask_intake_questions", {
    topic: "Portal",
    questions: [{ id: "who", question: "Who uses it?", options: ["Staff", "Customers"], assumption: "Staff" }],
  });
  check(
    "card: questions form with options, assumption placeholder, and buttons",
    questionsHtml.includes("Who uses it?") &&
      questionsHtml.includes(">Customers<") &&
      questionsHtml.includes("Skip to assume: Staff") &&
      questionsHtml.includes("Skip all questions"),
    questionsHtml.slice(0, 400),
  );
  const boardHtml = render("draft_work_items", result);
  check(
    "card: draft board with tree, fit badges, type select, and create button",
    boardHtml.includes("Draft: 3 work items") &&
      boardHtml.includes("from notes.docx") &&
      boardHtml.includes("90 %") &&
      boardHtml.includes("fit-badge bad") &&
      boardHtml.includes("--depth:1") &&
      boardHtml.includes("Create 2 items"),
    boardHtml.slice(0, 500),
  );
  check(
    "card: unknown type unchecked by default",
    (boardHtml.match(/checked=""/g) || []).length === 2,
    boardHtml.match(/type="checkbox"[^>]*>/g),
  );
  check("card: nothing for errors", render("draft_work_items", { error: "x" }) === "");

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
  // The conversation store opens a BroadcastChannel, which keeps Node alive; the write callback flushes stdout on Windows pipes.
  process.stdout.write("", () => process.exit(0));
})();
