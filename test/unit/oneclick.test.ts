// One-click actions: the estimate and the coverage check, their checks on the model's answer, and both pipelines end to
// end against a stand-in Azure DevOps and a scripted model.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AgentContext } from "../../src/assistant/toolkit";
import { WRITE_TOOLS } from "../../src/assistant/agent";
import { CARD_TOOLS } from "../../src/chat/cardTools";
import { CardActionsContext } from "../../src/chat/cards";
import { setLanguage } from "../../src/i18n";
import { AdoProject, lastTestOutcomes } from "../../src/platform/ado";
import { askJson, oneClickLine, parseJsonObject } from "../../src/features/oneClick/modelJson";
import {
  contradictsValue,
  estimateUserPrompt,
  headline,
  parseEstimate,
  PoolStory,
  rankPool,
  scaleFromHistory,
  selectExamples,
  snapToScale,
  tokenize,
} from "../../src/features/estimate/estimate";
import { estimateTools } from "../../src/features/estimate/toolsEstimate";
import { estimateCards } from "../../src/features/estimate/cardsEstimate";
import { parseEvaluation, parseTestCases, sharedStepsBlock, stillMissing } from "../../src/features/coverage/coverage";
import { cleanTestParameters, testParameterFields, testStepsXml } from "../../src/platform/ado/workItems";
import { readNewItems } from "../../src/assistant/tools/shared";
import { coverageTools } from "../../src/features/coverage/toolsCoverage";
import { coverageCards } from "../../src/features/coverage/cardsCoverage";
import { parseImprovement } from "../../src/features/improve/improve";
import { improveTools } from "../../src/features/improve/toolsImprove";
import { improveCards } from "../../src/features/improve/cardsImprove";
import {
  parsePlaces,
  parseTerms,
  pastWorkRepositoryIds,
  pathRepositories,
  placesComment,
  rankHits,
} from "../../src/features/improve/findImplementation";
import { findTools } from "../../src/features/improve/toolsFind";
import { findCards } from "../../src/features/improve/cardsFind";
import { inspectTools } from "../../src/features/inspect/toolsInspect";
import { InspectCard } from "../../src/features/inspect/inspectView";
import { inspectionComment, parseInspection } from "../../src/features/inspect/inspect";
import { countFacts, parseAnalysis } from "../../src/features/analyze/analyze";
import { analyzeTools } from "../../src/features/analyze/toolsAnalyze";
import { analyzeCards } from "../../src/features/analyze/cardsAnalyze";
import {
  composeBlock,
  END,
  filesToDiff,
  humanText,
  mergeDescription,
  parseDescription,
  START,
} from "../../src/features/prDescribe/describe";
import { describeTools } from "../../src/features/prDescribe/toolsDescribe";
import { describeCards } from "../../src/features/prDescribe/cardsDescribe";
import { notesMarkdown, parseNotes } from "../../src/features/releaseNotes/releaseNotes";
import { releaseNotesTools } from "../../src/features/releaseNotes/toolsReleaseNotes";
import { releaseNotesCards } from "../../src/features/releaseNotes/cardsReleaseNotes";
import { STUDIO_ACTIONS, boxActions } from "../../src/features/studio/actions";
import { DEFAULT_FEATURES } from "../../src/features/switchboard/features";

(globalThis as any).document = { documentElement: { lang: "en" } };
(globalThis as any).window = globalThis;
(globalThis as any).DOMParser = class {
  parseFromString(value: string, type: string) {
    if (type === "text/xml") {
      // Test steps: <step><parameterizedString>action</parameterizedString><parameterizedString>expected</parameterizedString></step>
      const steps = [...value.matchAll(/<step[^>]*>([\s\S]*?)<\/step>/g)].map((match) => ({
        getElementsByTagName: () =>
          [...match[1].matchAll(/<parameterizedString[^>]*>([\s\S]*?)<\/parameterizedString>/g)].map((part) => ({ textContent: part[1] })),
      }));
      return { getElementsByTagName: () => steps };
    }
    return { body: { textContent: value.replace(/<[^>]+>/g, " ") } };
  }
};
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
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

// ---- Reading the model's JSON ----
check("json: inside a fence and after a sentence", parseJsonObject('Here:\n```json\n{"a":1}\n```')?.a === 1);
check("json: none", parseJsonObject("no json here") === undefined && parseJsonObject("[1,2]") === undefined);
check(
  "one-click line: error, brief, fallback",
  oneClickLine('{"error":"boom"}').includes("boom") && oneClickLine('{"brief":"Five points."}') === "Five points." && !!oneClickLine("{}"),
);

// ---- Scale and ranking ----
const scale = scaleFromHistory([3, 5, 21]);
check("scale: usual values plus the 21 the team uses", scale.join() === "1,2,3,5,8,13,21", scale);
check("snap: ties go up, off-scale is adjusted", snapToScale(4, scale)?.value === 5 && snapToScale(4, scale)?.adjusted === true);
check("snap: nothing for zero or text", snapToScale(0, scale) === undefined && snapToScale("big", scale) === undefined);
check("tokenize: accents and Turkish I fold the same way", tokenize("Ödeme İşlemi").join() === tokenize("odeme islemi").join());

const story = (id: number, title: string, points: number, extra: Partial<PoolStory> = {}): PoolStory => ({
  id,
  title,
  description: "",
  criteria: "",
  points,
  areaPath: "Shop\\Web",
  tags: [],
  ...extra,
});
const pool = [
  story(10, "Export orders to CSV", 5),
  story(11, "Export invoices to CSV", 3, { parentId: 7 }),
  story(12, "Login with SSO", 8, { areaPath: "Shop\\Auth" }),
  story(13, "Change password", 2),
  story(14, "Order history page", 13),
  story(15, "Dark theme", 1),
];
const target = { id: 99, title: "Export customers to CSV", description: "", criteria: "", areaPath: "Shop\\Web", parentId: 7, tags: [] };
const ranked = rankPool(target, pool);
check(
  "rank: shared words and the same parent come first",
  ranked[0].story.id === 11 && ranked[1].story.id === 10,
  ranked.map((r) => r.story.id),
);
const { examples, fewHistory } = selectExamples({ ranked, siblings: [pool[1]], scale: [1, 2, 3, 5, 8, 13], targetId: 99 });
check("examples: sibling first, one per scale value, no duplicates", examples[0].source === "sibling" && !fewHistory, examples);
check(
  "examples: every scale value with a past story is shown",
  [1, 2, 3, 5, 8, 13].every((value) => examples.some((example) => example.story.points === value)) &&
    new Set(examples.map((example) => example.story.id)).size === examples.length,
);
check(
  "examples: unrelated stories are labelled team",
  examples.some((example) => example.source === "team" || example.source === "scale"),
);
const few = selectExamples({ ranked: ranked.slice(0, 2), siblings: [], scale, targetId: 99 });
check("examples: little history sends siblings only", few.fewHistory && few.examples.length === 0);

const prompt = estimateUserPrompt({
  story: {
    id: 99,
    type: "User Story",
    title: "Export customers to CSV",
    description: "Ops wants a CSV",
    criteria: "",
    children: [],
    comments: [],
    gaps: { parent: 7 },
    dependencies: 1,
    testCases: 0,
    attachments: 0,
  },
  examples,
  scale,
  splitFrom: 13,
  fewHistory: false,
});
check(
  "prompt: unread parent is said, not hidden; examples carry their points",
  prompt.includes("Parent #7 exists but could not be read") && prompt.includes("#11 [sibling] 3 points"),
);

