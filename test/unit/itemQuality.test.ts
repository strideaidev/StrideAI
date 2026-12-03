// Quality Lens: the public frameworks, "does not apply", the checks on the model's answer (quotes, scores, fixes), the
// fields a fix writes, the stored checks, and the card.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { CardActionsContext } from "../../src/chat/cards";
import { AnswerError } from "../../src/features/oneClick/modelJson";
import {
  appendCheck,
  checkKey,
  defaultLensId,
  fixedFields,
  fixesByGain,
  fixHtml,
  ItemCheck,
  lastCheck,
  lastLensOf,
  locate,
  parseQuality,
  qualityMark,
  qualitySystemPrompt,
  splitBySpans,
} from "../../src/features/health/itemQuality";
import {
  availableLenses,
  BUILT_IN_LENSES,
  findLens,
  normalizeHealth,
  scoreItem,
  summarizeHealth,
  weightedPercent,
} from "../../src/features/health/lenses";
import { loadItemChecks, saveItemCheck } from "../../src/features/health/itemQualityStore";
import { workItemTools } from "../../src/assistant/tools/workItems";
import { textMark } from "../../src/lib/textMark";
import { BOX_ACTIONS, boxActions, STUDIO_ACTIONS } from "../../src/features/studio/actions";
import { DEFAULT_FEATURES } from "../../src/features/switchboard/features";
import { oneClickTools } from "../../src/features/oneClick/lazyTools";
import { setLanguage } from "../../src/i18n";
import { AdoProject } from "../../src/platform/ado";
import { invalidate } from "../../src/platform/cache";
import { ToolContext } from "../../src/assistant/toolkit";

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
    console.log(`FAIL ${name}${detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`);
  }
}

const lensOf = (id: string) => BUILT_IN_LENSES.find((lens) => lens.id === id)!;
const invest = lensOf("invest");
const stride = lensOf("stride-threats");
const swot = lensOf("swot");

// ---- Frameworks ----
const added = ["invest", "three-cs", "smart", "incose", "ears", "stride-threats", "furps", "iso-25010", "swot"];
check(
  "lenses: the public frameworks are built in, each with a source and at least three criteria",
  added.every((id) => {
    const lens = lensOf(id);
    return lens && !!lens.source && lens.criteria.length >= 3 && lens.criteria.every((criterion) => criterion.weight >= 1);
  }),
  added.filter((id) => !lensOf(id)?.source),
);
check(
  "lenses: ids are unique and found by id or name",
  new Set(BUILT_IN_LENSES.map((lens) => lens.id)).size === BUILT_IN_LENSES.length &&
    findLens(BUILT_IN_LENSES, "INVEST")?.id === "invest" &&
    findLens(BUILT_IN_LENSES, "iso-25010")?.id === "iso-25010" &&
    findLens(BUILT_IN_LENSES, "nothing like it") === undefined,
);
check(
  "lenses: SWOT is a quadrant lens, STRIDE lets a criterion not apply",
  swot.kind === "quadrant" && stride.allowNa === true && !invest.allowNa,
);

const customized = normalizeHealth({
  lenses: [
    { ...swot, name: "Our SWOT" },
    { ...stride, source: "  Our security guild  " },
    { ...invest, kind: "radar", allowNa: "yes" },
  ],
});
check(
  "lenses: a customized built-in lens keeps its kind, its does-not-apply rule and its source; anything else is dropped",
  customized.lenses[0].kind === "quadrant" &&
    customized.lenses[1].allowNa === true &&
    customized.lenses[1].source === "Our security guild" &&
    customized.lenses[2].kind === undefined &&
    customized.lenses[2].allowNa === undefined &&
    availableLenses(customized).find((lens) => lens.id === "swot")?.kind === "quadrant",
  customized.lenses.map((lens) => [lens.id, lens.kind, lens.allowNa, lens.source]),
);

