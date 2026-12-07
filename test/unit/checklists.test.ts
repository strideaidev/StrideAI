// Checklists and Similar items: templates and the item's lines, ticks and warnings, the shared store with two people
// ticking at once, the AI check against a stand-in Azure DevOps and a scripted model, its card, the parent summary and
// similar items, the switches that keep both off, and every language.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { executeTool } from "../../src/assistant/agent";
import { AgentContext } from "../../src/assistant/toolkit";
import { CARD_TOOLS } from "../../src/chat/cardTools";
import { LANGUAGES, setLanguage } from "../../src/i18n";
import { en as locale } from "../../src/locales/en";
import { checklistCards } from "../../src/features/checklists/cardsChecklist";
import { MiniRing } from "../../src/features/checklists/checklistSection";
import {
  deleteChecklistTemplate,
  loadChecklistTemplates,
  loadItemChecklist,
  saveChecklistTemplate,
  updateItemChecklist,
} from "../../src/features/checklists/checklistStore";
import {
  addCustomLine,
  ChecklistTemplate,
  checklistView,
  checklistWarnings,
  checkPrompts,
  cleanChecklistTemplate,
  cleanItemChecklist,
  customLineKey,
  readVerdicts,
  removeCustomLine,
  splitLines,
  templateLineKey,
  templatesForItem,
  toggleTick,
} from "../../src/features/checklists/checklists";
import { CHECKLIST_MESSAGES } from "../../src/features/checklists/messages";
import { CHECKLIST_TEXT } from "../../src/features/checklists/text";
import checklistEn from "../../src/features/checklists/text.en";
import { linkedId, loadRelated, rankSimilar, similarQuery } from "../../src/features/related/loadRelated";
import { RELATED_TEXT } from "../../src/features/related/text";
import relatedEn from "../../src/features/related/text.en";
import { STUDIO_ACTIONS, actionOn } from "../../src/features/studio/actions";
import { DEFAULT_FEATURES, normalizeFeatures } from "../../src/features/switchboard/features";
import { toolSwitchedOff } from "../../src/features/switchboard/toolSwitch";
import type { WorkItem } from "../../src/platform/ado";

(globalThis as any).window = globalThis;
(globalThis as any).DOMParser = class {
  parseFromString(text: string) {
    // Keep only the text outside angle brackets, one character at a time.
    let out = "";
    let inTag = false;
    for (const ch of text) {
      if (ch === "<") inTag = true;
      else if (ch === ">") inTag = false;
      else if (!inTag) out += ch;
    }
    return { body: { textContent: out } };
  }
};
(globalThis as any).document = { documentElement: { lang: "en" }, body: { dataset: {} } };
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
};

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}

const TEAM = "148bbd93-3b25-422b-bbfc-abfd32b82a2b";
const template = (over: Partial<ChecklistTemplate> = {}): ChecklistTemplate => ({
  id: "dod1",
  name: "Team DoD",
  kind: "done",
  types: ["User Story"],
  lines: ["Code reviewed", "Tests pass", "Docs updated"],
  ...over,
});

// Templates and lines: what is kept, what is dropped.
{
  check(
    "lines from text: bullets and checkbox marks go, empty lines and repeats are dropped",
    splitLines("- Code reviewed\n\n[x] Tests pass\n* code reviewed\n  • Docs updated  ").join("|") ===
      "Code reviewed|Tests pass|Docs updated",
  );
  check(
    "a template without lines, name or a known kind is not one",
    !cleanChecklistTemplate(template({ lines: [] })) &&
      !cleanChecklistTemplate(template({ name: " " })) &&
      !cleanChecklistTemplate({ ...template(), kind: "maybe" }),
  );
  check("a template ID with odd characters is refused", !cleanChecklistTemplate(template({ id: "../x" })));
  const clean = cleanChecklistTemplate({ ...template(), team: { id: TEAM, name: "" }, extra: "<script>" });
  check(
    "a clean template keeps its team (named by ID when the name is missing) and nothing else",
    clean?.team?.name === TEAM && !("extra" in (clean || {})),
  );
  const doc = cleanItemChecklist(
    {
      custom: [
        { id: "a1", text: "Ask legal" },
        { id: "bad id!", text: "x" },
        { id: "a2", text: "" },
      ],
      ticks: { "dod1:tests pass": { by: "Ada", at: "2026-12-07" }, "": {} },
    },
    42,
  );
  check(
    "a stored item keeps valid lines and ticks only",
    doc.id === "42" && doc.custom.length === 1 && Object.keys(doc.ticks).join() === "dod1:tests pass",
  );
  check(
    "an unreadable item document is an empty checklist",
    cleanItemChecklist("nonsense", 7).custom.length === 0 && cleanItemChecklist(null, 7).id === "7",
  );
}

