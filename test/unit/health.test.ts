// Backlog Health: lenses, scoring arithmetic, the two tools, the scorecard, and the settings editor.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { AgentContext } from "../../src/assistant/toolkit";
import { TOOLS } from "../../src/assistant/agent";
import { chooseSkills } from "../../src/assistant/skills";
import { ApiMessage } from "../../src/assistant/chatClient";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { CardActionsContext } from "../../src/chat/cards";
import {
  appendRun,
  availableLenses,
  cleanRuns,
  BUILT_IN_LENSES,
  gradeOf,
  HealthRun,
  normalizeHealth,
  previousRun,
  scoreItem,
  slug,
  summarizeHealth,
} from "../../src/features/health/lenses";
import { healthTools } from "../../src/features/health/toolsHealth";
import { loadRuns, saveRun } from "../../src/features/health/healthStore";
import { HealthTab } from "../../src/features/health/healthTab";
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

// ---- Lenses ----
check(
  "built-in lenses have unique ids and criteria",
  new Set(BUILT_IN_LENSES.map((lens) => lens.id)).size === BUILT_IN_LENSES.length &&
    BUILT_IN_LENSES.every((lens) => lens.criteria.length >= 3),
);
check(
  "built-in criteria ids are unique per lens and weighted 1-3",
  BUILT_IN_LENSES.every(
    (lens) =>
      new Set(lens.criteria.map((criterion) => criterion.id)).size === lens.criteria.length &&
      lens.criteria.every((criterion) => criterion.weight >= 1 && criterion.weight <= 3),
  ),
);
const defaults = normalizeHealth(undefined);
check("normalize: defaults", defaults.lenses.length === 0 && defaults.hidden.length === 0);
const custom = normalizeHealth({
  hidden: ["ready", "nonsense"],
  lenses: [
    { id: "Bug Report", name: "x" },
    {
      id: "bug-report",
      name: "Good bug",
      criteria: [
        { id: "repro", name: "Repro steps", ask: "Are there steps?", weight: 9 },
        { id: "repro", name: "dup" },
        { id: "", name: "no id" },
      ],
    },
    { id: "bug-report", name: "duplicate id" },
  ],
});
check("normalize: unknown hidden dropped", custom.hidden.join() === "ready", custom.hidden);
check(
  "normalize: bad ids and empty lenses dropped, weights clamped, duplicate criteria dropped",
  custom.lenses.length === 1 && custom.lenses[0].criteria.length === 1 && custom.lenses[0].criteria[0].weight === 3,
  custom.lenses,
);
const available = availableLenses(custom);
check(
  "available: hidden built-in removed, own lens appended",
  !available.some((lens) => lens.id === "ready") &&
    available[available.length - 1].id === "bug-report" &&
    available.length === BUILT_IN_LENSES.length,
);
const replaced = availableLenses(
  normalizeHealth({ lenses: [{ id: "testable", name: "Our testable", criteria: [{ id: "a", name: "A" }] }] }),
);
check(
  "available: own lens with a built-in id replaces it in place",
  replaced[1].name === "Our testable" && replaced.length === BUILT_IN_LENSES.length,
);
check("slug", slug("Repro Steps: präsent!") === "repro-steps-prasent");