// ---- Does not apply ----
const strideScores = [
  { criterion: "spoofing", score: 3 },
  { criterion: "tampering", score: 0 },
  { criterion: "repudiation", score: "n/a" },
  { criterion: "disclosure", score: 0, na: true },
  { criterion: "denial", score: 3 },
  { criterion: "elevation", score: 3 },
];
const strideItem = scoreItem(stride, 7, strideScores, "");
check(
  "n/a: left out of the score and of the weak list on a lens that allows it",
  strideItem.scores.filter((entry) => entry.na).length === 2 &&
    strideItem.percent === weightedPercent(stride.criteria, strideItem.scores) &&
    strideItem.percent > 50 &&
    strideItem.weak.join() === "tampering",
  strideItem,
);
const investNa = scoreItem(invest, 7, [{ criterion: "small", score: "n/a", na: true }], "");
check("n/a: ignored on a lens that does not allow it", !investNa.scores.some((entry) => entry.na) && investNa.percent === 0);
const strideSummary = summarizeHealth(stride, [strideItem]);
check(
  "n/a: the summary counts how many items a criterion applied to",
  strideSummary.criteria.find((entry) => entry.id === "repudiation")?.applies === 0 &&
    strideSummary.criteria.find((entry) => entry.id === "tampering")?.applies === 1,
  strideSummary.criteria,
);

// ---- The answer ----
const item = {
  title: "Export orders as CSV",
  description: "As a finance clerk I want to export\n   the month's orders so that I can reconcile them. It should be fast.",
  criteria: "Given 10 orders, when I export, then the file has 10 rows.",
};
check(
  "locate: ignores case and line breaks, finds nothing for words that are not there",
  !!locate(item.description, "i want to EXPORT the month's orders") && locate(item.description, "export the invoices") === undefined,
);
const answer = parseQuality(
  {
    summary: "Clear value, vague speed.",
    criteria: [
      { id: "valuable", score: 3, reason: "Says who gains what.", quotes: ["so that I can reconcile them"] },
      {
        id: "testable",
        score: 1,
        reason: "Speed has no number.",
        quotes: ["It should be fast.", "responds in under two seconds"],
        gap: "No measurable speed.",
        fix: { field: "Acceptance Criteria", text: "- The export of 1,000 orders finishes in under 5 seconds\n- <b>No</b> timeouts" },
      },
      { id: "small", score: 2, reason: "Fits a sprint.", fix: { field: "description", text: "Limit the export to one month." } },
      { id: "independent", score: 3, reason: "No dependency.", fix: { field: "description", text: "Not needed." } },
      { id: "estimable", score: 9, reason: "Enough detail." },
      { id: "made-up", score: 3 },
    ],
  },
  invest,
  item,
);
const testable = answer.criteria.find((entry) => entry.id === "testable")!;
check(
  "answer: quotes that are not in the item are dropped and counted, the rest are marked in their field",
  answer.dropped === 1 &&
    testable.evidence.join() === "It should be fast." &&
    answer.spans.length === 2 &&
    answer.spans.every((span) => span.field === "description") &&
    item.description.slice(answer.spans[0].start, answer.spans[0].end).startsWith("so that"),
  answer.spans,
);
check(
  "answer: scores are clamped, unknown criteria ignored, missing ones scored 0, the percentage is computed here",
  answer.criteria.length === invest.criteria.length &&
    answer.criteria.find((entry) => entry.id === "estimable")?.score === 3 &&
    answer.criteria.find((entry) => entry.id === "negotiable")?.score === 0 &&
    answer.percent ===
      weightedPercent(
        invest.criteria,
        answer.criteria.map((entry) => ({ criterion: entry.id, score: entry.score, evidence: "" })),
      ) &&
    ["A", "B", "C", "D"].includes(answer.grade),
  answer.percent,
);
const gains = fixesByGain(answer.criteria);
check(
  "fixes: only below the top score, ordered by the points they add",
  gains.map((entry) => entry.id).join() === "testable,small" &&
    gains[0].gain > gains[1].gain &&
    !answer.criteria.find((entry) => entry.id === "independent")?.fix &&
    testable.fix?.field === "criteria",
  gains.map((entry) => [entry.id, entry.gain]),
);
let half = "";
try {
  parseQuality({ criteria: [{ id: "small", score: 2 }] }, invest, item);
} catch (error) {
  half = error instanceof AnswerError ? "again" : "other";
}
check("answer: fewer than half the criteria scored is asked again", half === "again");
const parts = splitBySpans(item.description, answer.spans, "description");
check(
  "evidence map: the text splits into plain and marked parts that add up to the source",
  parts.map((part) => part.text).join("") === item.description && parts.filter((part) => part.criterion).length === 2,
);