// Which templates an item shows, in which order.
{
  const all = [
    template({ id: "list1", name: "Release", kind: "list", types: [] }),
    template({ id: "dod1" }),
    template({ id: "dor1", name: "Team DoR", kind: "ready", lines: ["Has criteria"] }),
    template({ id: "bug1", name: "Bug DoD", types: ["Bug"] }),
    template({ id: "team1", name: "Web DoD", team: { id: TEAM, name: "Web" } }),
  ];
  const shown = templatesForItem(all, "user story", []);
  check(
    "an item shows its type's templates and the all-type ones: Ready, Done, then checklists",
    shown.map((entry) => entry.id).join() === "dor1,dod1,list1",
  );
  check(
    "a team's template shows only on items in that team's areas",
    templatesForItem(all, "User Story", [TEAM]).some((entry) => entry.id === "team1"),
  );

  let item = cleanItemChecklist(undefined, 42);
  item = toggleTick(item, templateLineKey("dod1", "Tests pass"), true, "Ada", "2026-12-07T10:00:00Z");
  item = addCustomLine(item, "Ask legal about the new terms", "own1");
  item = addCustomLine(item, "ask legal about the new terms", "own2");
  check("the same own line is not added twice", item.custom.length === 1);
  item = toggleTick(item, customLineKey("own1"), true, "Ben", "2026-12-07T11:00:00Z");
  const groups = checklistView(shown, item);
  check(
    "the view has a group per template and the item's own lines last",
    groups.map((group) => group.key).join() === "dor1,dod1,list1,own",
  );
  const dod = groups.find((group) => group.key === "dod1")!;
  check("a tick shows on its line with who ticked it", dod.done === 1 && dod.total === 3 && dod.lines[1].done && dod.lines[1].by === "Ada");
  // A template whose lines move around keeps its ticks, since a line's key is its words.
  const moved = checklistView([template({ lines: ["Docs updated", "Tests pass", "Code reviewed"] })], item);
  check("reordering a template keeps the ticks", moved[0].lines[1].text === "Tests pass" && moved[0].lines[1].done);

  check("nothing to warn about before work starts", checklistWarnings(groups, "Proposed").length === 0);
  const started = checklistWarnings(groups, "InProgress");
  check(
    "work started with Ready lines open warns about Ready only",
    started.length === 1 && started[0].kind === "ready" && started[0].open === 1,
  );
  const finished = checklistWarnings(groups, "Completed");
  check(
    "done with Done lines open warns about both open sets",
    finished.map((entry) => `${entry.kind}${entry.open}`).join() === "ready1,done2",
  );
  const removed = removeCustomLine(item, "own1");
  check("removing an own line takes its tick too", removed.custom.length === 0 && !removed.ticks[customLineKey("own1")]);
  check(
    "unticking removes the tick",
    !toggleTick(item, templateLineKey("dod1", "Tests pass"), false, "Ada", "x").ticks[templateLineKey("dod1", "Tests pass")],
  );

  const ring = (done: number, total: number) => renderToStaticMarkup(React.createElement(MiniRing, { done, total, label: "r" }));
  check(
    "the ring draws no arc at 0 and turns full when every line is ticked",
    !ring(0, 3).includes("cl-ring-done") && ring(3, 3).includes("cl-ring full"),
  );
}

// The AI check: prompts and answers.
{
  const groups = checklistView([template()], cleanItemChecklist(undefined, 42));
  const prompts = checkPrompts(
    { id: 42, type: "User Story", title: "Guest checkout", state: "Active", text: "Description: pay without an account" },
    groups,
    "German",
  );
  check(
    "the prompt lists every line with its key and asks for German evidence",
    prompts.user.includes('key "dod1:tests pass"') && prompts.system.includes("in German"),
  );
  const verdicts = readVerdicts(
    {
      lines: [
        { key: "dod1:tests pass", verdict: "met", evidence: "x".repeat(400) },
        { key: "made up", verdict: "met" },
        { key: "dod1:code reviewed", verdict: "perhaps" },
      ],
    },
    groups,
  );
  check(
    "verdicts: one per known line, unknown keys and verdicts dropped, a skipped line is unclear, evidence is cut",
    verdicts.length === 3 && verdicts[1].verdict === "met" && verdicts[1].evidence.length === 240 && verdicts[0].verdict === "unclear",
  );
  let threw = false;
  try {
    readVerdicts({ lines: [] }, groups);
  } catch {
    threw = true;
  }
  check("an answer without any verdict is refused, so it is asked again", threw);
}