// ---- Checking the answer ----
const answerContext = {
  scale: [1, 2, 3, 5, 8, 13],
  examples: [
    { id: 10, points: 5 },
    { id: 13, points: 2 },
  ],
  splitFrom: 13,
  fewHistory: false,
};
const dims = {
  complexity: { level: "medium", reason: "r" },
  effort: { level: "low", reason: "r" },
  uncertainty: { level: "high", reason: "r" },
};
const parsed = parseEstimate(
  {
    ...dims,
    points: 4,
    runner_up: 5,
    confidence: "High",
    comparisons: [
      { id: "#10", this_item_is: "bigger", reason: "more fields" },
      { id: 13, this_item_is: "smaller", reason: "contradicts" },
      { id: 999, this_item_is: "similar", reason: "invented" },
    ],
    questions: ["a", "b", "c", "d", "e", "f", "g"],
    split: null,
  },
  answerContext,
);
check("answer: value snapped to the scale and marked", parsed.points === 5 && parsed.adjusted);
check("answer: runner-up equal to the value is dropped", parsed.runnerUp === undefined, parsed.runnerUp);
check(
  "answer: invented story dropped, #id and bigger understood",
  parsed.comparisons.length === 2 && parsed.comparisons[0].relation === "larger",
);
check("answer: a contradicting comparison is marked and left out of the headline", parsed.comparisons[1].contradicts === true);
check(
  "headline: only agreeing comparisons",
  headline(parsed.comparisons).length === 1 && headline(parsed.comparisons)[0].ids.join() === "10",
);
check("answer: at most six questions", parsed.questions.length === 6);
check(
  "contradiction: similar allows the neighbour only",
  !contradictsValue("similar", 5, 3, [1, 2, 3, 5, 8]) && contradictsValue("similar", 8, 3, [1, 2, 3, 5, 8]),
);
const noValue = parseEstimate({ ...dims, points: null, confidence: "high" }, { ...answerContext, fewHistory: true });
check("answer: no value means low confidence", noValue.points === undefined && noValue.confidence === "low");
let rejected = false;
try {
  parseEstimate({ ...dims, effort: { level: "huge" }, confidence: "low", points: 3 }, answerContext);
} catch {
  rejected = true;
}
check("answer: an invalid level is rejected so the call is asked again", rejected);
const big = parseEstimate({ ...dims, points: 13, confidence: "medium" }, answerContext);
check("answer: at the split size without parts adds the split note", big.splitNote);

// ---- Coverage answers ----
const evaluation = parseEvaluation(
  {
    decision: "insufficient",
    covered_scenarios: [{ scenario: "Valid login", test_cases: [301, "#302", 999] }, "Logout"],
    missing_scenarios: ["Locked account is refused"],
  },
  [301, 302],
);
check(
  "coverage: unknown test cases dropped, strings accepted",
  evaluation.decision === "INSUFFICIENT" &&
    evaluation.covered[0].testCases.join() === "301,302" &&
    evaluation.covered[1].scenario === "Logout",
  evaluation,
);
check(
  "coverage: sufficient with missing scenarios becomes insufficient",
  parseEvaluation({ decision: "SUFFICIENT", missing_scenarios: ["x"] }, []).decision === "INSUFFICIENT",
);
let noMissing = false;
try {
  parseEvaluation({ decision: "INSUFFICIENT", missing_scenarios: [] }, []);
} catch {
  noMissing = true;
}
check("coverage: insufficient without a missing scenario is asked again", noMissing);
const cases = parseTestCases({
  test_cases: [
    {
      title: "Locked account",
      steps: [
        { action: "Given a locked account", expected: "" },
        { action: "", expected: "x" },
      ],
    },
    { title: "", steps: [{ action: "a" }] },
    { title: "No steps", steps: [] },
  ],
});
check("test cases: only titled cases with steps, empty actions dropped", cases.length === 1 && cases[0].steps.length === 1);
const step = [{ action: "Given x", expected: "Then y" }];
const forGaps = parseTestCases(
  {
    test_cases: [
      { title: "Row limit", covers: [1], priority: 2, test_data: "10001 customers", steps: step },
      { title: "row  limit!", covers: [1], steps: step },
      { title: "Covers a scenario that isn't there", covers: [7], steps: step },
      { title: "No covers given", priority: 9, steps: step },
    ],
  },
  ["More than 10000 rows is refused", "Inactive customers are left out"],
);
check(
  "test cases: covers become scenarios, made-up ones dropped, repeated titles merged, priority 1 to 4",
  forGaps.length === 2 &&
    forGaps[0].covers?.[0] === "More than 10000 rows is refused" &&
    forGaps[0].priority === 2 &&
    forGaps[0].testData === "10001 customers" &&
    forGaps[1].title === "No covers given" &&
    forGaps[1].priority === undefined,
  forGaps,
);
const outline = parseTestCases(
  {
    test_cases: [
      {
        title: "Sign in with each role",
        steps: [
          { shared_steps: 41 },
          { action: "When <role> signs in with <Password>", expected: "Then the <role> home page opens" },
          { shared_steps: 99 },
        ],
        parameters: { names: ["role", "@Password", "bad name", "role"], rows: [["Admin", "x<y"], ["Guest"], [], "junk"] },
      },
      { title: "Unused parameters", steps: step, parameters: { names: ["user"], rows: [["a"]] } },
      { title: "Only shared steps", steps: [{ shared_steps: 41 }] },
    ],
  },
  [],
  [41],
);
check(
  "test cases: outline values become @parameters, known shared steps kept, unknown ones and unused parameters dropped",
  outline.length === 2 &&
    outline[0].steps.length === 2 &&
    outline[0].steps[0].sharedStepsId === 41 &&
    outline[0].steps[1].action === "When @role signs in with @Password" &&
    outline[0].steps[1].expected === "Then the @role home page opens" &&
    JSON.stringify(outline[0].parameters) ===
      JSON.stringify({
        names: ["role", "Password"],
        rows: [
          ["Admin", "x<y"],
          ["Guest", ""],
        ],
      }) &&
    outline[1].parameters === undefined,
  outline,
);
check(
  "test cases: parameters need names and rows, at most 6 names and 20 rows",
  cleanTestParameters({ names: [], rows: [["a"]] }) === undefined &&
    cleanTestParameters({ names: ["a"], rows: [] }) === undefined &&
    cleanTestParameters("x") === undefined &&
    cleanTestParameters({ names: ["a", "b", "c", "d", "e", "f", "g"], rows: Array.from({ length: 30 }, () => ["1"]) })?.names.length ===
      6 &&
    cleanTestParameters({ names: ["a"], rows: Array.from({ length: 30 }, () => ["1"]) })?.rows.length === 20,
);
const fields = testParameterFields({ names: ["role", "Password"], rows: [["Admin", "x<y"]] });
check(
  "test cases: parameters saved as Azure Test Plans fields, values escaped",
  fields["Microsoft.VSTS.TCM.Parameters"] ===
    '<parameters><param name="role" bind="default"/><param name="Password" bind="default"/></parameters>' &&
    fields["Microsoft.VSTS.TCM.LocalDataSource"].includes("<Table1><role>Admin</role><Password>x&lt;y</Password></Table1></NewDataSet>") &&
    fields["Microsoft.VSTS.TCM.LocalDataSource"].includes('<xs:element name="Password" type="xs:string" minOccurs="0" />'),
  fields,
);
check(
  "test cases: a shared step is saved as a reference",
  testStepsXml([
    { action: "", sharedStepsId: 41 },
    { action: "When a", expected: "Then b" },
  ]).startsWith('<steps id="0" last="3"><compref id="2" ref="41"/><step id="3" type="ValidateStep">'),
);
const planned = readNewItems({
  items: [
    {
      type: "Test Case",
      title: "t",
      steps: [{ sharedStepsId: 41, action: "ignored" }, { sharedStepsId: -3 }, { action: "When a" }, { sharedStepsId: "7" }],
      parameters: { names: ["role"], rows: [["Admin"]] },
    },
  ],
});
check(
  "create work items: shared steps need a whole positive id; parameters cleaned",
  JSON.stringify(planned[0].steps) === JSON.stringify([{ action: "", sharedStepsId: 41 }, { action: "When a" }]) &&
    planned[0].parameters?.names[0] === "role",
  planned[0],
);
check(
  "test cases: the project's shared steps are offered, none means no section",
  sharedStepsBlock([]) === "" &&
    sharedStepsBlock([{ id: 41, title: "Sign in", steps: ["Given the sign-in page"] }]).includes("- #41 Sign in: Given the sign-in page"),
);
check(
  "test cases: a gap no case covers is reported",
  stillMissing(["More than 10000 rows is refused", "Inactive customers are left out"], forGaps).join() ===
    "Inactive customers are left out" && stillMissing(["a"], [{ title: "t", steps: step }]).length === 0,
);