const threat = parseQuality(
  {
    criteria: [
      { id: "spoofing", score: 2 },
      { id: "tampering", score: 1, fix: { field: "description", text: "Sign the file." } },
      { id: "repudiation", score: "n/a", fix: { field: "description", text: "Nothing." } },
      { id: "disclosure", score: 0, na: true },
      { id: "denial", score: 3 },
      { id: "elevation", score: 3 },
    ],
  },
  stride,
  item,
);
check(
  "answer: a criterion that does not apply has no score, gain or fix",
  threat.criteria.filter((entry) => entry.na).length === 2 &&
    threat.criteria.filter((entry) => entry.na).every((entry) => entry.gain === 0 && !entry.fix && !entry.gap) &&
    threat.percent ===
      weightedPercent(
        stride.criteria,
        threat.criteria.map((entry) => ({ criterion: entry.id, score: entry.score, evidence: "", na: entry.na })),
      ) &&
    threat.percent > 0,
  threat.percent,
);

const quadrants = parseQuality(
  { summary: "Mixed.", quadrants: { strengths: ["Clear user"], weaknesses: ["No numbers", 5, ""], threats: ["a", "b", "c", "d", "e"] } },
  swot,
  item,
);
check(
  "SWOT: four lists, capped, no score",
  quadrants.quadrants?.strengths.length === 1 &&
    quadrants.quadrants?.weaknesses.length === 1 &&
    quadrants.quadrants?.opportunities.length === 0 &&
    quadrants.quadrants?.threats.length === 4 &&
    quadrants.criteria.length === 0,
  quadrants.quadrants,
);
let empty = "";
try {
  parseQuality({ quadrants: {} }, swot, item);
} catch (error) {
  empty = error instanceof AnswerError ? "again" : "other";
}
check("SWOT: an empty answer is asked again", empty === "again");

// ---- Prompt ----
const prompt = qualitySystemPrompt(stride, "Turkish");
check(
  "prompt: names the criteria, the reply language and the n/a rule; quotes must be exact",
  stride.criteria.every((criterion) => prompt.includes(criterion.id)) &&
    prompt.includes("Turkish") &&
    /n\/a|not apply/i.test(prompt) &&
    /exact/i.test(prompt),
);
check("prompt: a lens without n/a doesn't offer it", !/"na"/.test(qualitySystemPrompt(invest, "English")));

// ---- Applying fixes ----
check(
  "fix html: lists and paragraphs, with markup escaped",
  fixHtml("Rules:\n- one <b>\n- two\nDone") === "<p>Rules:</p><ul><li>one &#60;b&#62;</li><li>two</li></ul><p>Done</p>",
  fixHtml("Rules:\n- one <b>\n- two\nDone"),
);
const refs = { title: "System.Title", description: "System.Description", criteria: "Microsoft.VSTS.Common.AcceptanceCriteria" };
const fields = fixedFields(
  { description: "<div>Old</div>", criteria: "" },
  [
    { field: "description", text: "More." },
    { field: "title", text: "A   better\ntitle" },
    { field: "description", text: "- a" },
  ],
  refs,
);
check(
  "fixes: added after what is there, the title replaced, untouched fields left out",
  fields["System.Description"] === "<div>Old</div><p>More.</p><ul><li>a</li></ul>" &&
    fields["System.Title"] === "A better title" &&
    !(refs.criteria in fields),
  fields,
);