// Switches and wiring.
{
  check("both features are on by default", DEFAULT_FEATURES.checklists === true && DEFAULT_FEATURES.related === true);
  check(
    "stored switches are read",
    !normalizeFeatures({ defaults: 2, checklists: false, related: true }).checklists &&
      !normalizeFeatures({ defaults: 2, related: false }).related &&
      normalizeFeatures({ checklists: false }).checklists &&
      normalizeFeatures({ defaults: 2, checklists: "no" }).checklists,
  );
  const ON = { ...DEFAULT_FEATURES, checklists: true };
  const OFF = { ...DEFAULT_FEATURES, checklists: false };
  check(
    "the AI check is refused while the switch is off",
    !!toolSwitchedOff(OFF, "check_checklist") && !toolSwitchedOff(ON, "check_checklist"),
  );
  const action = STUDIO_ACTIONS.find((entry) => entry.id === "checklist")!;
  check(
    "the Studio tile runs the check and hides with the switch",
    action.pipeline === "check_checklist" && !actionOn(OFF, action) && actionOn(ON, action),
  );
  check("the check's result shows as a card", CARD_TOOLS.has("check_checklist") && checklistCards.tools.includes("check_checklist"));
  check(
    "the tile's words are in the chat page's English",
    locale.studioChecklist === "Check the checklist" && locale.toolChecklist.includes("{id}"),
  );
}

// Every language has every word with the same placeholders.
{
  const placeholders = (value: string) => (value.match(/\{\w+\}/g) || []).sort().join();
  const tables: [string, Record<string, Partial<Record<string, string>>>, Record<string, string>][] = [
    ["checklist", CHECKLIST_TEXT, checklistEn],
    ["related", RELATED_TEXT, relatedEn],
    ["checklist messages", CHECKLIST_MESSAGES as unknown as Record<string, Record<string, string>>, CHECKLIST_MESSAGES.en],
  ];
  for (const [name, table, english] of tables)
    for (const language of LANGUAGES.map((entry) => entry.code)) {
      const words = table[language] || {};
      const missing = Object.keys(english).filter((key) => !words[key]);
      const wrong = Object.keys(english).filter((key) => words[key] && placeholders(words[key]!) !== placeholders(english[key]));
      check(`${name} ${language}: every word, same placeholders`, !missing.length && !wrong.length, { missing, wrong });
    }
}

// Similar items and the parent: the pure parts.
{
  check(
    "a relation's work item ID is read from its URL",
    linkedId("https://dev.azure.com/c/_apis/wit/workItems/77") === 77 && linkedId("vstfs:///Git/Commit/1") === undefined,
  );
  const query = similarQuery("Guest checkout fails", "Customer's Bug", 42) || "";
  check(
    "the search uses the title's words, the same type, not the item, no removed items",
    query.includes("CONTAINS 'checkout'") &&
      query.includes("[System.WorkItemType] = 'Customer''s Bug'") &&
      query.includes("<> 42") &&
      query.includes("<> 'Removed'"),
  );
  check("a title with no distinctive words searches nothing", similarQuery("a b", "Bug", 1) === undefined);
  const wi = (id: number, title: string): WorkItem =>
    ({ id, rev: 1, fields: { "System.Title": title, "System.WorkItemType": "Bug", "System.State": "New" }, url: "" }) as WorkItem;
  const ranked = rankSimilar(
    { title: "Guest checkout fails on payment", text: "" },
    [
      wi(5, "Guest checkout fails on payment page"),
      wi(6, "Login page slow"),
      wi(7, "Guest checkout payment fails"),
      wi(8, "Checkout fails"),
      wi(9, "Guest checkout fails on payment step"),
    ],
    new Set([9]),
    new Set([7]),
    (id) => `u/${id}`,
  );
  check(
    "matches: most alike first, at most three, skipped ones left out, unrelated ones dropped",
    ranked.length === 3 && !ranked.some((entry) => entry.id === 9 || entry.id === 6) && ranked[0].similarity >= ranked[2].similarity,
  );
  check(
    "a match already linked as a duplicate says so",
    ranked.find((entry) => entry.id === 7)?.linked === true && ranked.find((entry) => entry.id === 5)?.linked === false,
  );
}