// ---- Registration ----
check(
  "registration: both are read tools with cards, the box shows Estimate on stories",
  !WRITE_TOOLS.has("suggest_estimate") &&
    !WRITE_TOOLS.has("check_test_coverage") &&
    CARD_TOOLS.has("suggest_estimate") &&
    CARD_TOOLS.has("check_test_coverage") &&
    STUDIO_ACTIONS.find((action) => action.id === "estimate")?.pipeline === "suggest_estimate" &&
    STUDIO_ACTIONS.find((action) => action.id === "tests")?.pipeline === "check_test_coverage" &&
    boxActions("requirement", DEFAULT_FEATURES)
      .map((action) => action.id)
      .join() === "quality,delivery,codeImpact,estimate,templates",
);

// ---- Improve ----
const improvement = parseImprovement(
  {
    title: { needs_change: false, translated: false, reason: "Clear.", text: "" },
    description: { needs_change: false, translated: true, reason: "Already clear; translated.", text: "Ops needs a CSV." },
    acceptance_criteria: {
      needs_change: true,
      reason: "The limit case was missing.",
      items: [{ text: "Only active customers" }, { text: "More than 10000 rows is refused", inferred: true }],
    },
    missing_items: [
      { title: "Build the export endpoint", description: "API", reason: "No child does it." },
      { title: "write the csv", description: "", reason: "" },
    ],
  },
  ["Write the CSV"],
);
check(
  "improve: verdicts per field, translation kept apart, inferred marked",
  improvement.title.verdict === "good" &&
    !improvement.title.text &&
    improvement.description.verdict === "translated" &&
    improvement.criteria.verdict === "improved" &&
    improvement.criteria.text === "- Only active customers\n- More than 10000 rows is refused" &&
    improvement.inferred.join() === "More than 10000 rows is refused",
  improvement,
);
check(
  "improve: a missing item that repeats a child is dropped",
  improvement.missing.map((entry) => entry.title).join() === "Build the export endpoint",
);
check(
  "improve: a change with no text stays good",
  parseImprovement({ title: { needs_change: true, reason: "x", text: "" }, description: {}, acceptance_criteria: {} }, []).title.verdict ===
    "good",
);

// ---- Find implementation ----
check(
  "find: terms cleaned, short and duplicate ones dropped",
  parseTerms({ terms: ['"csvExport"', "ab", "csvExport", "Customer*"] }).join() === "csvExport,Customer",
);
const hitsRanked = rankHits([
  { repository: "web", path: "/src/export/csvExport.ts", term: "csvExport", matches: 4 },
  { repository: "web", path: "/src/export/csvExport.ts", term: "customer", matches: 2 },
  { repository: "web", path: "/src/customers/list.ts", term: "customer", matches: 9 },
  { repository: "web", path: "/node_modules/csv/index.js", term: "csvExport", matches: 9 },
  { repository: "web", path: "/docs/logo.png", term: "customer", matches: 1 },
]);
check(
  "find: files with more terms first, build output and images left out",
  hitsRanked.map((entry) => entry.path).join() === "/src/export/csvExport.ts,/src/customers/list.ts",
  hitsRanked,
);
const found1 = parsePlaces(
  {
    summary: "In the export module.",
    places: [
      { repository: "WEB", path: "/src/export/csvExport.ts", kind: "file", reason: "Holds the export.", confidence: "high" },
      { repository: "web", path: "/src/export/", kind: "folder", reason: "New code goes here.", confidence: "odd" },
      { repository: "web", path: "/src/invented.ts", reason: "made up" },
      { repository: "web", path: "/src/export/csvExport.ts", reason: "again" },
    ],
  },
  hitsRanked,
);
check(
  "find: only found files and their folders, repository spelled as found",
  found1.places.length === 2 &&
    found1.places[0].repository === "web" &&
    found1.places[1].kind === "folder" &&
    found1.places[1].confidence === "medium",
  found1,
);
let invented = false;
try {
  parsePlaces({ places: [{ repository: "web", path: "/nowhere.ts" }] }, hitsRanked);
} catch {
  invented = true;
}
check("find: an answer of only invented places is refused", invented);
check(
  "find: comment lists the places as links",
  placesComment("Where", "Sum.", [{ ...found1.places[0], url: "https://x/y" }]).includes("[/src/export/csvExport.ts](https://x/y)"),
);

check(
  "code impact: past work's repository ranks a file higher, tie broken by it",
  rankHits(
    [
      { repository: "api", path: "/src/export.ts", term: "csvExport", matches: 2 },
      { repository: "web", path: "/src/export.ts", term: "csvExport", matches: 2 },
    ],
    new Set(["web"]),
  )[0].repository === "web",
);
const treePlaces = parsePlaces(
  { summary: "S", places: [{ repository: "web", path: "/src/export/csvExport.ts", items: [99, "#7", 12345], reason: "r" }] },
  hitsRanked,
  [99, 7],
);
check(
  "code impact: a place keeps only child ids that were sent; the comment names them",
  treePlaces.places[0].items?.join() === "99,7" &&
    placesComment("Code impact", "S", treePlaces.places).includes("(#99, #7)") &&
    parsePlaces({ places: [{ repository: "web", path: "/src/export/csvExport.ts", items: [99] }] }, hitsRanked).places[0].items ===
      undefined,
  treePlaces,
);
check(
  "code impact: repositories of linked commits, pull requests and branches, other links ignored",
  pastWorkRepositoryIds([
    { rel: "ArtifactLink", url: "vstfs:///Git/Commit/p1%2FR1%2Fabc" },
    { rel: "ArtifactLink", url: "vstfs:///Git/PullRequestId/p1%2Fr2%2F42" },
    { rel: "ArtifactLink", url: "vstfs:///Git/Ref/p1%2Fr3%2FGBmain" },
    { rel: "ArtifactLink", url: "vstfs:///Build/Build/7" },
    { rel: "System.LinkTypes.Related", url: "vstfs:///Git/Commit/p1%2Fr9%2Fabc" },
  ]).join() === "r1,r2,r3",
);
{
  const all = Array.from({ length: 50 }, (_, index) => `repo${index + 1}`);
  const plan = pathRepositories(all, [], ["repo40", "REPO45"]);
  const picked = pathRepositories(all, ["REPO3", "repo7", "gone"], []);
  check(
    "code impact: without Code Search, 10 of 50 repositories read, past work first, the rest reported",
    plan.search.length === 10 &&
      plan.search[0] === "repo40" &&
      plan.search[1] === "repo45" &&
      plan.skipped.length === 40 &&
      picked.search.join() === "repo3,repo7" &&
      picked.skipped.length === 0,
    plan,
  );
}