// ---- Scoring ----
check("grades", gradeOf(85) === "A" && gradeOf(84) === "B" && gradeOf(70) === "B" && gradeOf(50) === "C" && gradeOf(49) === "D");
const testable = BUILT_IN_LENSES.find((lens) => lens.id === "testable")!;
const full = scoreItem(
  testable,
  7,
  testable.criteria.map((criterion) => ({ criterion: criterion.id, score: 3, evidence: "yes" })),
  "Nothing to fix",
);
check("score: all strong is 100 % A", full.percent === 100 && full.grade === "A" && full.weak.length === 0);
const partial = scoreItem(
  testable,
  8,
  [
    { criterion: "present", score: 3 },
    { criterion: "OBSERVABLE", score: 2, evidence: "x" },
    { criterion: "bogus", score: 3 },
    { criterion: "present", score: 0 },
  ],
  undefined,
);
check(
  "score: skipped criteria count 0, ids case-insensitive, unknown and duplicate ignored",
  partial.scores.length === testable.criteria.length &&
    partial.scores.find((s) => s.criterion === "present")!.score === 3 &&
    partial.scores.find((s) => s.criterion === "observable")!.score === 2,
  partial.scores,
);
// present 3*3=9, observable 3*2=6 of total (3+2+3+2+1+1)*3=36 → 42 %
check("score: weighted percent", partial.percent === 42 && partial.grade === "D", partial.percent);
check("score: weak criteria heaviest first", partial.weak[0] === "one-behaviour" || partial.weak[0] === "unhappy", partial.weak);
check(
  "score: out-of-range clamped",
  scoreItem(testable, 9, [{ criterion: "present", score: 99 }], "").scores[0].score === 3 &&
    scoreItem(testable, 9, [{ criterion: "present", score: -4 }], "").scores[0].score === 0,
);
const summary = summarizeHealth(testable, [full, partial]);
check(
  "summary: average and distribution",
  summary.average === 71 && summary.grade === "B" && summary.distribution.A === 1 && summary.distribution.D === 1,
  summary,
);
check(
  "summary: weakest criterion first",
  summary.criteria[0].percent <= summary.criteria[summary.criteria.length - 1].percent && summary.criteria[0].weakItems === 1,
  summary.criteria,
);

// ---- Runs ----
const runs: HealthRun[] = [
  { at: 1000, lens: "testable", scope: "sprint:S1", count: 5, average: 60, by: "Ada" },
  { at: 2000, lens: "testable", scope: "sprint:S1", count: 5, average: 70, by: "Ada" },
  { at: 3000, lens: "ready", scope: "sprint:S1", count: 5, average: 40, by: "Ada" },
];
check(
  "previous run: same lens and scope, latest before now",
  previousRun(runs, "testable", "sprint:S1", 5000)?.average === 70 && previousRun(runs, "testable", "sprint:S2", 5000) === undefined,
);
check(
  "append run: keeps order and drops broken",
  appendRun([{ at: NaN, lens: "", scope: "" } as HealthRun, ...runs], { at: 500, lens: "x", scope: "y", count: 1, average: 1, by: "" })[0]
    .at === 500,
);

// ---- Skills ----
const ask = (text: string): ApiMessage => ({ role: "user", content: text });
check(
  "skill: health words load backlog",
  chooseSkills([ask("Score the sprint stories against our definition of ready")]).has("backlog") &&
    chooseSkills([ask("Grade #12 with the testable lens")]).has("backlog"),
);
check(
  "tools registered",
  TOOLS.some((tool) => tool.function.name === "check_backlog_health") &&
    TOOLS.some((tool) => tool.function.name === "score_backlog_health"),
);
check("scorecard is a card tool", CARD_TOOLS.has("score_backlog_health") && !CARD_TOOLS.has("check_backlog_health"));