// ---- Keeping the result of an unchanged item ----
const factsOf = (text: typeof item) => ({
  id: 5,
  type: "User Story",
  state: "New",
  level: "requirement",
  text,
  children: 0,
  tests: 0,
  related: 0,
});
check(
  "mark: the same item and lens give the same mark; an edit, a new estimate, another lens or a changed criterion give another",
  qualityMark(invest, factsOf(item)) === qualityMark(invest, factsOf({ ...item })) &&
    qualityMark(invest, factsOf(item)) !== qualityMark(invest, factsOf({ ...item, criteria: `${item.criteria} More.` })) &&
    qualityMark(invest, factsOf(item)) !== qualityMark(invest, { ...factsOf(item), estimate: 5 }) &&
    qualityMark(invest, factsOf(item)) !== qualityMark(lensOf("smart"), factsOf(item)) &&
    qualityMark(invest, factsOf(item)) !==
      qualityMark(
        { ...invest, criteria: invest.criteria.map((entry, index) => (index ? entry : { ...entry, ask: "Changed?" })) },
        factsOf(item),
      ),
);
const moved = { criteria: invest.criteria.map((entry) => ({ id: entry.id, score: 0, reason: "Because.", gap: "Missing." })) };
const heldScores = Object.fromEntries(invest.criteria.map((entry) => [entry.id, entry.id === "small" ? 1 : 3]));
const held = parseQuality(moved, invest, item, heldScores);
check(
  "kept scores: the scores of the last check win over the model's, and the score and gains follow them",
  held.criteria.every((entry) => entry.score === heldScores[entry.id]) &&
    held.percent ===
      weightedPercent(
        invest.criteria,
        invest.criteria.map((entry) => ({ criterion: entry.id, score: heldScores[entry.id], evidence: "" })),
      ) &&
    held.criteria.find((entry) => entry.id === "small")!.gain > 0 &&
    held.criteria.find((entry) => entry.id === "valuable")!.gap === "" &&
    parseQuality(moved, invest, item).percent === 0,
  held.criteria.map((entry) => [entry.id, entry.score, entry.gain]),
);
const heldNa = parseQuality({ criteria: stride.criteria.map((entry) => ({ id: entry.id, score: 2 })) }, stride, item, {
  [stride.criteria[0].id]: -1,
});
check(
  "kept scores: a criterion that did not apply still does not apply",
  heldNa.criteria[0].na && heldNa.criteria[0].gain === 0 && heldNa.criteria[1].score === 2,
  heldNa.criteria.map((entry) => [entry.id, entry.score, entry.na]),
);

// ---- Stored checks ----
const mk = (key: string, at: number, percent = 50): ItemCheck => ({ key, at, percent, scores: {}, by: "A" });
let checks: ItemCheck[] = [];
for (const at of [1, 2, 3]) checks = appendCheck(checks, mk(checkKey(5, "invest"), at, at * 10));
checks = appendCheck(checks, mk(checkKey(5, "smart"), 4));
checks = appendCheck([...checks, { bad: true } as unknown as ItemCheck], mk(checkKey(6, "invest"), 5));
check(
  "history: two newest per item and lens, broken entries dropped",
  checks.filter((entry) => entry.key === "5:invest").length === 2 && checks.length === 4,
  checks,
);
check(
  "history: the last check before now, and the lens last used on an item",
  lastCheck(checks, "5:invest", 3)?.at === 2 && lastCheck(checks, "9:invest", 3) === undefined && lastLensOf(checks, 5) === "smart",
);
check(
  "default lens: the one last used, else by level; bugs get the bug lens",
  defaultLensId("requirement", false, undefined, BUILT_IN_LENSES) === "invest" &&
    defaultLensId("requirement", false, "smart", BUILT_IN_LENSES) === "smart" &&
    defaultLensId("requirement", false, "gone", BUILT_IN_LENSES) === "invest" &&
    BUILT_IN_LENSES.some((lens) => lens.id === defaultLensId("portfolio", false, undefined, BUILT_IN_LENSES)) &&
    BUILT_IN_LENSES.some((lens) => lens.id === defaultLensId("", true, undefined, BUILT_IN_LENSES)) &&
    defaultLensId("", true, undefined, BUILT_IN_LENSES) !== "invest",
);

// ---- One click ----
check(
  "one click: Quality is the first button on stories, features and epics, and runs without the chat",
  BOX_ACTIONS.requirement[0] === "quality" &&
    BOX_ACTIONS.portfolio[0] === "quality" &&
    boxActions("requirement", DEFAULT_FEATURES)[0]?.pipeline === "check_item_quality" &&
    STUDIO_ACTIONS.filter((action) => action.id === "quality").length === 1 &&
    oneClickTools.tools.some((tool) => tool.function.name === "check_item_quality") &&
    oneClickTools.label("check_item_quality", { id: 12 })?.includes("#12") === true,
);