// ---- Analyze ----
let noStatus = false;
try {
  parseAnalysis({ status: "fine", sections: [{ key: "tests", verdict: "good", points: ["x"] }] }, "story");
} catch {
  noStatus = true;
}
check("analyze: an answer without a valid status is refused", noStatus);
const analysis = parseAnalysis(
  {
    status: "at_risk",
    summary: "Tests fail.",
    sections: [
      { key: "tests", verdict: "problem", points: ["One test fails."] },
      { key: "scope", verdict: "good", points: ["Not a story section."] },
      { key: "consistency", verdict: "odd", points: ["Criteria match."] },
      { key: "tests", verdict: "good", points: ["Repeated."] },
    ],
    actions: ["Fix #301"],
  },
  "story",
);
check(
  "analyze: sections in the fixed order, unknown and repeated ones dropped, odd verdicts watched",
  analysis.sections.map((section) => `${section.key}:${section.verdict}`).join() === "consistency:watch,tests:problem",
  analysis,
);

// ---- Describe a pull request ----
const labels = {
  heading: "What it does",
  changes: "Changes",
  impact: "Impact",
  criteria: "Criteria",
  verdicts: { met: "met", partly: "partly", not_met: "not met", unknown: "?" },
  risks: "Check",
  testing: "Test",
  workItems: "Items",
};
const described = parseDescription({
  summary: "Adds the CSV export.",
  changes: ["• Add export endpoint", "Add button"],
  impact: "Ops can export.",
  criteria: { verdict: "partly", note: "Row limit missing." },
  risks: ["console.log left in export.ts"],
  testing: ["Export 3 customers", "Export 10001 customers"],
});
check("describe: bullets cleaned, verdict kept", described.changes[0] === "Add export endpoint" && described.criteria.verdict === "partly");
const fullBlock = composeBlock(labels, described, [99], 4000);
const shortBlock = composeBlock(labels, described, [99], fullBlock.length - 30);
check(
  "describe: block between markers, shortened from the testing steps first",
  fullBlock.startsWith(START) &&
    fullBlock.endsWith(END) &&
    fullBlock.includes("Items: #99") &&
    !shortBlock.includes("Export 10001") &&
    shortBlock.includes("Add button"),
  shortBlock,
);
const merged = mergeDescription(`People wrote this.\n\n${START}\nold\n${END}\nAnd this.`, fullBlock);
check(
  "describe: people's text kept, the old block replaced",
  merged.startsWith("People wrote this.") &&
    merged.includes("And this.") &&
    !merged.includes("old") &&
    humanText(merged) === "People wrote this.\n\nAnd this.",
  merged,
);
check(
  "describe: lock files, build output and deleted files aren't diffed",
  filesToDiff([
    { path: "/package-lock.json", changeType: "edit" },
    { path: "/dist/app.js", changeType: "edit" },
    { path: "/src/old.ts", changeType: "delete" },
    { path: "/src/export.ts", changeType: "add" },
  ])
    .map((file) => file.path)
    .join() === "/src/export.ts",
);

// ---- Release notes ----
const noteItems = [
  { id: 1, type: "Feature", title: "Reports", kind: "feature" as const, description: "", criteria: "", group: "Reports" },
  { id: 2, type: "User Story", title: "csv export endpoint", kind: "story" as const, description: "", criteria: "", group: "Reports" },
  { id: 3, type: "Bug", title: "Export crash", kind: "bug" as const, description: "", criteria: "", group: "" },
];
const parsedNotes = parseNotes(
  {
    intro: "This sprint brings exports.",
    highlights: ["Export customers to CSV"],
    entries: [
      { id: 2, title: "Customer export", text: "Export customers to CSV.", benefit: "" },
      { id: 3, title: "Export no longer crashes", text: "Large exports work." },
      { id: 9, title: "Invented", text: "Not sent." },
    ],
  },
  noteItems,
);
check(
  "notes: unknown ids dropped, a skipped item keeps its title",
  parsedNotes.entries.length === 3 &&
    parsedNotes.entries[0].title === "Reports" &&
    !parsedNotes.entries.some((entry) => entry.title === "Invented"),
  parsedNotes,
);
const repeated = parseNotes(
  {
    entries: [
      { id: 1, title: "Reports", text: "reports." },
      { id: 2, title: "", text: "CSV export endpoint" },
    ],
  },
  noteItems,
);
check(
  "notes: a text that only repeats the title is dropped",
  repeated.entries[0].text === "" && repeated.entries[1].text === "" && repeated.entries[1].title === "csv export endpoint",
  repeated,
);
let noEntries = false;
try {
  parseNotes({ entries: [{ id: 9, title: "x", text: "y" }] }, noteItems);
} catch {
  noEntries = true;
}
check("notes: an answer with none of the items sent is refused", noEntries);
const noteText = notesMarkdown(
  { title: "Release notes", highlights: "Highlights", fixed: "Fixed", other: "Other" },
  parsedNotes,
  noteItems,
  new Set([1, 2, 3]),
);
check(
  "notes: grouped by parent, fixed bugs last, unticked entries left out",
  noteText.indexOf("## Reports") < noteText.indexOf("## Fixed") &&
    noteText.includes("**Customer export**: Export customers to CSV. (#2)") &&
    !notesMarkdown({ title: "R", highlights: "H", fixed: "F", other: "O" }, parsedNotes, noteItems, new Set([1, 2])).includes("Fixed"),
  noteText,
);