// ---- Tools against a stand-in for Azure DevOps ----
const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const items: Record<number, Record<string, unknown>> = {
  101: {
    "System.Id": 101,
    "System.Title": "Export orders as CSV",
    "System.WorkItemType": "User Story",
    "System.State": "New",
    "System.Description": "<p>As a finance clerk I want to export orders so that I can reconcile them.</p>",
    "Microsoft.VSTS.Common.AcceptanceCriteria": "<ul><li>Given 10 orders, when I export, then a CSV with 10 rows downloads.</li></ul>",
    "Microsoft.VSTS.Scheduling.StoryPoints": 3,
  },
  102: { "System.Id": 102, "System.Title": "Fix stuff", "System.WorkItemType": "Bug", "System.State": "New", "System.Description": "" },
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const log: string[] = [];
(globalThis as any).fetch = async (input: string, init: RequestInit = {}) => {
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname);
  log.push(`${init.method || "GET"} ${path}`);
  if (path.endsWith("/_apis/wit/fields"))
    return json({
      value: [
        { referenceName: "Microsoft.VSTS.Scheduling.StoryPoints", name: "Story Points", type: "double" },
        { referenceName: "Microsoft.VSTS.Common.AcceptanceCriteria", name: "Acceptance Criteria", type: "html" },
        { referenceName: "System.Parent", name: "Parent", type: "integer" },
      ],
    });
  if (path.endsWith("/_apis/wit/workitemsbatch")) {
    const body = JSON.parse(String(init.body)) as { ids: number[]; fields?: string[] };
    return json({ value: body.ids.filter((id) => items[id]).map((id) => ({ id, fields: items[id] })) });
  }
  if (path.endsWith("/_apis/wit/workitems")) {
    const wanted = (url.searchParams.get("ids") || "").split(",").map(Number);
    return json({ value: wanted.filter((id) => items[id]).map((id) => ({ id, fields: items[id] })) });
  }
  if (path.includes("/_apis/projects/") && path.endsWith("/teams")) return json({ value: [{ id: "t1", name: "Fabrikam Team" }] });
  if (path.endsWith("/_apis/wit/workitemtypes"))
    return json({
      value: [
        {
          name: "User Story",
          states: [
            { name: "New", category: "Proposed" },
            { name: "Closed", category: "Completed" },
          ],
        },
        { name: "Bug", states: [{ name: "New", category: "Proposed" }] },
      ],
    });
  return json({ message: `unexpected ${path}` }, 404);
};

const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
  lenses: availableLenses(normalizeHealth({ hidden: ["ready"] })),
};
const toolCtx = { ...ctx, runTool: async () => "" };