// Against a stand-in Azure DevOps: the store, the AI check, the parent and similar items.
const project = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
const answers: string[] = [];
const prompts: { system: string; user: string }[] = [];
const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
  features: { ...DEFAULT_FEATURES, checklists: true },
  complete: async (system, user) => {
    prompts.push({ system, user });
    return answers.shift() || "";
  },
};
const ITEMS: Record<number, Record<string, unknown>> = {
  42: {
    "System.Title": "Guest checkout without an account",
    "System.WorkItemType": "User Story",
    "System.State": "Closed",
    "System.AreaPath": "Shop\\Web",
    "System.Description": "<p>Guests pay by card. Unit tests added.</p>",
  },
  10: { "System.Title": "Checkout", "System.WorkItemType": "Feature", "System.State": "Active" },
  43: {
    "System.Title": "Guest checkout without account",
    "System.WorkItemType": "User Story",
    "System.State": "New",
    "System.Description": "Guests pay",
  },
  44: { "System.Title": "Checkout payment by card", "System.WorkItemType": "User Story", "System.State": "Closed" },
  45: { "System.Title": "Admin report export", "System.WorkItemType": "User Story", "System.State": "New" },
};
const wiqls: string[] = [];
(globalThis as any).fetch = async (input: string, init?: { body?: string }) => {
  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname);
  if (path.endsWith("/_apis/wit/workitemtypes"))
    return json({
      value: ["User Story", "Feature", "Bug"].map((name) => ({
        name,
        states: [
          { name: "New", category: "Proposed" },
          { name: "Active", category: "InProgress" },
          { name: "Closed", category: "Completed" },
        ],
      })),
    });
  if (path.endsWith("/_apis/work/teamsettings/teamfieldvalues")) return json({ values: [{ value: "Shop\\Web", includeChildren: true }] });
  if (path.endsWith("/work/backlogconfiguration"))
    return json({
      portfolioBacklogs: [{ id: "f", name: "Features", rank: 2, workItemTypes: [{ name: "Feature" }] }],
      requirementBacklog: { id: "r", name: "Stories", rank: 1, workItemTypes: [{ name: "User Story" }] },
      taskBacklog: { id: "t", name: "Tasks", rank: 0, workItemTypes: [{ name: "Task" }] },
    });
  if (path.endsWith("/workitemtypecategories/Microsoft.BugCategory")) return json({ defaultWorkItemType: { name: "Bug" } });
  if (path.endsWith("/_apis/wit/fields")) return json({ value: [] });
  if (path.endsWith("/_apis/wit/wiql")) {
    const query = String(JSON.parse(init?.body || "{}").query);
    wiqls.push(query);
    if (query.includes("WorkItemLinks"))
      return json({
        workItemRelations: [
          { target: { id: 10 } },
          { rel: "x", source: { id: 10 }, target: { id: 42 } },
          { rel: "x", source: { id: 10 }, target: { id: 44 } },
        ],
      });
    return json({ workItems: [43, 44, 45, 10].map((id) => ({ id })) });
  }
  const one = /\/_apis\/wit\/workitems\/(\d+)$/i.exec(path);
  if (one) {
    const id = Number(one[1]);
    return json({
      id,
      rev: 3,
      fields: ITEMS[id],
      relations:
        id === 42
          ? [
              {
                rel: "System.LinkTypes.Hierarchy-Reverse",
                url: "https://dev.azure.com/contoso/_apis/wit/workItems/10",
                attributes: { name: "Parent" },
              },
              {
                rel: "System.LinkTypes.Duplicate-Reverse",
                url: "https://dev.azure.com/contoso/_apis/wit/workItems/43",
                attributes: { name: "Duplicate Of" },
              },
            ]
          : [],
    });
  }
  if (path.endsWith("/_apis/wit/workitems")) {
    const ids = (url.searchParams.get("ids") || "").split(",").map(Number);
    return json({ value: ids.filter((id) => ITEMS[id]).map((id) => ({ id, rev: 1, fields: { "System.Id": id, ...ITEMS[id] } })) });
  }
  return json({ message: `not stubbed: ${path}` }, 404);
};