// ---- Both pipelines against a stand-in ----
const project: AdoProject = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
const wi = (rel: string, id: number) => ({ rel, url: `https://dev.azure.com/contoso/_apis/wit/workItems/${id}` });
const items: Record<number, { fields: Record<string, unknown>; relations?: { rel: string; url: string }[] }> = {
  99: {
    fields: {
      "System.Title": "Export customers to CSV",
      "System.WorkItemType": "User Story",
      "System.Description": "<p>Ops wants a CSV of customers.</p>",
      "Microsoft.VSTS.Common.AcceptanceCriteria": "<ul><li>Only active customers</li><li>At most 10000 rows</li></ul>",
      "System.AreaPath": "Shop\\Web",
      "System.IterationPath": "Shop\\Sprint 3",
      "Microsoft.VSTS.Scheduling.StoryPoints": 8,
    },
    relations: [wi("System.LinkTypes.Hierarchy-Reverse", 7), wi("Microsoft.VSTS.Common.TestedBy-Forward", 301)],
  },
  7: {
    fields: {
      "System.Title": "Reporting",
      "System.WorkItemType": "Feature",
      "System.Description": "Reports for ops",
      "System.State": "Active",
    },
    relations: [
      wi("System.LinkTypes.Hierarchy-Forward", 99),
      wi("System.LinkTypes.Hierarchy-Forward", 501),
      wi("System.LinkTypes.Hierarchy-Forward", 601),
      { rel: "ArtifactLink", url: "vstfs:///Git/Commit/p1%2Fr1%2Fabc" },
    ],
  },
  501: {
    fields: {
      "System.Title": "Export crashes",
      "System.WorkItemType": "Bug",
      "Microsoft.VSTS.TCM.ReproSteps": "<ol><li>Open Export</li><li>Pick 0 customers</li></ol><p>The page crashes.</p>",
      "System.State": "Active",
      "System.CreatedDate": "2026-11-20T00:00:00Z",
    },
  },
  502: {
    fields: {
      "System.Title": "Internal cleanup",
      "System.WorkItemType": "Bug",
      "System.State": "Closed",
      "System.Tags": "tech; No-Release-Notes",
    },
  },
  503: {
    fields: {
      "System.Title": "Export fails for an empty list",
      "System.WorkItemType": "Bug",
      "System.State": "Active",
      "Microsoft.VSTS.Common.Severity": "2 - High",
      "Microsoft.VSTS.TCM.ReproSteps":
        "<ol><li>Open Export</li><li>Pick no customers</li></ol><p>TypeError: rows is undefined at csvExport</p>",
      "Microsoft.VSTS.TCM.SystemInfo": "<p>Chrome 131, build 2026.11.3</p>",
    },
    relations: [wi("System.LinkTypes.Hierarchy-Reverse", 99), wi("Microsoft.VSTS.Common.TestedBy-Forward", 301)],
  },
  601: { fields: { "System.Title": "Ops team capacity", "System.WorkItemType": "Risk", "System.State": "Active" } },
  301: {
    fields: {
      "System.Title": "Export active customers",
      "System.WorkItemType": "Test Case",
      "Microsoft.VSTS.TCM.Steps":
        '<steps><step id="1"><parameterizedString>Given active customers</parameterizedString><parameterizedString>Then they are exported</parameterizedString></step></steps>',
    },
  },
};
pool.forEach((past) => {
  items[past.id] = {
    fields: {
      "System.Title": past.title,
      "System.WorkItemType": "User Story",
      "System.AreaPath": past.areaPath,
      "Microsoft.VSTS.Scheduling.StoryPoints": past.points,
      ...(past.parentId ? { "System.Parent": past.parentId } : {}),
    },
  };
});
const wiqls: string[] = [];
const pointBatches: number[][] = [];
const codeSearches: { searchText: string; filters: Record<string, string[]> }[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
(globalThis as any).fetch = async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname);
  if (path.endsWith("/work/backlogconfiguration"))
    return json({
      portfolioBacklogs: [{ id: "f", name: "Features", rank: 2, workItemTypes: [{ name: "Feature" }] }],
      requirementBacklog: { id: "r", name: "Stories", rank: 1, workItemTypes: [{ name: "User Story" }] },
      taskBacklog: { id: "t", name: "Tasks", rank: 0, workItemTypes: [{ name: "Task" }] },
    });
  if (/workitemtypes\/User Story\/fields$/.test(path))
    return json({ value: [{ referenceName: "Microsoft.VSTS.Scheduling.StoryPoints", name: "Story Points" }] });
  if (path.endsWith("/_apis/wit/workitemtypes"))
    return json({
      value: ["User Story", "Bug", "Feature", "Risk", "Test Case"].map((name) => ({
        name,
        states: [
          { name: "New", category: "Proposed" },
          { name: "Active", category: "InProgress" },
          { name: "Closed", category: "Completed" },
        ],
      })),
    });
  if (path.endsWith("/workitemtypecategories/Microsoft.BugCategory")) return json({ defaultWorkItemType: { name: "Bug" } });
  if (path.endsWith("/_apis/projects/p1/teams")) return json({ value: [{ id: "t1", name: "Shop Team" }] });
  if (path.endsWith("/t1/_apis/work/teamsettings/iterations"))
    return json({
      value: [
        { id: "i2", name: "Sprint 2", path: "Shop\\Sprint 2", attributes: { timeFrame: "past" } },
        { id: "i3", name: "Sprint 3", path: "Shop\\Sprint 3", attributes: { timeFrame: "current" } },
      ],
    });
  if (path.endsWith("/t1/_apis/work/teamsettings/teamfieldvalues"))
    return json({ values: [{ value: "Shop\\Web", includeChildren: true }] });
  if (path.endsWith("/_apis/wit/wiql")) {
    const query = JSON.parse(String(init?.body)).query as string;
    wiqls.push(query);
    if (query.includes("UNDER 'Shop\\Sprint 3'")) return json({ workItems: [{ id: 99 }, { id: 501 }, { id: 502 }] });
    const ids = query.includes("[System.Parent] = 7") ? [11] : pool.map((past) => past.id);
    return json({ workItems: ids.map((id) => ({ id })) });
  }
  const one = /\/_apis\/wit\/workitems\/(\d+)$/i.exec(path);
  if (one && items[Number(one[1])]) return json({ id: Number(one[1]), rev: 1, url: "", relations: [], ...items[Number(one[1])] });
  if (/\/comments$/.test(path))
    return json({ comments: [{ text: "<p>Do we need emails too?</p>" }, { text: "AI Test Case Creator ran" }] });
  if (path.endsWith("/_apis/wit/workitems")) {
    const wanted = (url.searchParams.get("ids") || "").split(",").map(Number);
    return json({ value: wanted.filter((id) => items[id]).map((id) => ({ id, rev: 1, url: "", ...items[id] })) });
  }
  if (/\/git\/pullrequests\/42$/i.test(path))
    return json({
      pullRequestId: 42,
      title: "CSV export",
      description: "Asked by ops.",
      status: "active",
      sourceRefName: "refs/heads/feature/99-csv",
      targetRefName: "refs/heads/main",
      repository: { id: "r1", name: "web" },
    });
  if (/pullRequests\/42\/iterations$/i.test(path))
    return json({ value: [{ id: 1, sourceRefCommit: { commitId: "new" }, commonRefCommit: { commitId: "old" } }] });
  if (/pullRequests\/42\/iterations\/1\/changes$/i.test(path))
    return json({
      changeEntries: [
        { item: { path: "/src/export.ts" }, changeType: "edit" },
        { item: { path: "/package-lock.json" }, changeType: "edit" },
      ],
    });
  if (/pullRequests\/42\/workitems$/i.test(path)) return json({ value: [{ id: "99" }] });
  if (/repositories\/r1\/items$/i.test(path))
    return json({ content: url.searchParams.get("versionDescriptor.version") === "new" ? "a\nb\nexportCsv()\n" : "a\nb\n" });
  if (path.endsWith("/_apis/test/points") && pointBatches.push(JSON.parse(String(init?.body)).pointsFilter.testcaseIds))
    return json({
      points: [
        { testCase: { id: "301" }, outcome: "Passed", lastUpdatedDate: "2026-11-01" },
        { testCase: { id: "301" }, outcome: "Failed", lastUpdatedDate: "2026-11-02" },
      ],
    });
  if (path.endsWith("/_apis/git/repositories"))
    return json({
      value: [
        { id: "r1", name: "web", defaultBranch: "refs/heads/main" },
        { id: "r2", name: "api", defaultBranch: "refs/heads/main" },
      ],
    });
  if (path.endsWith("/_apis/search/codesearchresults")) {
    const body = JSON.parse(String(init?.body));
    codeSearches.push(body);
    const term = body.searchText as string;
    const files: Record<string, string[]> = {
      csvExport: ["/src/export/csvExport.ts"],
      customer: ["/src/export/csvExport.ts", "/src/customers/list.ts"],
    };
    return json({
      results: (files[term] || []).map((file) => ({ path: file, repository: { name: "web" }, matches: { content: [{}, {}] } })),
    });
  }
  return json({ message: `unexpected ${path}` }, 404);
};