// ---- Card ----
const data = {
  item: { id: 12, title: item.title, url: "https://dev.azure.com/o/p/_workitems/edit/12" },
  lens: { id: "invest", name: "INVEST", source: invest.source, criteria: invest.criteria },
  lenses: [
    { id: "invest", name: "INVEST" },
    { id: "smart", name: "SMART" },
  ],
  ...answer,
  target: 2,
  previous: { at: Date.UTC(2026, 10, 20), percent: answer.percent - 12, scores: { valuable: 2, testable: 0 } },
  text: item,
  html: { description: "<div>d</div>", criteria: "<div>c</div>" },
  refs,
};
const proposals: { tool: string; args: any }[] = [];
const runs: { tool: string; args: any }[] = [];
const html = renderToStaticMarkup(
  React.createElement(
    CardActionsContext.Provider,
    {
      value: {
        ask: () => undefined,
        propose: (tool: string, args: unknown) => proposals.push({ tool, args }),
        run: (tool: string, args: unknown) => runs.push({ tool, args }),
      } as any,
    },
    React.createElement(ResultCard, { name: "check_item_quality", content: JSON.stringify(data), collapsed: false }),
  ),
);
check(
  "card: radar with the earlier shape and the target, score, change, criteria, evidence marks, fixes, actions",
  CARD_TOOLS.has("check_item_quality") &&
    html.includes('class="radar"') &&
    html.includes("radar-ghost") &&
    html.includes("radar-target") &&
    html.includes(`${answer.percent}%`) &&
    html.includes("Up 12") &&
    html.includes("Bill Wake") &&
    (html.match(/<mark /g) || []).length === 2 &&
    html.includes("ql-missing") &&
    (html.match(/type="checkbox"/g) || []).length === 2 &&
    html.includes("Check again") &&
    (html.match(/ql-chip/g) || []).length === 2,
  html.slice(0, 300),
);
const keptHtml = renderToStaticMarkup(
  React.createElement(
    CardActionsContext.Provider,
    { value: { ask: () => undefined, propose: () => undefined, run: () => undefined } as any },
    React.createElement(ResultCard, {
      name: "check_item_quality",
      content: JSON.stringify({ ...data, kept: { at: Date.UTC(2026, 10, 24) } }),
      collapsed: false,
    }),
  ),
);
check(
  "card: a kept result says since when nothing changed and offers to score again; a new one doesn't",
  keptHtml.includes("Nothing in this item has changed since") &&
    keptHtml.includes("Score it again anyway") &&
    !html.includes("Score it again anyway"),
);
const swotHtml = renderToStaticMarkup(
  React.createElement(ResultCard, {
    name: "check_item_quality",
    content: JSON.stringify({ ...data, lens: { id: "swot", name: "SWOT", kind: "quadrant", criteria: [] }, ...quadrants }),
    collapsed: false,
  }),
);
check(
  "card: SWOT shows the four quadrants and no radar or score",
  (swotHtml.match(/ql-quadrant/g) || []).length === 4 && !swotHtml.includes('class="radar"') && swotHtml.includes("Clear user"),
);
check("card: nothing is written by showing it", proposals.length === 0 && runs.length === 0);