void (async () => {
  setLanguage("en");
  check("a project that never saved a template has none", (await loadChecklistTemplates("p1")).length === 0);
  check("an item nobody touched has an empty checklist", (await loadItemChecklist("p1", 42)).custom.length === 0);
  await saveChecklistTemplate("p1", template());
  await saveChecklistTemplate("p1", template({ id: "dor1", name: "Team DoR", kind: "ready", lines: ["Has acceptance criteria"] }));
  let refused = false;
  await saveChecklistTemplate("p1", template({ id: "x1", lines: [] })).catch(() => (refused = true));
  check("templates are saved for the project, one without lines is refused", refused && (await loadChecklistTemplates("p1")).length === 2);

  // Two people tick at once: each change reads the stored document again, so both ticks stay.
  await Promise.all([
    updateItemChecklist("p1", 42, (item) => toggleTick(item, templateLineKey("dod1", "Tests pass"), true, "Ada", "t1")),
    updateItemChecklist("p1", 42, (item) => toggleTick(item, templateLineKey("dod1", "Code reviewed"), true, "Ben", "t2")),
  ]);
  const stored = await loadItemChecklist("p1", 42);
  check("two ticks at the same moment both stay", Object.keys(stored.ticks).length === 2, stored.ticks);

  answers.push(
    "Not JSON",
    JSON.stringify({
      lines: [
        { key: "dor1:has acceptance criteria", verdict: "missing", evidence: "No acceptance criteria." },
        { key: "dod1:code reviewed", verdict: "missing", evidence: "Nothing says it was reviewed." },
        { key: "dod1:tests pass", verdict: "met", evidence: "Unit tests added." },
        { key: "dod1:docs updated", verdict: "unclear", evidence: "" },
      ],
    }),
  );
  const result = JSON.parse(await executeTool(ctx, "check_checklist", { id: 42 }));
  check("an answer that isn't JSON is asked once more", prompts.length === 2, result.error);
  check(
    "the check reads the item's own words",
    prompts[1].user.includes("Guests pay by card. Unit tests added.") && prompts[1].user.includes("Links: Parent, Duplicate Of"),
  );
  check(
    "the result carries every line, its tick and the verdicts",
    result.total === 4 && result.met === 1 && result.groups?.[1]?.lines?.[0]?.done === true,
    result,
  );
  const card = renderToStaticMarkup(checklistCards.render("check_checklist", result, false)!);
  check(
    "the card shows the met count, a mark per line, the evidence and where a tick disagrees",
    card.includes("1 of 4 lines met") &&
      card.includes("cl-verdict cl-missing") &&
      card.includes("Unit tests added.") &&
      card.includes("Ticked, but the item shows no evidence."),
  );
  check("nothing was ticked by the check", Object.keys((await loadItemChecklist("p1", 42)).ticks).length === 2);
  await deleteChecklistTemplate("p1", "dor1");
  await deleteChecklistTemplate("p1", "dor1");
  await deleteChecklistTemplate("p1", "dod1");
  const none = JSON.parse(await executeTool(ctx, "check_checklist", { id: 42 }));
  check(
    "deleting twice is fine; an item without lines is not sent to the model",
    typeof none.error === "string" && none.error.includes("no checklist lines") && prompts.length === 2,
  );
  const off = JSON.parse(
    await executeTool({ ...ctx, features: { ...DEFAULT_FEATURES, checklists: false } }, "check_checklist", { id: 42 }),
  );
  check("with the switch off the chat can't run the check", typeof off.error === "string" || String(off).includes("turned off"), off);

  const related = await loadRelated(project, 42);
  check(
    "the parent shows with its type, title, state and how far its children are",
    related.parent?.id === 10 &&
      related.parent.title === "Checkout" &&
      related.parent.state === "Active" &&
      related.parent.summary?.percent === 100 &&
      related.parent.summary.items === 2,
    related.parent,
  );
  check(
    "similar items: the same type, the parent left out, the linked duplicate marked",
    related.similar.length >= 1 &&
      !related.similar.some((entry) => entry.id === 10) &&
      related.similar.find((entry) => entry.id === 43)?.linked === true,
    related.similar,
  );
  check("unrelated items are not offered", !related.similar.some((entry) => entry.id === 45));
  check(
    "the search stays on the item's type and skips the item",
    wiqls.some((query) => query.includes("'User Story'") && query.includes("<> 42")),
  );

  if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
  }
})();
