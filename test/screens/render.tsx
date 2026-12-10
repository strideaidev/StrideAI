// Renders the new cards with realistic data to HTML files, so screenshots for the overview come from the real components.
// Run: node test/screens/build.js  (builds this file with the test webpack setup, runs it, and screenshots the pages)
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as fs from "fs";
import * as path from "path";
import { CardActionsContext } from "../../src/chat/cards";
import { ResultCard } from "../../src/chat/resultCard";
import { TeammateBar } from "../../src/features/teammates/teammateBar";
import { UploadCard } from "../../src/features/backlogDesign/uploadCard";
import { ChatWelcome } from "../../src/chat/chatWelcome";
import { Composer } from "../../src/chat/composer";
import { StartScreen } from "../../src/chat/startScreen";
import { LibraryEditor } from "../../src/features/teammates/libraryEditor";
import { HealthTab } from "../../src/features/health/healthTab";
import { BUILT_IN_LENSES, scoreItem, summarizeHealth } from "../../src/features/health/lenses";
import { KNOWN_NAMES } from "../../src/features/teammates/useTeammates";
import { Teammate } from "../../src/features/teammates/spec";
import { setLanguage } from "../../src/i18n";
import { cleanWireframe, layoutScreen, toSvg } from "../../src/features/wireframe/wireframe";
import { StudioPanel } from "../../src/features/studio/studioPanel";
import { availableLenses } from "../../src/features/health/lenses";
import { WorkbenchPanel } from "../../src/features/workbench/workbenchPanel";
import { WhyPanel } from "../../src/chat/turns";
import { FeaturesTab } from "../../src/features/switchboard/featuresTab";
import { DeskPanel } from "../../src/features/desk/deskPanel";
import { parseDuty } from "../../src/features/desk/desk";
import { TeamPage } from "../../src/features/team/teamPage";
import { COMPATIBLE_PRESETS } from "../../src/settings/presets";
import { t } from "../../src/i18n";
import { RoleReportView } from "../../src/features/rolePacks/reportView";
import { ROLE_FEATURES } from "../../src/features/rolePacks/catalog";
import { ROLE_LABELS } from "../../src/features/rolePacks/labels";
import { impactLevel } from "../../src/features/impact/impact";
import { parseQuality, TARGET_SCORE } from "../../src/features/health/itemQuality";
import { runQualityAnalysis } from "../../src/features/quality/analytics";
import { runDeliveryAnalysis } from "../../src/features/delivery/analytics";
import { runPortfolioAnalysis } from "../../src/features/portfolio/analytics";

(globalThis as any).document = { documentElement: { lang: "en" } };
setLanguage("en");

const out = path.join(__dirname, "screens");
fs.mkdirSync(out, { recursive: true });
const css = fs.readFileSync(path.join(__dirname, "..", "..", "..", "src", "style.css"), "utf8");
const project = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const actions = { ask: () => undefined, propose: () => undefined };
const url = (id: number) => `https://dev.azure.com/contoso/Fabrikam/_workitems/edit/${id}`;