(async () => {
  const noLens = (await healthTools.run(toolCtx, "check_backlog_health", { ids: [101] })) as { lenses?: unknown[]; next?: string };
  check(
    "check: without a lens returns the catalog",
    Array.isArray(noLens.lenses) &&
      noLens.lenses.length === BUILT_IN_LENSES.filter((lens) => lens.kind !== "quadrant").length - 1 &&
      !!noLens.next,
    noLens,
  );
  const wrongLens = (await healthTools.run(toolCtx, "check_backlog_health", { ids: [101], lens: "ready" })) as {
    lenses?: unknown[];
    next?: string;
  };
  check(
    "check: a hidden lens is unknown",
    Array.isArray(wrongLens.lenses) && /No lens called 'ready'/.test(wrongLens.next || ""),
    wrongLens.next,
  );

  const step1 = (await healthTools.run(toolCtx, "check_backlog_health", { ids: [101, 102, 999], lens: "Testable" })) as Record<string, any>;
  check(
    "check: lens found by name, items read with text content",
    step1.lens?.id === "testable" &&
      step1.items?.length === 2 &&
      step1.items[0].description.includes("finance clerk") &&
      step1.items[0].acceptanceCriteria.includes("CSV"),
    step1,
  );
  check(
    "check: scope label and instructions for step 2",
    step1.scope === "ids:3" && /score_backlog_health/.test(step1.next) && step1.lens.criteria.length === testable.criteria.length,
    step1.scope,
  );

  const step2 = (await healthTools.run(toolCtx, "score_backlog_health", {
    lens: "testable",
    scope: step1.scope,
    items: [
      {
        id: 101,
        note: "Add an unhappy path",
        scores: testable.criteria.map((criterion) => ({
          criterion: criterion.id,
          score: criterion.id === "unhappy" ? 1 : 3,
          evidence: "quoted",
        })),
      },
      { id: 102, note: "Write acceptance criteria", scores: [{ criterion: "present", score: 0, evidence: "none" }] },
      { id: 102, scores: [] },
      { id: "x", scores: [] },
    ],
  })) as Record<string, any>;
  check(
    "score: two items, weakest first, titles and urls attached",
    step2.items?.length === 2 &&
      step2.items[0].id === 102 &&
      step2.items[1].title === "Export orders as CSV" &&
      step2.items[1].url.includes("101"),
    step2.items?.map((item: any) => item.id),
  );
  check(
    "score: summary and no previous run",
    step2.summary.count === 2 && step2.previous === undefined && step2.items[0].grade === "D" && step2.items[1].grade === "A",
    step2.summary,
  );
  check("score: weak names resolved", step2.items[0].weakNames.includes("Criteria present"), step2.items[0].weakNames);

  await new Promise((resolve) => setTimeout(resolve, 20));
  const stored = await loadRuns(project.id);
  check(
    "store: run saved",
    stored.length === 1 && stored[0].lens === "testable" && stored[0].scope === "ids:3" && stored[0].by === "Ada",
    stored,
  );
  await saveRun(project.id, { at: Date.now() - 86_400_000 * 3, lens: "testable", scope: "ids:3", count: 2, average: 40, by: "Bob" });
  const again = (await healthTools.run(toolCtx, "score_backlog_health", {
    lens: "testable",
    scope: "ids:3",
    items: [{ id: 101, scores: [{ criterion: "present", score: 3 }] }],
  })) as Record<string, any>;
  check("score: previous run of the same lens and scope reported", again.previous?.average === stored[0].average, again.previous);

  const bad = (await healthTools.run(toolCtx, "score_backlog_health", { lens: "nope", scope: "x", items: [] })) as { error?: string };
  check("score: unknown lens is an error with the catalog", /Unknown lens/.test(bad.error || ""));
  check(
    "score: no items is an error",
    /No items/.test(
      ((await healthTools.run(toolCtx, "score_backlog_health", { lens: "testable", scope: "x", items: [] })) as { error?: string }).error ||
        "",
    ),
  );

  // ---- Card ----
  const asked: string[] = [];
  const html = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: { ask: (text: string) => asked.push(text) } },
      React.createElement(ResultCard, { name: "score_backlog_health", content: JSON.stringify(step2), collapsed: false }),
    ),
  );
  check(
    "card: renders title, grades, and items",
    html.includes("Backlog health: Testable") &&
      html.includes("grade-D") &&
      html.includes("grade-A") &&
      html.includes("Export orders as CSV") &&
      html.includes("3 selected items"),
    html.slice(0, 300),
  );
  check(
    "card: weakest criteria chart and weak names",
    html.includes("Criteria by average score") && html.includes("Weak: Criteria present"),
  );
  check("card: actions offered", html.includes("Improve the weakest items") && html.includes("Save findings as comments"));
  check(
    "card: nothing for an error result",
    renderToStaticMarkup(
      React.createElement(ResultCard, { name: "score_backlog_health", content: JSON.stringify({ error: "x" }), collapsed: false }),
    ) === "",
  );

  // ---- Settings tab ----
  const tab = renderToStaticMarkup(React.createElement(HealthTab, { health: custom, onChange: () => undefined }));
  check(
    "settings: built-in lenses listed with the hidden one unchecked, own lens shown",
    tab.includes("Clear story") &&
      tab.includes("Good bug") &&
      (tab.match(/type="checkbox"/g) || []).length === BUILT_IN_LENSES.length &&
      tab.includes("Lenses in use:"),
    tab.length,
  );

  const good = { at: 1, lens: "ready", scope: "sprint:S1", count: 3, average: 70, by: "Ana" };
  check(
    "runs: stored runs a member planted with the wrong types are left out",
    cleanRuns([good, { ...good, average: "70" }, { ...good, lens: 5 }, null]).length === 1 && cleanRuns({ runs: [] }).length === 0,
  );

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