// ---- The whole check against a stand-in for Azure DevOps ----
const project: AdoProject = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
const stored: Record<number, Record<string, unknown>> = {
  12: {
    "System.Title": item.title,
    "System.WorkItemType": "User Story",
    "System.State": "New",
    "System.Description": `<p>${item.description}</p>`,
    "Microsoft.VSTS.Common.AcceptanceCriteria": `<p>${item.criteria}</p>`,
  },
  13: {
    "System.Title": "Export crashes",
    "System.WorkItemType": "Bug",
    "System.State": "New",
    "Microsoft.VSTS.TCM.ReproSteps": "<p>Open Export and pick 0 customers. The page crashes.</p>",
  },
};
const calls: string[] = [];
(globalThis as any).fetch = async (input: string, init: RequestInit = {}) => {
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname);
  calls.push(`${init.method || "GET"} ${path}`);
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const one = /\/_apis\/wit\/workitems\/(\d+)$/i.exec(path);
  if (one && stored[Number(one[1])]) return json({ id: Number(one[1]), rev: 1, fields: stored[Number(one[1])], relations: [] });
  if (path.endsWith("/work/backlogconfiguration"))
    return json({
      portfolioBacklogs: [{ id: "f", name: "Features", rank: 2, workItemTypes: [{ name: "Feature" }] }],
      requirementBacklog: { id: "r", name: "Stories", rank: 1, workItemTypes: [{ name: "User Story" }] },
      taskBacklog: { id: "t", name: "Tasks", rank: 0, workItemTypes: [{ name: "Task" }] },
    });
  return json({ message: `unexpected ${path}` }, 404);
};
const prompts: { system: string; user: string }[] = [];
/** What the stand-in model gives "testable" this time; a real model moves between runs like this. */
let mood = 1;
/** The stand-in model scores the criteria the prompt names: testable weak with a fix, the rest strong. */
const replyTo = (system: string) => ({
  summary: "Clear value, vague speed.",
  criteria: [...system.matchAll(/^- ([a-z0-9-]+) \(/gm)].map(([, id]) => ({
    id,
    score: id === "testable" ? mood : 3,
    reason: "Because.",
    quotes: id === "valuable" ? ["so that I can reconcile them"] : [],
    ...(id === "testable" ? { gap: "No number.", fix: { field: "criteria", text: "- Finishes in 5 seconds" } } : {}),
  })),
});
const ctx = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
  runTool: async () => "",
  complete: async (system: string, user: string) => {
    prompts.push({ system, user });
    return JSON.stringify(replyTo(system));
  },
} as unknown as ToolContext;