const prompts: { system: string; user: string }[] = [];
let answers: string[] = [];
const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "tr",
  complete: async (system, user) => {
    prompts.push({ system, user });
    return answers.shift() || "";
  },
};
const toolCtx = { ...ctx, runTool: async () => "" };

(async () => {
  let retried = 0;
  await askJson({ complete: async () => (retried++ ? '{"ok":true}' : "sorry") }, "s", "u", (value) => value.ok);
  check("askJson: an answer that isn't JSON is asked once more", retried === 2);

  answers = [
    "not json",
    JSON.stringify({
      ...dims,
      comparisons: [{ id: 11, this_item_is: "larger", reason: "more rules" }],
      points: 5,
      runner_up: 3,
      confidence: "medium",
      summary: "Like the invoice export plus a filter.",
      questions: ["Emails too?"],
      split: null,
    }),
  ];
  const estimate = (await estimateTools.run(toolCtx, "suggest_estimate", { id: 99 })) as Record<string, any>;
  const sent = prompts[prompts.length - 1];
  check("estimate: asked again after a non-JSON answer, then read", estimate.calls === 2 && estimate.suggestion?.points === 5, estimate);
  check(
    "estimate: the item's own value is never sent",
    !sent.user.includes("8 points – Export customers") && !/Story Points: 8/.test(sent.user),
  );
  check(
    "estimate: the current value stays for the card",
    estimate.current === 8 && estimate.field?.ref === "Microsoft.VSTS.Scheduling.StoryPoints",
  );
  check("estimate: written in the project's content language", sent.system.includes("in Turkish"));
  check("estimate: AI tool comments left out, people's kept", sent.user.includes("Do we need emails") && sent.user.includes("1 automated"));
  check(
    "estimate: past stories of the same type and window, the item excluded",
    wiqls.some((query) => query.includes("<> 99") && query.includes("'User Story'")),
  );
  check("estimate: brief for the closing line", estimate.brief === "Like the invoice export plus a filter.");

  answers = [
    JSON.stringify({
      decision: "INSUFFICIENT",
      reason: "The row limit isn't tested.",
      covered_scenarios: [{ scenario: "Only active customers", test_cases: [301] }],
      missing_scenarios: ["More than 10000 rows is refused"],
    }),
    JSON.stringify({
      test_cases: [{ title: "Row limit", steps: [{ action: "Given 10001 active customers", expected: "Then the export is refused" }] }],
    }),
  ];
  const coverage = (await coverageTools.run(toolCtx, "check_test_coverage", { id: 99 })) as Record<string, any>;
  const coverageCall = prompts[prompts.length - 2];
  check(
    "coverage: existing steps sent to the coverage call",
    coverageCall.user.includes("Test Case #301") && coverageCall.user.includes("Given active customers"),
  );
  check(
    "coverage: covered by #301, one missing, one proposed",
    coverage.decision === "INSUFFICIENT" && coverage.covered[0].testCases[0].id === 301 && coverage.proposed.length === 1,
    coverage,
  );
  check(
    "coverage: only the missing scenarios are asked for",
    prompts[prompts.length - 1].user.includes("Generate test cases ONLY for these"),
  );

  answers = [
    JSON.stringify({
      test_cases: [
        {
          title: "Empty file name",
          priority: 2,
          test_data: "",
          steps: [{ action: "Given the export", expected: "Then it is not accepted" }],
        },
      ],
    }),
  ];
  const negative = (await coverageTools.run(toolCtx, "check_test_coverage", { id: 99, focus: "negative" })) as Record<string, any>;
  const negativeCall = prompts[prompts.length - 1];
  check(
    "coverage: a focus skips the coverage check and asks for that kind, listing what exists",
    negative.decision === "FOCUS" &&
      negative.focus === "negative" &&
      negative.proposed[0].priority === 2 &&
      negativeCall.system.includes("NEGATIVE AND EDGE") &&
      negativeCall.user.includes("#301"),
    negative,
  );
  answers = [
    JSON.stringify({
      test_cases: [
        { title: "Export with no customers", priority: 1, steps: [{ action: "Given 0 customers", expected: "Then the page shows" }] },
      ],
    }),
  ];
  const regression = (await coverageTools.run(toolCtx, "check_test_coverage", { id: 501 })) as Record<string, any>;
  const regressionCall = prompts[prompts.length - 1];
  check(
    "coverage: a bug gets regression tests from its repro steps",
    regression.focus === "regression" && regressionCall.system.includes("REGRESSION") && regressionCall.user.includes("Pick 0 customers"),
    regression,
  );

  answers = [
    JSON.stringify({
      title: { needs_change: false, reason: "Clear." },
      description: { needs_change: true, reason: "Who and why were missing.", text: "Ops needs a CSV of active customers to call them." },
      acceptance_criteria: { needs_change: false, reason: "Testable." },
      missing_items: [{ title: "Build the export endpoint", description: "API", reason: "Nothing does it yet." }],
    }),
  ];
  const improved = (await improveTools.run(toolCtx, "improve_work_item", { id: 99, language: "de" })) as Record<string, any>;
  const improveCall = prompts[prompts.length - 1];
  check(
    "improve: the parent is background, the language is the one picked",
    improveCall.user.includes("Parent Feature (background only)") && improveCall.system.includes("The output language is German"),
  );
  check(
    "improve: only the changed field becomes a rewrite, with a diff",
    improved.rewrites.length === 1 &&
      improved.rewrites[0].field === "System.Description" &&
      improved.rewrites[0].diff.length > 0 &&
      improved.childType === "Task" &&
      improved.language === "de",
    improved,
  );

  answers = [
    JSON.stringify({ terms: ["csvExport", "customer"] }),
    JSON.stringify({
      summary: "The export module.",
      places: [{ repository: "web", path: "/src/export/csvExport.ts", kind: "file", reason: "Holds the export.", confidence: "high" }],
    }),
  ];
  const found = (await findTools.run(toolCtx, "find_implementation", { id: 99 })) as Record<string, any>;
  check(
    "find: code search, ranked candidates sent, linked place back",
    found.searched === "code" &&
      found.candidates === 2 &&
      prompts[prompts.length - 1].user.includes("web: /src/export/csvExport.ts (terms: csvExport, customer)") &&
      found.places[0].url.includes("/_git/web?path=") &&
      found.calls === 2,
    found,
  );
  answers = [
    JSON.stringify({ terms: ["csvExport", "customer"] }),
    JSON.stringify({
      summary: "Stories land in the export module.",
      places: [
        { repository: "web", path: "/src/export/csvExport.ts", kind: "file", reason: "Export.", confidence: "high", items: [99, 4242] },
      ],
    }),
  ];
  const impact = (await findTools.run(toolCtx, "find_implementation", { id: 7 })) as Record<string, any>;
  check(
    "code impact: a Feature reads its child items and maps them to places",
    impact.scope === "tree" &&
      impact.children.length === 3 &&
      prompts[prompts.length - 2].user.includes("#99 User Story: Export customers to CSV") &&
      prompts[prompts.length - 1].system.includes('"items"') &&
      impact.places[0].items.join() === "99" &&
      impact.repositories.all.join() === "web,api" &&
      impact.repositories.past.join() === "web" &&
      impact.repositories.chosen.length === 0 &&
      impact.scopeKey === "p1" &&
      codeSearches[codeSearches.length - 1].filters.Repository === undefined,
    impact,
  );
  answers = [JSON.stringify({ terms: ["csvExport"] })];
  const scoped = (await findTools.run(toolCtx, "find_implementation", { id: 7, repositories: ["API", "gone"] })) as Record<string, any>;
  check(
    "code impact: chosen repositories go to Code Search, a fallback reads only those",
    codeSearches[codeSearches.length - 1].filters.Repository.join() === "api" &&
      scoped.repositories.chosen.join() === "api" &&
      scoped.searched === "paths" &&
      scoped.repositories.searched === 1 &&
      scoped.places.length === 0 &&
      scoped.calls === 1,
    scoped,
  );
  answers = [
    JSON.stringify({ terms: ["csvExport", "customer"] }),
    JSON.stringify({
      summary: "An empty list breaks the CSV export.",
      root_cause: "csvExport reads rows before checking the list is empty.",
      confidence: "HIGH",
      places: [
        { repository: "web", path: "/src/export/csvExport.ts", kind: "file", reason: "Builds the rows.", confidence: "high" },
        { repository: "web", path: "/src/invented.ts", kind: "file", reason: "Not in the list.", confidence: "high" },
      ],
      fix_plan: ["Return a header-only file for an empty list."],
      verify: ["Export with no customers", "Add a unit test for an empty list"],
      missing: ["Build number of the server"],
    }),
  ];
  const inspected = (await inspectTools.run(toolCtx, "inspect_bug", { id: 503 })) as Record<string, any>;
  const bugPrompt = prompts[prompts.length - 2].user;
  check(
    "inspect bug: reads repro, system info, comments, parent and test outcomes, then searches and keeps only real places",
    bugPrompt.includes("TypeError: rows is undefined at csvExport") &&
      bugPrompt.includes("Chrome 131") &&
      bugPrompt.includes("Severity: 2 - High") &&
      bugPrompt.includes("Do we need emails too?") &&
      bugPrompt.includes("Parent User Story #99 (background only): Export customers to CSV") &&
      bugPrompt.includes("#301 Export active customers (last: Failed)") &&
      prompts[prompts.length - 1].user.includes("web: /src/export/csvExport.ts (terms: csvExport, customer)") &&
      prompts[prompts.length - 1].system.includes("Turkish") &&
      inspected.rootCause.startsWith("csvExport reads rows") &&
      inspected.confidence === "high" &&
      inspected.places.length === 1 &&
      inspected.places[0].url.includes("/_git/web?path=") &&
      inspected.places[0].terms.join() === "csvExport,customer" &&
      inspected.fixPlan.length === 1 &&
      inspected.verify.length === 2 &&
      inspected.missing[0] === "Build number of the server" &&
      inspected.repositories.all.join() === "web,api" &&
      inspected.scopeKey === "p1" &&
      inspected.calls === 2,
    inspected,
  );
  answers = [JSON.stringify({ terms: ["nothingMatches"] }), JSON.stringify({ root_cause: "Somewhere in export.", places: [] })];
  const blind = (await inspectTools.run(toolCtx, "inspect_bug", { id: 503, repositories: ["web"] })) as Record<string, any>;
  check(
    "inspect bug: no code found still gives a cause and no places; the chosen repository goes to Code Search",
    blind.places.length === 0 &&
      blind.rootCause === "Somewhere in export." &&
      blind.confidence === "medium" &&
      prompts[prompts.length - 1].system.includes('"places": []') &&
      codeSearches[codeSearches.length - 1].filters.Repository.join() === "web",
    blind,
  );
  let noCause = false;
  try {
    parseInspection({ summary: "x" }, []);
  } catch {
    noCause = true;
  }
  const comment = inspectionComment(
    { heading: "Inspect bug", cause: "Cause", where: "Where", plan: "Plan", verify: "Verify", missing: "Missing" },
    inspected as any,
  );
  check(
    "inspect bug: an answer without a root cause is asked again; the comment has every section",
    noCause &&
      comment.includes("**Cause**") &&
      comment.includes("[/src/export/csvExport.ts](") &&
      comment.includes("1. Return a header-only file") &&
      comment.includes("- Build number of the server"),
    comment,
  );
  check("inspect bug: read-only and shown as a card", !WRITE_TOOLS.has("inspect_bug") && CARD_TOOLS.has("inspect_bug"));
  check(
    "find and improve: read-only and shown as cards",
    !WRITE_TOOLS.has("find_implementation") &&
      !WRITE_TOOLS.has("improve_work_item") &&
      CARD_TOOLS.has("find_implementation") &&
      CARD_TOOLS.has("improve_work_item"),
  );

  answers = [
    JSON.stringify({
      status: "at_risk",
      summary: "One bug and a failing test.",
      sections: [
        { key: "scope", verdict: "watch", points: ["#99 is open."] },
        { key: "quality", verdict: "problem", points: ["#501 is open."] },
        { key: "tests", verdict: "problem", points: ["#301 failed."] },
        { key: "risks", verdict: "watch", points: ["Risk #601 is open."] },
      ],
      actions: ["Fix #501"],
    }),
  ];
  const analyzed = (await analyzeTools.run(toolCtx, "analyze_delivery", { id: 7 })) as Record<string, any>;
  const analyzeCall = prompts[prompts.length - 1];
  check(
    "analyze: a Feature counts its stories, bugs, risks and the latest test outcome",
    analyzed.mode === "feature" &&
      analyzed.counts.stories === 1 &&
      analyzed.counts.bugsOpen === 1 &&
      analyzed.counts.risksOpen === 1 &&
      analyzed.counts.tests === 1 &&
      analyzed.counts.failed === 1 &&
      analyzed.sections.length === 4,
    analyzed,
  );
  check(
    "analyze: the facts are in the prompt, in the content language",
    analyzeCall.user.includes("#99 Export customers to CSV") &&
      analyzeCall.user.includes("Risk #601") &&
      analyzeCall.system.includes("in Turkish"),
  );

  answers = [
    JSON.stringify({
      summary: "Adds the CSV export.",
      changes: ["Add exportCsv"],
      impact: "Ops can export customers.",
      criteria: { verdict: "partly", note: "No row limit." },
      risks: [],
      testing: ["Export active customers"],
    }),
  ];
  const description = (await describeTools.run(toolCtx, "describe_pull_request", { id: 42 })) as Record<string, any>;
  const describeCall = prompts[prompts.length - 1];
  check(
    "describe: the diff and the story's criteria are sent, the lock file isn't diffed",
    describeCall.user.includes("+") &&
      describeCall.user.includes("exportCsv()") &&
      describeCall.user.includes("Acceptance criteria: - Only active customers") &&
      !describeCall.user.includes("## Diff of /package-lock.json"),
    describeCall.user.slice(0, 1500),
  );
  check(
    "describe: people's text first, then the block, within 4000",
    description.proposed.startsWith("Asked by ops.") &&
      description.proposed.includes(START) &&
      description.proposed.length <= 4000 &&
      description.files.diffed === 1,
    description,
  );
  check(
    "describe: the write is approved, the action only reads",
    WRITE_TOOLS.has("update_pull_request_description") && !WRITE_TOOLS.has("describe_pull_request"),
  );

  answers = [
    JSON.stringify({
      intro: "Exports arrive.",
      highlights: ["Customers export to CSV"],
      entries: [
        { id: 99, title: "Customer export", text: "Export active customers to CSV.", benefit: "" },
        { id: 501, title: "Export no longer crashes", text: "Exports finish.", benefit: "" },
      ],
    }),
  ];
  const released = (await releaseNotesTools.run(toolCtx, "write_release_notes", {})) as Record<string, any>;
  const notesQuery = wiqls[wiqls.length - 1];
  check(
    "notes: the team's current sprint and areas, completed states only, tagged items left out",
    released.sprint?.name === "Sprint 3" &&
      notesQuery.includes("UNDER 'Shop\\Sprint 3'") &&
      notesQuery.includes("UNDER 'Shop\\Web'") &&
      notesQuery.includes("'Closed'") &&
      !notesQuery.includes("'Active'") &&
      released.items.map((item: any) => item.id).join() === "99,501" &&
      released.skipped[0]?.id === 502,
    released,
  );

  // ---- Cards ----
  const proposals: { tool: string; args: any }[] = [];
  const actions = { ask: () => undefined, propose: (tool: string, args: any) => proposals.push({ tool, args }), run: () => undefined };
  const estimateHtml: string = renderToStaticMarkup(
    React.createElement(CardActionsContext.Provider, { value: actions }, estimateCards.render("suggest_estimate", estimate, false)),
  );
  check(
    "estimate card: value, scale with the pick, apply and poker",
    estimateHtml.includes("Apply 5") &&
      estimateHtml.includes('aria-checked="true"') &&
      estimateHtml.includes("Planning poker") &&
      estimateHtml.includes("Now 8"),
    ["Apply 5", 'aria-checked="true"', "Planning poker", "Now 8"].filter((part) => !estimateHtml.includes(part)),
  );
  const coverageHtml = renderToStaticMarkup(
    React.createElement(CardActionsContext.Provider, { value: actions }, coverageCards.render("check_test_coverage", coverage, false)),
  );
  check(
    "coverage card: gaps, covered by #301, create one",
    coverageHtml.includes("Gaps found") && coverageHtml.includes("#301") && coverageHtml.includes("Create 1 test cases"),
  );
  check(
    "coverage card: a priority per case and more kinds of tests",
    coverageHtml.includes('aria-label="Priority"') && coverageHtml.includes("More tests:") && coverageHtml.includes(">Security<"),
  );
  const outlineHtml = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: actions },
      coverageCards.render(
        "check_test_coverage",
        {
          ...coverage,
          proposed: [
            {
              title: "Sign in with each role",
              steps: [
                { action: "", expected: "", sharedStepsId: 41 },
                { action: "When @role signs in", expected: "" },
              ],
              parameters: { names: ["role"], rows: [["Admin"], ["Guest"]] },
            },
          ],
          sharedSteps: [{ id: 41, title: "Sign in page", url: "https://x/41" }],
        },
        false,
      ),
    ),
  );
  check("coverage card: an outline shows how many runs it has", outlineHtml.includes("2 steps · 2 runs"), outlineHtml.slice(0, 400));
  const regressionHtml = renderToStaticMarkup(
    React.createElement(CardActionsContext.Provider, { value: actions }, coverageCards.render("check_test_coverage", regression, false)),
  );
  check(
    "coverage card: a bug's card says Regression and offers no other kinds",
    regressionHtml.includes(">Regression<") && !regressionHtml.includes("More tests:"),
  );

  const improveHtml = renderToStaticMarkup(
    React.createElement(CardActionsContext.Provider, { value: actions }, improveCards.render("improve_work_item", improved, false)),
  );
  check(
    "improve card: verdicts, language picker, missing items",
    improveHtml.includes("Already good") && improveHtml.includes("<select") && improveHtml.includes("Create 1 × Task"),
  );
  const findHtml = renderToStaticMarkup(
    React.createElement(CardActionsContext.Provider, { value: actions }, findCards.render("find_implementation", found, false)),
  );
  check(
    "find card: place link, confidence, save",
    findHtml.includes("csvExport.ts") && findHtml.includes("Likely") && findHtml.includes("Save as a comment"),
  );
  const ranTools: { tool: string; args: any }[] = [];
  const inspectHtml: string = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: { ...actions, run: (tool: string, args: any) => ranTools.push({ tool, args }) } },
      React.createElement(InspectCard, { data: inspected }),
    ),
  );
  check(
    "inspect card: cause with confidence, where to fix with the repository picker, plan, verify, missing, save and tests",
    [
      "Likely root cause",
      "Likely",
      "Where to fix",
      "All repositories (2)",
      "csvExport.ts",
      "Fix plan",
      "How to verify",
      "Missing from the report",
      "Save as a comment",
      "Write regression tests",
    ].every((part) => inspectHtml.includes(part)),
    [
      "Likely root cause",
      "Where to fix",
      "All repositories (2)",
      "Fix plan",
      "How to verify",
      "Missing from the report",
      "Write regression tests",
    ].filter((part) => !inspectHtml.includes(part)),
  );
  const impactHtml: string = renderToStaticMarkup(
    React.createElement(CardActionsContext.Provider, { value: actions }, findCards.render("find_implementation", impact, false)),
  );
  check(
    "code impact card: titled Code impact, repository scope with a picker, child chips, past work named",
    impactHtml.includes("Code impact") &&
      !impactHtml.includes("Find in code") &&
      impactHtml.includes("All repositories (2)") &&
      impactHtml.includes("Choose repositories") &&
      impactHtml.includes("#99") &&
      impactHtml.includes("past commits and pull requests touched them: web"),
    impactHtml,
  );

  const analyzeHtml = renderToStaticMarkup(
    React.createElement(CardActionsContext.Provider, { value: actions }, analyzeCards.render("analyze_delivery", analyzed, false)),
  );
  check(
    "analyze card: status, tiles, sections and save",
    analyzeHtml.includes("At risk") &&
      analyzeHtml.includes("Stories done") &&
      analyzeHtml.includes("Act now") &&
      analyzeHtml.includes("Save as a comment"),
  );
  check(
    "analyze: count of an empty item is zero",
    countFacts({
      mode: "story",
      item: { id: 1, type: "", title: "", state: "", description: "", criteria: "" },
      stories: [],
      tasks: { total: 0, done: 0, remainingHours: 0 },
      bugs: [],
      tests: [],
      risks: [],
      pullRequests: [],
      gaps: [],
    }).tests === 0,
  );

  const describeHtml = renderToStaticMarkup(
    React.createElement(CardActionsContext.Provider, { value: actions }, describeCards.render("describe_pull_request", description, false)),
  );
  check(
    "describe card: criteria, preview and apply",
    describeHtml.includes("partly met") &&
      describeHtml.includes("Adds the CSV export.") &&
      describeHtml.includes("Apply to the pull request") &&
      !describeHtml.includes("&lt;!--"),
  );

  const notesHtml = renderToStaticMarkup(
    React.createElement(CardActionsContext.Provider, { value: actions }, releaseNotesCards.render("write_release_notes", released, false)),
  );
  check(
    "notes card: sprint picker, note, copy and wiki",
    notesHtml.includes("Release notes: Sprint 3") &&
      notesHtml.includes("Customer export") &&
      notesHtml.includes("Save to the wiki") &&
      notesHtml.includes("Sprint 2"),
  );

  pointBatches.length = 0;
  const outcomes = await lastTestOutcomes(project, [301, ...Array.from({ length: 249 }, (_, index) => 1000 + index)]);
  check(
    "test outcomes: every test case asked, 100 per call, latest outcome kept",
    pointBatches.map((batch) => batch.length).join(",") === "100,100,50" && outcomes.get(301) === "Failed",
    pointBatches.map((batch) => batch.length),
  );

  if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
  }
})().catch((error) => {
  console.log("FAIL crashed", error);
  process.exit(1);
});