function page(name: string, body: React.ReactNode, width = 820) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${css}
html,body{margin:0;background:#fff}
.shot{width:${width}px;padding:16px;box-sizing:border-box}
.shot .thread-inner{max-width:none}
</style></head><body><div class="shot">${renderToStaticMarkup(
    <CardActionsContext.Provider value={actions}>{body}</CardActionsContext.Provider>,
  )}</div></body></html>`;
  fs.writeFileSync(path.join(out, `${name}.html`), html);
}

const card = (name: string, data: unknown) => <ResultCard name={name} content={JSON.stringify(data)} collapsed={false} />;

// ---- Teammates: chips above the message box ----
const source = (id: string) => ({
  repository: "Fabrikam",
  repositoryId: "r1",
  path: `/.strideai/agents/${id}/agent.md`,
  commit: "a1b2c3d4e5f6",
});
const teammates: Teammate[] = [
  {
    id: "product-owner",
    name: "Product Owner",
    description: "Keeps the backlog valuable, ordered, and ready for the team",
    instructions: "",
    skills: ["backlog"],
    language: "",
    source: source("product-owner"),
  },
  {
    id: "architect",
    name: "Architect",
    description: "Reviews designs, dependencies, and technical risk",
    instructions: "",
    tools: ["get_work_item", "read_file"],
    skills: [],
    language: "",
    source: source("architect"),
  },
  {
    id: "qa-lead",
    name: "QA Lead",
    description: "Plans testing and writes test cases",
    instructions: "",
    skills: ["tests"],
    language: "",
    source: source("qa-lead"),
  },
  {
    id: "release-manager",
    name: "Release Manager",
    description: "Prepares releases and writes release notes",
    instructions: "",
    skills: ["pipelines"],
    language: "",
    source: source("release-manager"),
  },
];
page("teammates-bar", <TeammateBar teammates={teammates} active="architect" disabled={false} onChange={() => undefined} />, 780);

// ---- The chat start: three ways in, the role row and the role's suggestions, with the labelled message box ----
const startSuggestions = (["suggestExplain", "suggestBreakdown", "suggestStandup", "suggestHealth"] as const).map((name) => ({
  key: `${name}Title`,
  title: t(`${name}Title`),
  detail: t(`${name}Detail`),
  prompt: t(`${name}Prompt`),
  team: false,
}));
page(
  "start-screen",
  <>
    <ChatWelcome
      firstName="Jordan"
      intro={t("startIntro")}
      onCheckSetup={() => undefined}
      hasModels
      onSetUp={() => undefined}
      onSaveKey={() => Promise.resolve(true)}
    >
      <StartScreen
        suggested={startSuggestions}
        role="scrumMaster"
        onRole={() => undefined}
        onPick={() => undefined}
        onAsk={() => undefined}
        onUpload={() => undefined}
        onUploadHelp={() => undefined}
        onWorkbench={() => undefined}
        onExplore={() => undefined}
      />
    </ChatWelcome>
    <Composer
      project={project}
      value=""
      onChange={() => undefined}
      images={[]}
      onImages={() => undefined}
      documents={[]}
      onDocuments={() => undefined}
      onSend={() => undefined}
      onStop={() => undefined}
      enabled
      running={false}
      canStop={false}
      prompts={[]}
      inputRef={React.createRef<HTMLTextAreaElement>()}
      onError={() => undefined}
      onExplore={() => undefined}
      placeholder={t("startPlaceholder")}
      label={t("startComposerLabel")}
    />
  </>,
  900,
);

// ---- Backlog from a document: the upload card on the chat start, with its help open ----
page("upload-card", <UploadCard helpOpen onFiles={() => undefined} />, 780);

// ---- Teammates: project library in Settings ----
const files = [
  {
    id: "agent:product-owner",
    kind: "agent" as const,
    content: "---\nname: Product Owner\n---\n…",
    updatedAt: Date.UTC(2026, 10, 10),
    updatedBy: "Ada Lovelace",
  },
  {
    id: "agent:architect",
    kind: "agent" as const,
    content: "---\nname: Architect\ntools: read-only\n---\n…",
    updatedAt: Date.UTC(2026, 10, 9),
    updatedBy: "Grace Hopper",
  },
  {
    id: "skill:story-splitting",
    kind: "skill" as const,
    content: "---\nmatch: [split]\n---\n…",
    updatedAt: Date.UTC(2026, 10, 8),
    updatedBy: "Ada Lovelace",
  },
];
page(
  "teammates-library",
  <div className="settings">
    <div className="settings-inner">
      <LibraryEditor project={project} userName="Ada Lovelace" files={files} known={KNOWN_NAMES} canManage onChanged={() => undefined} />
    </div>
  </div>,
  900,
);

// ---- Backlog Health scorecard ----
const testable = BUILT_IN_LENSES.find((lens) => lens.id === "testable")!;
const scores = (values: Record<string, [number, string]>, id: number, note: string) =>
  scoreItem(
    testable,
    id,
    testable.criteria.map((criterion) => ({
      criterion: criterion.id,
      score: values[criterion.id]?.[0] ?? 2,
      evidence: values[criterion.id]?.[1] ?? "",
    })),
    note,
  );
const items = [
  {
    ...scores(
      {
        present: [3, "Four Given/When/Then criteria"],
        "one-behaviour": [3, "Each criterion checks one result"],
        observable: [3, "'a CSV with one row per order downloads'"],
        unhappy: [1, "No criterion for an empty order list or a failed export"],
        measurable: [2, "'within 5 seconds for 10,000 orders'"],
        vocabulary: [3, "Uses 'order' and 'reconciliation' like the description"],
      },
      4312,
      "Add criteria for the empty list and for a failed export.",
    ),
    title: "Export orders as CSV for reconciliation",
    type: "User Story",
    state: "New",
  },
  {
    ...scores(
      {
        present: [3, "Three criteria listed"],
        "one-behaviour": [2, "'Validates and saves' bundles two checks"],
        observable: [2, "'works for all users' is not observable"],
        unhappy: [0, "Only the happy path is described"],
        measurable: [1, "No limits given for file size"],
        vocabulary: [2, "'Customer' and 'client' used for the same thing"],
      },
      4318,
      "Split 'validates and saves', and say what happens with an invalid file.",
    ),
    title: "Upload supplier price list",
    type: "User Story",
    state: "New",
  },
  {
    ...scores(
      {
        present: [0, "No acceptance criteria"],
        "one-behaviour": [0, ""],
        observable: [0, ""],
        unhappy: [0, ""],
        measurable: [0, ""],
        vocabulary: [1, "Title only"],
      },
      4320,
      "Write acceptance criteria; the description is one sentence.",
    ),
    title: "Fix login",
    type: "Bug",
    state: "Active",
  },
  {
    ...scores(
      {
        present: [3, "Six criteria"],
        "one-behaviour": [3, ""],
        observable: [3, "Each names what the user sees"],
        unhappy: [3, "Covers timeout, wrong password, locked account"],
        measurable: [3, "'locks after 5 attempts within 10 minutes'"],
        vocabulary: [3, ""],
      },
      4299,
      "Nothing to fix.",
    ),
    title: "Lock account after repeated failed sign-ins",
    type: "User Story",
    state: "Ready",
  },
  {
    ...scores(
      {
        present: [2, "Two criteria, one is a question"],
        "one-behaviour": [2, ""],
        observable: [1, "'should feel fast'"],
        unhappy: [1, "Mentions errors without saying which"],
        measurable: [0, "'fast' has no number"],
        vocabulary: [2, ""],
      },
      4325,
      "Replace 'should feel fast' with a measured limit, and list the errors.",
    ),
    title: "Faster search in the order list",
    type: "User Story",
    state: "New",
  },
].map((item) => ({
  ...item,
  url: url(item.id),
  weakNames: item.weak.map((id) => testable.criteria.find((criterion) => criterion.id === id)?.name || id),
}));
page(
  "health-scorecard",
  card("score_backlog_health", {
    lens: {
      id: testable.id,
      name: testable.name,
      criteria: testable.criteria.map((criterion) => ({ id: criterion.id, name: criterion.name, weight: criterion.weight })),
    },
    scope: "sprint:Fabrikam\\Sprint 24",
    summary: summarizeHealth(testable, items),
    previous: { at: Date.UTC(2026, 9, 27), average: 51, count: 5 },
    items,
  }),
);

// ---- Quality Lens: one item through INVEST ----
const invest = BUILT_IN_LENSES.find((lens) => lens.id === "invest")!;
const qualityText = {
  title: "Export orders as CSV for reconciliation",
  description:
    "As a finance analyst I want to export the orders of a period as a CSV file so that I can reconcile them with the ledger without copying rows by hand. The export uses the filters of the order list. It needs the new totals endpoint of the Payments service.",
  criteria:
    "Given I filtered the order list by a period, when I select Export, then a CSV file downloads with one row per order.\nThe file has the columns order number, date, customer, net, tax and total.",
};
const qualityAnswer = parseQuality(
  {
    summary:
      "The value and the happy path are clear. It depends on an endpoint that isn't there yet, and nothing says what happens when the export fails or is very large.",
    criteria: [
      {
        id: "independent",
        score: 1,
        reason: "It waits for the totals endpoint of another team, and the dependency isn't linked.",
        quotes: ["It needs the new totals endpoint of the Payments service."],
        gap: "The dependency has no item or date.",
        fix: {
          field: "description",
          text: "Depends on the totals endpoint of the Payments team; until it ships, totals are computed in the web app.",
        },
      },
      {
        id: "negotiable",
        score: 3,
        reason: "It states the need and leaves the solution to the team.",
        quotes: ["The export uses the filters of the order list."],
      },
      {
        id: "valuable",
        score: 3,
        reason: "It says who gains what.",
        quotes: ["so that I can reconcile them with the ledger without copying rows by hand"],
      },
      {
        id: "estimable",
        score: 2,
        reason: "The scope is clear, but the size of an export is open.",
        quotes: ["the orders of a period"],
        gap: "No limit on the number of orders in one export.",
        fix: { field: "description", text: "An export holds at most 50,000 orders; a larger period asks the analyst to narrow it." },
      },
      {
        id: "small",
        score: 2,
        reason: "One screen and one file, but the fallback for totals adds work.",
        quotes: [],
        gap: "The fallback isn't split off.",
      },
      {
        id: "testable",
        score: 1,
        reason: "Only the happy path can be checked.",
        quotes: ["then a CSV file downloads with one row per order"],
        gap: "No scenario for an empty period or a failed export.",
        fix: {
          field: "criteria",
          text: "Given the period has no orders, when I select Export, then I see a message and no file downloads.\nGiven the export fails, when I select Export, then I see what went wrong and can try again.",
        },
      },
    ],
  },
  invest,
  qualityText,
);
page(
  "quality-lens",
  card("check_item_quality", {
    item: { id: 4312, type: "User Story", title: qualityText.title, state: "Active", url: url(4312) },
    lens: {
      id: invest.id,
      name: invest.name,
      description: invest.description,
      source: invest.source,
      kind: invest.kind,
      allowNa: !!invest.allowNa,
      criteria: invest.criteria.map((criterion) => ({ id: criterion.id, name: criterion.name, weight: criterion.weight })),
    },
    lenses: availableLenses({ lenses: [], hidden: [] }).map((entry) => ({ id: entry.id, name: entry.name })),
    ...qualityAnswer,
    target: TARGET_SCORE,
    previous: {
      at: Date.UTC(2026, 10, 24),
      percent: 51,
      scores: { independent: 1, negotiable: 2, valuable: 3, estimable: 1, small: 2, testable: 0 },
    },
    text: qualityText,
    html: { description: `<div>${qualityText.description}</div>`, criteria: `<div>${qualityText.criteria.replace(/\n/g, "<br>")}</div>` },
    refs: { title: "System.Title", description: "System.Description", criteria: "Microsoft.VSTS.Common.AcceptanceCriteria" },
    calls: 1,
  }),
  900,
);

// ---- Features switchboard ----
page(
  "features-tab",
  <div className="settings">
    <div className="settings-inner">
      <FeaturesTab
        features={{ off: ["safe", "estimation", "security"], studio: true, workbench: true, desk: true }}
        onChange={() => undefined}
      />
    </div>
  </div>,
  900,
);

// ---- Backlog Health settings ----
page(
  "health-lenses",
  <div className="settings">
    <div className="settings-inner">
      <HealthTab
        health={{
          lenses: [
            {
              id: "bug-report",
              name: "Good bug report",
              description: "What a bug needs before the team picks it up",
              criteria: [
                { id: "repro", name: "Repro steps", ask: "Are there numbered steps someone else can follow?", weight: 3 },
                { id: "expected", name: "Expected vs actual", ask: "Does it say what should happen and what happens instead?", weight: 3 },
                { id: "env", name: "Environment", ask: "Browser, version, account type, or device?", weight: 2 },
              ],
            },
          ],
          hidden: ["worth-doing"],
        }}
        onChange={() => undefined}
      />
    </div>
  </div>,
  900,
);

// ---- Intake: questions ----
page(
  "intake-questions",
  card("ask_intake_questions", {
    topic: "Customer portal kick-off notes, 10 Nov",
    questions: [
      {
        id: "users",
        question: "Who uses the portal in the first release?",
        options: ["Existing customers", "Resellers", "Both"],
        assumption: "Existing customers only",
      },
      {
        id: "payments",
        question: "Are online payments part of this scope?",
        options: ["Yes", "No, later"],
        assumption: "No; invoices stay as they are",
      },
      {
        id: "mobile",
        question: "Does it need to work on phones from day one?",
        options: ["Yes", "Desktop first"],
        assumption: "Desktop first, responsive later",
      },
    ],
  }),
);

// ---- Intake: draft board ----
page(
  "intake-draft",
  card("draft_work_items", {
    source: { kind: "document", label: "Portal kick-off notes.docx" },
    types: ["Epic", "Feature", "User Story", "Task", "Bug"],
    items: [
      {
        ref: "portal",
        type: "Epic",
        title: "Customer self-service portal",
        description: "Customers see orders, invoices, and shipments without calling support.",
        fit: 95,
        evidence: '"Customers should stop calling us for order status"',
        fields: {},
      },
      {
        ref: "orders",
        type: "Feature",
        title: "Order tracking",
        parentRef: "portal",
        description: "Current and past orders with status and shipment links.",
        fit: 90,
        evidence: '"Show where each order is, with the carrier link"',
        fields: {},
      },
      {
        ref: "list",
        type: "User Story",
        title: "See my open orders with their status",
        parentRef: "orders",
        description: "As a customer I want to see my open orders so that I know what is on the way.",
        acceptanceCriteria:
          "- Given 3 open orders, when I open Orders, then I see all 3 with status and expected date\n- Given no open orders, then I see 'No open orders' and a link to past orders",
        fit: 88,
        evidence: '"They mostly ask: where is my order?"',
        fields: {},
      },
      {
        ref: "track",
        type: "User Story",
        title: "Open the carrier tracking page from an order",
        parentRef: "orders",
        description: "",
        acceptanceCriteria: "- Given an order with a tracking number, when I select Track, then the carrier page opens in a new tab",
        fit: 72,
        evidence: '"with the carrier link"',
        fields: {},
      },
      {
        ref: "invoices",
        type: "Feature",
        title: "Invoices and payments",
        parentRef: "portal",
        description: "Download invoices as PDF.",
        fit: 60,
        evidence: '"invoices too, maybe payments later"',
        fields: {},
      },
      {
        ref: "pay",
        type: "User Story",
        title: "Pay an open invoice by card",
        parentRef: "invoices",
        description: "",
        fit: 25,
        evidence: 'Not in the notes; inferred from "payments later"',
        fields: {},
      },
      {
        ref: "perf",
        type: "User Story",
        title: "Order list loads within 2 seconds for 500 orders",
        parentRef: "orders",
        description: "Non-functional requirement.",
        fit: 35,
        evidence: "Inferred: no performance target in the notes",
        fields: {},
      },
    ],
    issues: [],
  }),
);

// ---- Visualize: diagram card ----
const flow = `flowchart LR
  A["#4312 Export orders as CSV"] --> B{"Orders selected?"}
  B -->|yes| C["Build CSV"]
  B -->|no| D["Show 'nothing to export'"]
  C --> E["Download starts"]
  C --> F["Log export in audit trail"]`;
page(
  "visualize-diagram",
  card("draw_diagram", {
    title: "Order export flow",
    kind: "flowchart",
    mermaid: flow,
    lines: 6,
    note: "Drawn from the story and its acceptance criteria; the failure path for a broken download is not described in the item.",
    issues: [],
    workItems: [{ label: "#4312", url: url(4312) }],
    wiki: { path: "/Diagrams/Flowchart/Order export flow", content: "" },
  }),
);

// ---- Wireframe card ----
const wf = cleanWireframe({
  title: "Customer portal",
  screens: [
    {
      id: "orders",
      name: "Order list",
      size: "desktop",
      regions: [
        {
          type: "header",
          components: [
            { type: "heading", label: "Fabrikam Portal", span: 6 },
            { type: "search", span: 4 },
            { type: "avatar", label: "Ada", span: 2 },
          ],
        },
        { type: "nav", components: [{ type: "tabs", items: ["Orders", "Invoices", "Shipments", "Account"] }] },
        {
          type: "sidebar",
          components: [
            { type: "list", label: "Status", items: ["Open", "Shipped", "Delivered", "Cancelled"] },
            { type: "checkbox", items: ["Only mine", "With issues"] },
          ],
        },
        {
          type: "content",
          components: [
            { type: "heading", label: "Open orders" },
            { type: "button", items: ["Export CSV", "New order"], primary: true, note: "Export comes from #4312; New order is inferred" },
            { type: "table", columns: ["Order", "Customer", "Status", "Expected"], rows: 5 },
            { type: "chart", label: "Orders per week", span: 6 },
            { type: "card", label: "Late orders", items: ["3 late", "Oldest: 12 days"], span: 6 },
          ],
        },
      ],
      next: ["detail"],
    },
    {
      id: "detail",
      name: "Order detail",
      size: "phone",
      regions: [
        { type: "header", components: [{ type: "heading", label: "Order 1042" }] },
        {
          type: "content",
          components: [
            { type: "badge", label: "Shipped" },
            { type: "text", label: "Expected on 14 Nov. Left the warehouse yesterday." },
            { type: "image", label: "Map" },
            { type: "button", label: "Track shipment", primary: true },
            { type: "link", label: "Report a problem" },
          ],
        },
      ],
    },
  ],
}).wireframe!;
page(
  "wireframe-card",
  card("draft_wireframe", {
    title: wf.title,
    screens: wf.screens.map((screen) => {
      const drawing = layoutScreen(screen);
      return { ...screen, width: drawing.width, height: drawing.height, notes: drawing.notes, svg: toSvg(screen, drawing) };
    }),
    issues: [],
    workItems: [{ id: 4312, url: url(4312) }],
  }),
  1180,
);

// ---- Local model presets on a compatible connection ----
page(
  "local-presets",
  <div className="settings">
    <div className="settings-inner">
      <section className="card">
        <div className="connection">
          <div className="connection-head">
            <span className="provider-badge">{t("providerCompatible")}</span>
            <input className="input" defaultValue="Ollama" aria-label="Connection name" readOnly />
          </div>
          <p className="hint">{t("providerHintCompatible")}</p>
          <div className="preset-row" role="group" aria-label={t("presetTitle")}>
            <span className="hint">{t("presetTitle")}</span>
            {COMPATIBLE_PRESETS.map((preset) => (
              <button type="button" key={preset.id} className={`chip ${preset.id === "ollama" ? "on" : ""}`}>
                {preset.name}
              </button>
            ))}
            <small className="preset-note">{t("presetOllamaNote")}</small>
          </div>
          <div className="field">
            <label htmlFor="endpoint-shot">{t("endpoint")}</label>
            <input id="endpoint-shot" className="input" type="url" defaultValue="http://localhost:11434/v1" readOnly />
          </div>
        </div>
      </section>
    </div>
  </div>,
  900,
);

// ---- Bulk Run dry run ----
page(
  "bulk-review",
  card("review_bulk_run", {
    runId: "run-1",
    instruction: "Translate the titles to English and tag what you translated",
    mayChange: { fields: ["System.Title"], comments: false, tags: true },
    summary: { items: 4, changed: 3, skipped: 1, fieldChanges: 3, comments: 0, tagChanges: 3 },
    issues: [],
    changes: [
      {
        id: 4301,
        title: "Bestellungen als CSV exportieren",
        url: url(4301),
        fields: { "System.Title": "Export orders as CSV" },
        before: { "System.Title": "Bestellungen als CSV exportieren" },
        addTags: ["translated"],
        reason: "German title",
        currentTags: "",
      },
      {
        id: 4302,
        title: "Lieferantenpreisliste hochladen",
        url: url(4302),
        fields: { "System.Title": "Upload supplier price list" },
        before: { "System.Title": "Lieferantenpreisliste hochladen" },
        addTags: ["translated"],
        reason: "German title",
        currentTags: "",
      },
      {
        id: 4303,
        title: "Sipariş listesinde arama",
        url: url(4303),
        fields: { "System.Title": "Search in the order list" },
        before: { "System.Title": "Sipariş listesinde arama" },
        addTags: ["translated"],
        reason: "Turkish title",
        currentTags: "",
      },
      {
        id: 4299,
        title: "Lock account after repeated failed sign-ins",
        url: url(4299),
        fields: {},
        before: {},
        reason: "Already English",
        skipped: true,
        currentTags: "",
      },
    ],
  }),
  900,
);

// ---- Discovery ----
page(
  "discovery-card",
  card("explore_topic", {
    topic: "Customer self-service portal",
    summary: "The portal shows order status and invoices to B2B customers. Sign-in and payments are the biggest open questions.",
    counts: { known: 3, assumed: 2, open: 3 },
    issues: [],
    wiki: { path: "/Discovery/Customer self-service portal", content: "" },
    questions: [
      {
        id: "who",
        area: "Users",
        question: "Who uses the portal?",
        answer: "Existing B2B customers; about 1,200 accounts.",
        status: "known",
        source: "#4300 Customer portal epic",
        url: url(4300),
      },
      {
        id: "volume",
        area: "Users",
        question: "How many users at once?",
        answer: "Peaks of ~150 during month-end invoicing, extrapolated from support call volume.",
        status: "assumed",
        source: "assumption",
      },
      { id: "scope", area: "Scope", question: "Are online payments in the first release?", answer: "", status: "open" },
      {
        id: "orders",
        area: "Scope",
        question: "Which order data is shown?",
        answer: "Status, expected date, carrier tracking link.",
        status: "known",
        source: "Wiki: Portal kick-off notes",
      },
      { id: "signin", area: "Security", question: "How do customers sign in?", answer: "", status: "open" },
      {
        id: "gdpr",
        area: "Security",
        question: "Does the portal store personal data beyond what the ERP has?",
        answer: "No; it reads from the ERP and stores only session data.",
        status: "assumed",
        source: "assumption",
      },
      { id: "ops", area: "Operations", question: "Who is on call when the portal is down?", answer: "", status: "open" },
      {
        id: "success",
        area: "Success",
        question: "How is success measured?",
        answer: "Fewer 'where is my order' calls: target −40 % in six months.",
        status: "known",
        source: "#4300 Customer portal epic",
        url: url(4300),
      },
    ],
  }),
  900,
);

// ---- Change impact ----
page(
  "impact-card",
  card("assess_change_impact", {
    change: "Change the CSV export format",
    roots: [
      {
        id: 4312,
        title: "Export orders as CSV for reconciliation",
        type: "User Story",
        state: "Active",
        area: "Fabrikam\\Web",
        iteration: "Fabrikam\\Sprint 24",
        url: url(4312),
      },
    ],
    items: [
      {
        id: 4330,
        title: "Monthly reconciliation report",
        type: "User Story",
        state: "Active",
        stateCategory: "InProgress",
        assignedTo: "Grace Hopper",
        area: "Fabrikam\\Finance",
        iteration: "Fabrikam\\Sprint 25",
        via: "successor",
        distance: 1,
        url: url(4330),
      },
      {
        id: 4313,
        title: "Build CSV exporter",
        type: "Task",
        state: "Active",
        stateCategory: "InProgress",
        assignedTo: "Ada Lovelace",
        area: "Fabrikam\\Web",
        iteration: "Fabrikam\\Sprint 24",
        via: "child",
        distance: 1,
        url: url(4313),
      },
      {
        id: 4314,
        title: "Document the export columns",
        type: "Task",
        state: "New",
        stateCategory: "Proposed",
        area: "Fabrikam\\Web",
        iteration: "Fabrikam\\Sprint 24",
        via: "child",
        distance: 1,
        url: url(4314),
      },
      {
        id: 4401,
        title: "Export 10 orders downloads a CSV with 10 rows",
        type: "Test Case",
        state: "Ready",
        via: "testedBy",
        distance: 1,
        url: url(4401),
      },
      {
        id: 4402,
        title: "Export with no orders shows an empty state",
        type: "Test Case",
        state: "Ready",
        via: "testedBy",
        distance: 1,
        url: url(4402),
      },
      {
        id: 4300,
        title: "Customer self-service portal",
        type: "Feature",
        state: "Active",
        stateCategory: "InProgress",
        area: "Fabrikam\\Web",
        via: "parent",
        distance: 1,
        url: url(4300),
      },
      {
        id: 4335,
        title: "Import reconciliation CSV into the ledger",
        type: "Task",
        state: "New",
        stateCategory: "Proposed",
        area: "Fabrikam\\Finance",
        iteration: "Fabrikam\\Sprint 25",
        via: "child",
        distance: 2,
        url: url(4335),
      },
    ].map((item) => ({ ...item, level: impactLevel(item) })),
    artifacts: [{ kind: "pullRequest", id: "88", label: "PR !88", url: "https://dev.azure.com/contoso/Fabrikam/_git/web/pullrequest/88" }],
    byKind: { successor: 1, child: 3, testedBy: 2, parent: 1, pullRequest: 1 },
    risks: [
      { level: "high", text: "2 linked items are in progress and may build on the current behaviour.", ids: [4330, 4313] },
      { level: "high", text: "1 item depends on this one (successor links).", ids: [4330] },
      { level: "medium", text: "2 test cases cover this; they need a re-run after the change.", ids: [4401, 4402] },
      { level: "medium", text: "2 linked items belong to another area path, so another team is affected.", ids: [4330, 4335] },
      { level: "medium", text: "1 pull request is linked; check whether it is merged before changing the scope.", ids: [] },
    ],
    truncated: false,
  }),
  900,
);

// ---- Grounding sources: card open, via the SourcesCard body (the card starts collapsed in the chat) ----
page(
  "knowledge-sources",
  card("search_sources", {
    query: "how do we roll back a deployment",
    hits: [
      {
        docId: "wiki:/Architecture/Deployment",
        title: "Deployment",
        url: "https://dev.azure.com/contoso/Fabrikam/_wiki/wikis/Fabrikam.wiki/Deployment",
        heading: "Architecture › Deployment › Rollback",
        excerpt:
          "Every release goes to the blue slot first and is swapped after the smoke tests pass. A rollback is the same swap in reverse and takes under five minutes; the on-call engineer runs the Rollback pipeline with the previous build number.",
        score: 7.4,
      },
      {
        docId: "repo:platform:/docs/adr/007-blue-green.md",
        title: "platform/docs/adr/007-blue-green.md",
        url: "https://dev.azure.com/contoso/Fabrikam/_git/platform?path=%2Fdocs%2Fadr%2F007-blue-green.md",
        heading: "ADR 7: Blue-green deployments › Decision",
        excerpt:
          "We deploy to two slots and swap, instead of in-place updates, so that a failed release can be undone without a redeploy. Database migrations must stay backward compatible for one release.",
        score: 5.9,
      },
      {
        docId: "wiki:/Process/Incident runbook",
        title: "Incident runbook",
        url: "https://dev.azure.com/contoso/Fabrikam/_wiki/wikis/Fabrikam.wiki/Incident-runbook",
        heading: "Incident runbook › Severity 1",
        excerpt:
          "…If a release caused the incident, roll back first and investigate second. Post the rollback in #ops with the build number and the reason.",
        score: 3.1,
      },
    ],
    searched: { documents: 42, passages: 318 },
    issues: [],
    open: true,
  }),
  900,
);

// ---- Rewrite with diff ----
page(
  "rewrite-card",
  card("propose_rewrite", {
    workItemId: 4312,
    title: "Export orders",
    type: "User Story",
    url: url(4312),
    intent: "Sharper persona, measurable acceptance criteria",
    rewrites: [
      {
        field: "System.Title",
        before: "Export orders",
        after: "Export filtered orders as CSV",
        diff: [
          { kind: "same", text: "Export " },
          { kind: "added", text: "filtered " },
          { kind: "same", text: "orders" },
          { kind: "added", text: " as CSV" },
        ],
        changed: 55,
      },
      {
        field: "System.Description",
        before: "As a user I want to export orders so I can work with them in Excel.",
        after:
          "As a sales rep I want to export the currently filtered orders as CSV so that I can reconcile them in Excel without copying rows by hand.",
        diff: [
          { kind: "same", text: "As a " },
          { kind: "removed", text: "user" },
          { kind: "added", text: "sales rep" },
          { kind: "same", text: " I want to export " },
          { kind: "added", text: "the currently filtered " },
          { kind: "same", text: "orders " },
          { kind: "added", text: "as CSV " },
          { kind: "same", text: "so " },
          { kind: "added", text: "that " },
          { kind: "same", text: "I can " },
          { kind: "removed", text: "work with them" },
          { kind: "added", text: "reconcile them" },
          { kind: "same", text: " in Excel" },
          { kind: "added", text: " without copying rows by hand" },
          { kind: "same", text: "." },
        ],
        changed: 48,
      },
      {
        field: "Microsoft.VSTS.Common.AcceptanceCriteria",
        before: "",
        after:
          "- Given 10 filtered orders, when I click Export, then a CSV with 10 rows and a header downloads\n- Given no filter, when I click Export, then the button is disabled and shows why",
        diff: [
          {
            kind: "added",
            text: "- Given 10 filtered orders, when I click Export, then a CSV with 10 rows and a header downloads\n- Given no filter, when I click Export, then the button is disabled and shows why",
          },
        ],
        changed: 100,
      },
    ],
    issues: [],
  }),
  900,
);

// ---- Generated files ----
page(
  "generated-files",
  card("generate_files", {
    title: "Playwright tests for #4312 Export orders",
    repository: "web",
    lines: 21,
    files: [
      {
        path: "tests/e2e/export-orders.spec.ts",
        language: "typescript",
        note: "Covers the two acceptance criteria; uses the existing signIn fixture.",
        content:
          'import { expect, test } from "@playwright/test";\nimport { signIn } from "./fixtures";\n\ntest.describe("Export orders", () => {\n  test("exports the filtered orders as CSV", async ({ page }) => {\n    await signIn(page, "sales-rep");\n    await page.goto("/orders?status=open");\n    const download = page.waitForEvent("download");\n    await page.getByRole("button", { name: "Export" }).click();\n    const file = await download;\n    expect(file.suggestedFilename()).toMatch(/orders-.*\\.csv$/);\n  });\n\n  test("disables export without a filter", async ({ page }) => {\n    await signIn(page, "sales-rep");\n    await page.goto("/orders");\n    await expect(page.getByRole("button", { name: "Export" })).toBeDisabled();\n  });\n});\n',
      },
      {
        path: "tests/e2e/fixtures.ts",
        language: "typescript",
        note: "Only if the project has no signIn helper yet.",
        content: "export async function signIn(page, role: string) {\n  await page.goto(`/test-login?as=${role}`);\n}\n",
      },
    ],
    covers: ["Given 10 filtered orders, export downloads a CSV with 10 rows", "Without a filter the button is disabled"],
    gaps: ["The CSV content itself is not parsed; add a unit test on the exporter", "Large exports (more than 10,000 rows) are not timed"],
    workItems: [{ id: 4312, url: url(4312) }],
  }),
  900,
);

// ---- Studio tiles on a work item ----
page(
  "studio-panel",
  <div className="thread-inner">
    <StudioPanel workItemId={4312} lenses={availableLenses({ lenses: [], hidden: [] })} disabled={false} onRun={() => undefined} />
  </div>,
  820,
);

// ---- Workbench in the hub ----
const demoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const demoItems = [
  [4312, "Export filtered orders as CSV", "User Story", "Active"],
  [4313, "Invoice PDF download", "User Story", "New"],
  [4320, "Order status email is sent twice", "Bug", "Active"],
  [4325, "Customer sign-in with company account", "Feature", "New"],
  [4331, "Carrier tracking link on order detail", "User Story", "New"],
  [4333, "Portal performance budget", "Task", "New"],
  [4340, "Month-end invoicing load test", "Task", "New"],
] as const;
page(
  "workbench-panel",
  <div className="thread-inner">
    <WorkbenchPanel
      project={demoProject}
      lenses={availableLenses({ lenses: [], hidden: [] })}
      disabled={false}
      onRun={() => undefined}
      initial={{
        teams: [{ id: "t1", name: "Portal team" }],
        iterations: [{ id: "i1", name: "Sprint 42", path: "Fabrikam\\Sprint 42" }],
        resolved: {
          ids: demoItems.map((item) => item[0]),
          total: demoItems.length,
          label: "Sprint 42 (Portal team)",
          items: demoItems.map(([id, title, type, state]) => ({
            id,
            rev: 1,
            url: "",
            fields: { "System.Id": id, "System.Title": title, "System.WorkItemType": type, "System.State": state },
          })),
        },
      }}
    />
  </div>,
  900,
);

// ---- Desk: teammate duties ----
const poTeammate = {
  id: "product-owner",
  name: "Product Owner",
  description: "",
  instructions: "",
  skills: [],
  language: "",
  on: [],
  duties: [
    parseDuty(
      "every day | sprint current | Find the stories without acceptance criteria and draft testable Given/When/Then criteria for each",
    ).duty!,
    parseDuty(
      "every week | sprint current | Check every story against the INVEST lens and propose rewrites for the ones that fail two or more criteria",
    ).duty!,
  ],
  source: { repository: "web", repositoryId: "r", path: "/.strideai/agents/product-owner/agent.md", commit: "c" },
};
const qaTeammate = {
  ...poTeammate,
  id: "qa-lead",
  name: "QA Lead",
  duties: [
    parseDuty(
      "every day | query Shared Queries/Active stories | For stories without linked test cases, propose test cases from their acceptance criteria",
    ).duty!,
  ],
};
page(
  "desk-panel",
  <div className="thread-inner">
    <DeskPanel
      initialOpen
      waiting={2}
      disabled={false}
      onRun={() => undefined}
      onOpen={() => undefined}
      entries={[
        {
          teammate: poTeammate,
          duty: poTeammate.duties[0],
          run: {
            startedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
            finishedAt: new Date(Date.now() - 3 * 3600_000 + 90_000).toISOString(),
            by: "Ada Lovelace",
            items: 6,
            conversationId: "c1",
          },
        },
        {
          teammate: poTeammate,
          duty: poTeammate.duties[1],
          run: {
            startedAt: new Date(Date.now() - 2 * 24 * 3600_000).toISOString(),
            finishedAt: new Date(Date.now() - 2 * 24 * 3600_000 + 240_000).toISOString(),
            by: "Ada Lovelace",
            items: 14,
            conversationId: "c2",
          },
        },
        { teammate: qaTeammate, duty: qaTeammate.duties[0] },
      ]}
    />
  </div>,
  900,
);

// ---- Team page ----
const baTeammate = {
  ...poTeammate,
  id: "business-analyst",
  name: "Business Analyst",
  description: "Turns notes and requests into clear work items",
  skills: ["intake", "discovery"],
  duties: [],
  source: { repository: "StrideAI", repositoryId: "library", path: "/.strideai/agents/business-analyst/agent.md", commit: "" },
};
page(
  "team-page",
  <TeamPage
    project={demoProject}
    loading={false}
    library={{
      teammates: [
        {
          ...poTeammate,
          description: "Keeps the backlog valuable, ordered, and ready",
          skills: ["backlog", "sprints", "intake"],
          source: {
            repository: "Wiki",
            repositoryId: "wiki:w",
            path: "/StrideAI/Teammates/Product Owner.md",
            commit: "",
            url: "https://dev.azure.com/contoso/Fabrikam/_wiki/wikis/Fabrikam.wiki?pagePath=/StrideAI/Teammates/Product%20Owner",
          },
        },
        {
          ...qaTeammate,
          description: "Plans testing and writes test cases from acceptance criteria",
          skills: ["tests", "backlog"],
          source: {
            repository: "Wiki",
            repositoryId: "wiki:w",
            path: "/StrideAI/Teammates/QA Lead.md",
            commit: "",
            url: "https://dev.azure.com/contoso/Fabrikam/_wiki/wikis/Fabrikam.wiki?pagePath=/StrideAI/Teammates/QA%20Lead",
          },
        },
        baTeammate,
        {
          ...baTeammate,
          id: "architect",
          name: "Architect",
          description: "Reviews designs, dependencies, and technical risk",
          skills: ["code", "pullrequests", "security"],
          source: { repository: "web", repositoryId: "r1", path: "/.strideai/agents/architect/agent.md", commit: "c" },
        },
      ],
      playbooks: [
        {
          id: "story-splitting",
          name: "Story splitting",
          description: "How to split a large story into small, independently valuable ones",
          guide: "",
          tools: [],
          source: {
            repository: "Wiki",
            repositoryId: "wiki:w",
            path: "/StrideAI/Playbooks/Story splitting.md",
            commit: "",
            url: "https://w/split",
          },
        },
      ],
      issues: [],
      sources: [],
      loadedAt: 0,
    }}
    settings={{ enabled: true, repositories: ["web"], wiki: true, wikiRoot: "/StrideAI" }}
    runs={{
      [`product-owner:${poTeammate.duties[0].id}`]: {
        startedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
        finishedAt: new Date().toISOString(),
        by: "Ada Lovelace",
        items: 6,
      },
    }}
    busy={false}
    onChat={() => undefined}
    onRunDuties={() => undefined}
    onOpenSettings={() => undefined}
    onSaved={() => undefined}
  />,
  1080,
);

// ---- Why this answer ----
page(
  "why-panel",
  <div className="thread-inner">
    <WhyPanel
      onClose={() => undefined}
      meta={{
        ref: "m",
        model: "GPT-5",
        tier: "smart",
        auto: "complex",
        trace: {
          host: "contoso-openai.openai.azure.com",
          skills: ["backlog", "bulk", "sprints"],
          rounds: 3,
          ms: 14200,
          knowledge: true,
          tokens: { input: 18400, output: 2100 },
          sources: 2,
        },
      }}
      messages={[
        {
          role: "assistant",
          content: null,
          tool_calls: [
            { id: "c1", type: "function", function: { name: "list_iterations", arguments: "{}" } },
            {
              id: "c2",
              type: "function",
              function: { name: "search_sources", arguments: JSON.stringify({ query: "definition of ready" }) },
            },
          ],
        },
        {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: "c3",
              type: "function",
              function: { name: "check_backlog_health", arguments: JSON.stringify({ lens: "invest", itemIds: [4312, 4313, 4320] }) },
            },
          ],
        },
        { role: "assistant", content: "Three stories are not ready…" },
      ]}
    />
  </div>,
  820,
);

// ---- Quality & roles: the real workspace chrome around real deterministic reports ----
function roleWorkspace(active: string, body: React.ReactNode) {
  return (
    <div className="role-workspace" style={{ padding: 0 }}>
      <div className="role-workspace-heading">
        <div>
          <h1>{t("rolesTitle")}</h1>
          <p>{t("rolesHint")}</p>
        </div>
        <button className="btn" type="button">
          {t("rolesRefresh")}
        </button>
      </div>
      <nav className="role-tabs" aria-label={t("rolesTitle")}>
        {ROLE_FEATURES.map((entry) => (
          <button type="button" key={entry.id} className={`role-tab ${entry.id === active ? "active" : ""}`}>
            <span>{t(ROLE_LABELS[entry.id])}</span>
          </button>
        ))}
      </nav>
      {body}
    </div>
  );
}
const qaLayers = [
  { id: "e2e", name: "E2E business logic" },
  { id: "api", name: "API and integration" },
  { id: "ui", name: "UI" },
  { id: "regression", name: "Regression" },
];
const qaFeature = (key: string, name: string, layerCounts: Record<string, number>, signedOff: boolean) => ({
  key,
  name,
  url: url(Number(key)),
  layerCounts,
  signedOff,
  signOffAllowed: !signedOff,
});
const testPool = runQualityAnalysis("test-pool", {
  plan: { id: 7, name: "Fabrikam Test Pool", url: "https://dev.azure.com/contoso/Fabrikam/_testPlans/execute?planId=7" },
  layers: qaLayers,
  features: [
    qaFeature("500", "Checkout", { e2e: 4, api: 3, ui: 2, regression: 6 }, true),
    qaFeature("510", "Order tracking", { e2e: 2, api: 2, ui: 0, regression: 3 }, false),
    qaFeature("520", "Invoices and payments", { e2e: 0, api: 1, ui: 1, regression: 0 }, false),
    qaFeature("530", "Supplier price import", { e2e: 1, api: 0, ui: 0, regression: 2 }, false),
  ],
  testCases: [
    { id: 4412, title: "Checkout rejects an expired card", layer: "e2e", outcome: "failed", url: url(4412) },
    { id: 4413, title: "Checkout applies a percentage voucher", layer: "e2e", outcome: "passed", url: url(4413) },
    { id: 4418, title: "Order list paginates at 500 rows", layer: "api", outcome: "passed", url: url(4418) },
    { id: 4421, title: "Invoice PDF matches the order total", layer: "api", outcome: null, url: url(4421) },
    { id: 4430, title: "Price import rejects a malformed CSV", layer: "regression", outcome: "passed", url: url(4430) },
  ],
  reviewQueue: [
    {
      id: 4412,
      title: "Checkout rejects an expired card",
      state: "Design",
      tags: ["StrideAI", "needs-review", "strideai-e2e"],
      url: url(4412),
    },
    {
      id: 4421,
      title: "Invoice PDF matches the order total",
      state: "Design",
      tags: ["StrideAI", "needs-review", "strideai-api"],
      url: url(4421),
    },
    {
      id: 4431,
      title: "Price import keeps the previous list on failure",
      state: "Design",
      tags: ["StrideAI", "needs-review"],
      url: url(4431),
    },
  ],
});
page("quality-roles", roleWorkspace("qa-quality", <RoleReportView report={testPool} onAction={() => undefined} />), 1180);

const heatmap = runPortfolioAnalysis("dependency-heatmap", {
  board: {
    features: [
      { id: 610, title: "Single sign-on", team: "Platform", sprint: 0, stories: { total: 6, done: 6 } },
      { id: 620, title: "Order tracking page", team: "Web", sprint: 1, stories: { total: 8, done: 3 } },
      { id: 630, title: "Tracking API", team: "API", sprint: 0, stories: { total: 5, done: 4 } },
      { id: 640, title: "Carrier webhooks", team: "Integrations", sprint: 2, stories: { total: 4, done: 0 } },
      { id: 650, title: "Mobile order list", team: "Mobile", sprint: 2, stories: { total: 7, done: 1 } },
    ],
    dependencies: [
      { predecessor: 610, successor: 620, health: "healthy" },
      { predecessor: 630, successor: 620, health: "atRisk" },
      { predecessor: 640, successor: 630, health: "critical" },
      { predecessor: 630, successor: 650, health: "atRisk" },
      { predecessor: 610, successor: 650, health: "healthy" },
    ],
  },
  fields: [
    { id: 610, estimated: true, owner: "Ada" },
    { id: 620, estimated: true, owner: "Ben" },
    { id: 630, estimated: true, owner: "Chen" },
    { id: 640, estimated: false, owner: "" },
    { id: 650, estimated: true, owner: "Dana" },
  ],
  objectives: { train: { predictability: 82 } },
});
page("quality-heatmap", roleWorkspace("rte", <RoleReportView report={heatmap} onAction={() => undefined} />), 1180);

const sprintAsOf = "2026-11-18T12:00:00Z";
const sprintItem = (id: number, title: string, assignedTo: string, remainingWork: number, extra: Record<string, unknown> = {}) => ({
  id,
  type: "Task",
  title,
  state: "Active",
  stateCategory: "InProgress",
  assignedTo,
  blocked: false,
  blockedSince: "",
  createdDate: "2026-10-28T00:00:00Z",
  changedDate: "2026-11-17T00:00:00Z",
  remainingWork,
  ...extra,
});
const sprintRisks = runDeliveryAnalysis("get_sprint_risks", {
  asOf: sprintAsOf,
  sprint: { name: "Sprint 15", start: "2026-11-10" },
  capacity: { remainingHours: 96, totalHours: 240 },
  items: [
    sprintItem(4312, "Export orders as CSV", "Ada", 6),
    sprintItem(4318, "Upload supplier price list", "Ben", 14, {
      blocked: true,
      blockedSince: new Date(Date.parse(sprintAsOf) - 3 * 86_400_000).toISOString(),
    }),
    sprintItem(4320, "Fix login lockout", "", 8),
    sprintItem(4325, "Faster search in the order list", "Chen", 22, { createdDate: "2026-11-14T00:00:00Z" }),
    sprintItem(4329, "Carrier tracking link", "Dana", 10),
    sprintItem(4331, "Invoice PDF totals", "Ada", 12, { createdDate: "2026-11-16T00:00:00Z" }),
    sprintItem(4333, "Order list pagination", "Ben", 16),
    sprintItem(4336, "Price import error messages", "", 4),
  ],
});
page("quality-sprint", roleWorkspace("scrum-master", <RoleReportView report={sprintRisks} onAction={() => undefined} />), 1180);

console.log(`wrote ${fs.readdirSync(out).length} pages to ${out}`);