(async () => {
  const first = (await oneClickTools.run(ctx, "check_item_quality", { id: 12 })) as Record<string, any>;
  check(
    "check: a story gets INVEST, one model call, the item's own text and nothing written to Azure DevOps",
    first.lens.id === "invest" &&
      prompts.length === 1 &&
      prompts[0].system.includes("independent") &&
      prompts[0].user.includes("reconcile") &&
      first.percent > 50 &&
      first.criteria.length === invest.criteria.length &&
      first.spans.length === 1 &&
      first.html.description.includes("<p>") &&
      first.refs.criteria === "Microsoft.VSTS.Common.AcceptanceCriteria" &&
      first.lenses.length === BUILT_IN_LENSES.length &&
      first.previous === undefined &&
      calls.every((call) => call.startsWith("GET ")),
    { lens: first.lens?.id, percent: first.percent, calls },
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  // ---- An unchanged item keeps its result ----
  mood = 0;
  const again = (await oneClickTools.run(ctx, "check_item_quality", { id: 12 })) as Record<string, any>;
  check(
    "kept: checking an unchanged item again shows the stored result without asking the model",
    prompts.length === 1 && again.percent === first.percent && again.kept?.at > 0 && again.previous === undefined && again.calls === 0,
    { prompts: prompts.length, percent: again.percent, kept: again.kept },
  );
  // Another browser has no stored result: the model words it again, and the scores of the last check hold.
  await invalidate(`${project.id}|quality|`);
  const elsewhere = (await oneClickTools.run(ctx, "check_item_quality", { id: 12 })) as Record<string, any>;
  check(
    "kept: without the stored result the model is asked, but the scores of the last check hold",
    prompts.length === 2 &&
      /stay as they were: .*testable 1/.test(prompts[1].user) &&
      elsewhere.percent === first.percent &&
      elsewhere.criteria.find((entry: any) => entry.id === "testable").score === 1 &&
      elsewhere.kept?.at === again.kept.at &&
      elsewhere.previous === undefined,
    { percent: elsewhere.percent, kept: elsewhere.kept, user: prompts[1]?.user.slice(-160) },
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  const history = await loadItemChecks(project.id);
  check(
    "kept: a kept result adds no check to the history, and the stored check carries its mark",
    history.filter((entry) => entry.key === "12:invest").length === 1 && /^\d+:[0-9a-f]+$/.test(history[0].mark || ""),
    history,
  );
  // Asked for on purpose, the item is scored again and the score may move.
  const fresh = (await oneClickTools.run(ctx, "check_item_quality", { id: 12, fresh: true })) as Record<string, any>;
  check(
    "kept: a fresh check scores again, compares with the last check and is stored",
    prompts.length === 3 &&
      !prompts[2].user.includes("stay as they were") &&
      fresh.kept === undefined &&
      fresh.percent < first.percent &&
      fresh.previous?.percent === first.percent &&
      fresh.previous.scores.testable === 1,
    { percent: fresh.percent, previous: fresh.previous },
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  // An edit ends the keeping: the item is scored again without being told the old scores.
  mood = 2;
  stored[12]["System.Description"] = `<p>${item.description} Exports finish within 5 seconds.</p>`;
  const edited = (await oneClickTools.run(ctx, "check_item_quality", { id: 12 })) as Record<string, any>;
  check(
    "kept: after an edit the item is scored again and compared with the check before",
    prompts.length === 4 &&
      !prompts[3].user.includes("stay as they were") &&
      edited.kept === undefined &&
      edited.percent > fresh.percent &&
      edited.previous?.percent === fresh.percent &&
      edited.lens.id === "invest",
    { percent: edited.percent, previous: edited.previous },
  );
  stored[12]["System.Description"] = `<p>${item.description}</p>`;
  mood = 1;
  const picked = (await oneClickTools.run(ctx, "check_item_quality", { id: 12, lens: "SMART" })) as Record<string, any>;
  check("check: a named lens is used", picked.lens.id === "smart" && prompts[prompts.length - 1].system.includes("SMART"));
  const bug = (await oneClickTools.run(ctx, "check_item_quality", { id: 13 })) as Record<string, any>;
  check(
    "check: a bug is read from its repro steps, and fixes go back there",
    bug.lens.id !== "invest" &&
      bug.text.description.includes("page crashes") &&
      bug.refs.description === "Microsoft.VSTS.TCM.ReproSteps" &&
      bug.html.criteria === undefined,
    { lens: bug.lens?.id, refs: bug.refs, html: bug.html },
  );
  // ---- Applying fixes never replaces an edit made after the check ----
  const patches: string[] = [];
  const plainFetch = (globalThis as any).fetch;
  (globalThis as any).fetch = async (input: string, init: RequestInit = {}) => {
    if ((init.method || "GET") !== "PATCH") return plainFetch(input, init);
    patches.push(String(init.body));
    return new Response(JSON.stringify({ id: 12, rev: 2, fields: stored[12] }), { status: 200 });
  };
  const descriptionNow = String(stored[12]["System.Description"]);
  const change = { id: 12, fields: { "System.Description": `${descriptionNow}<p>More.</p>` } };
  let stale = "";
  await workItemTools
    .run(ctx, "update_work_item", {
      ...change,
      unchanged: { "System.Description": textMark("<p>older text</p>") },
    })
    .catch((error: Error) => (stale = error.message));
  check(
    "apply: refused with nothing written when the field was edited after the check",
    /edited after it was checked/.test(stale) && stale.includes("System.Description") && patches.length === 0,
    { stale, patches },
  );
  await workItemTools.run(ctx, "update_work_item", {
    ...change,
    unchanged: { "System.Description": textMark(descriptionNow) },
  });
  check("apply: written when the field is still what the check read", patches.length === 1 && patches[0].includes("More."), patches);
  check(
    "apply: the mark changes with any edit and is short",
    textMark("abc") !== textMark("abd") &&
      textMark("abc") !== textMark("abc ") &&
      textMark("abc") === textMark("abc") &&
      textMark("x".repeat(50000)).length < 20,
  );
  (globalThis as any).fetch = plainFetch;

  // ---- Checks saved at the same moment are all kept ----
  const at = Date.now();
  const mark = (id: number, offset: number): ItemCheck => ({
    key: checkKey(id, "invest"),
    at: at + offset,
    percent: 50,
    scores: {},
    by: "A",
  });
  await Promise.all([saveItemCheck("p-race", mark(1, 1)), saveItemCheck("p-race", mark(2, 2))]);
  await Promise.all([saveItemCheck("p-race", mark(3, 3)), saveItemCheck("p-race", mark(4, 4)), saveItemCheck("p-race", mark(5, 5))]);
  const kept = (await loadItemChecks("p-race")).map((entry) => entry.key).sort();
  check(
    "history: checks saved at the same moment by different people are merged, none lost",
    kept.join() === "1:invest,2:invest,3:invest,4:invest,5:invest",
    kept,
  );

  let missing = "";
  await oneClickTools.run(ctx, "check_item_quality", { id: 999 }).catch((error: Error) => (missing = error.message));
  check("check: a missing item is an error, not a made-up score", !!missing, missing);

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
