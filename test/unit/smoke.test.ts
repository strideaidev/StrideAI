// Smoke: every card renders without throwing for empty, partial, and malformed results, and the panels outside the
// chat render with nothing loaded. A model can return any shape; a page must never go blank because of it.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CardActionsContext, LinksContext } from "../../src/chat/cards";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { WhyPanel } from "../../src/chat/turns";
import { Explorer } from "../../src/chat/explorer";
import { StudioPanel } from "../../src/features/studio/studioPanel";
import { WorkbenchPanel } from "../../src/features/workbench/workbenchPanel";
import { FeaturesTab } from "../../src/features/switchboard/featuresTab";
import { HealthTab } from "../../src/features/health/healthTab";
import { KnowledgeTab } from "../../src/features/grounding/knowledgeTab";
import { availableLenses } from "../../src/features/health/lenses";
import { DEFAULT_FEATURES, normalizeFeatures } from "../../src/features/switchboard/features";
import { DEFAULT_HEALTH, DEFAULT_GROUNDING } from "../../src/settings/settingsStore";
import { setDisabledSkills, chooseSkills, selectTools, SKILL_IDS } from "../../src/assistant/skills";
import { TOOLS } from "../../src/assistant/agent";
import { capabilities } from "../../src/assistant/explore";
import { ApiMessage } from "../../src/assistant/chatClient";
import { setLanguage } from "../../src/i18n";

(globalThis as any).document = { documentElement: { lang: "en" } };
(globalThis as any).window = globalThis;
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
};
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : String(detail).slice(0, 600));
  }
}

const actions = { ask: () => undefined, propose: () => undefined, approve: () => undefined, decline: () => undefined } as any;
const links = { workItemUrl: (id: number) => `https://x/${id}` };
const render = (name: string, data: unknown) =>
  renderToStaticMarkup(
    React.createElement(
      LinksContext.Provider,
      { value: links },
      React.createElement(
        CardActionsContext.Provider,
        { value: actions },
        React.createElement(ResultCard, { name, content: JSON.stringify(data), collapsed: false }),
      ),
    ),
  );

// Shapes a model or an older version could produce: nothing, wrong types, arrays of junk, huge numbers, nulls.
const SHAPES: Record<string, unknown> = {
  empty: {},
  nulls: { items: null, rows: null, sections: null, findings: null, title: null, id: null, risks: null, files: null, rewrites: null },
  junk: {
    items: [1, "x", null, {}],
    rows: [[]],
    sections: [{}],
    findings: [{}],
    risks: [{}],
    hits: [{}],
    files: [{}],
    rewrites: [{}],
    questions: [{}],
    drafts: [{}],
    roots: [{}],
    proposals: [{}],
    changes: [{}],
    workItems: [{}],
    labels: ["a"],
    series: [{}],
    values: [[]],
    columns: [],
  },
  wrongTypes: {
    items: "no",
    rows: 3,
    title: 42,
    id: "abc",
    count: "many",
    url: 7,
    open: "yes",
    verdict: {},
    score: "A",
    changed: "x",
    diff: "oops",
    kinds: 1,
  },
  big: {
    items: Array.from({ length: 300 }, (_, i) => ({ id: i, title: `t${i}`, state: "New", type: "Bug", fields: {} })),
    total: 1e12,
    percent: -5,
    score: 999,
    changed: 1e9,
  },
};
for (const tool of [...CARD_TOOLS].sort()) {
  const errors: string[] = [];
  for (const [shape, data] of Object.entries(SHAPES)) {
    try {
      render(tool, data);
    } catch (error) {
      errors.push(`${shape}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  check(`card ${tool} survives every shape`, !errors.length, errors.join(" | "));
}
check("card: a non-object result renders nothing", render("get_work_item", [1, 2]) === "" && render("get_work_item", "text") === "");

// Panels and tabs with nothing loaded.
const panel = (name: string, element: React.ReactElement) => {
  try {
    renderToStaticMarkup(element);
    check(`panel ${name} renders`, true);
  } catch (error) {
    check(`panel ${name} renders`, false, error instanceof Error ? error.message : String(error));
  }
};
const project = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
panel(
  "Studio",
  React.createElement(StudioPanel, {
    workItemId: 1,
    lenses: availableLenses(DEFAULT_HEALTH),
    disabled: false,
    onRun: () => undefined,
    features: DEFAULT_FEATURES,
  }),
);
panel(
  "Studio with areas off",
  React.createElement(StudioPanel, {
    workItemId: 1,
    lenses: [],
    disabled: true,
    onRun: () => undefined,
    features: normalizeFeatures({ off: [...SKILL_IDS] }),
  }),
);
panel(
  "Workbench",
  React.createElement(WorkbenchPanel, { project, lenses: [], disabled: false, onRun: () => undefined, features: DEFAULT_FEATURES }),
);
panel(
  "Features tab",
  React.createElement(FeaturesTab, {
    features: normalizeFeatures({ off: ["security", "nope"], studio: false }),
    onChange: () => undefined,
  }),
);
panel("Health tab", React.createElement(HealthTab, { health: DEFAULT_HEALTH, onChange: () => undefined }));
panel(
  "Knowledge tab",
  React.createElement(KnowledgeTab, { project, grounding: DEFAULT_GROUNDING, canManage: true, onChange: () => undefined }),
);
panel("Explorer", React.createElement(Explorer, { suggested: [], onPick: () => undefined, projectId: "p1" }));
panel(
  "Why panel without trace",
  React.createElement(WhyPanel, { meta: { ref: "m", model: "M", tier: "fast" }, messages: [], onClose: () => undefined }),
);

// The switchboard really removes an area everywhere.
const ask = (text: string): ApiMessage[] => [{ role: "user", content: text }];
const before = selectTools(TOOLS, chooseSkills(ask("Are we secure? Show the security radar"))).map((tool) => tool.function.name);
const explorerBefore = capabilities().length;
setDisabledSkills(["security"]);
const after = selectTools(TOOLS, chooseSkills(ask("Are we secure? Show the security radar"))).map((tool) => tool.function.name);
const explorerAfter = capabilities().length;
setDisabledSkills([]);
check(
  "switchboard: security off removes its tools from the request",
  before.includes("get_security_overview") && !after.includes("get_security_overview"),
  { before: before.length, after: after.length },
);
check("switchboard: security off hides its Explore entries", explorerAfter < explorerBefore, { explorerBefore, explorerAfter });
check(
  "switchboard: unknown ids and missing flags normalise",
  JSON.stringify(normalizeFeatures({ off: ["security", "x", "security"], studio: false })) ===
    JSON.stringify({
      off: ["security"],
      defaults: 2,
      studio: false,
      workbench: true,
      desk: true,
      detailsBox: true,
      testTracker: true,
      capacity: true,
      realTime: true,
      maturity: true,
      deliveryTrack: true,
      quickSums: true,
      taskTemplates: true,
      sprintGoals: true,
      checklists: true,
      related: true,
      dashboards: true,
      alerts: true,
      tagCleanup: true,
      printCards: true,
      workStart: 9,
      workEnd: 17,
    }),
);

console.log(failures ? `\n${failures} failing` : "\nall passed");
process.stdout.write("", () => process.exit(failures ? 1 : 0));
