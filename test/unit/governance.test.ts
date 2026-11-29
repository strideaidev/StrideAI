import { promptCategories, teamPromptCard } from "../../src/chat/explorer";
import { capabilities, quickStarts, ROLE_LABELS, ROLE_QUICK_STARTS } from "../../src/assistant/explore";
import {
  activityEntry,
  activityRows,
  cleanRequest,
  requestIdFor,
  sortRequests,
  suggestedExtra,
  UsageRequest,
} from "../../src/features/governance/governance";
import { MessageKey, setLanguage, t } from "../../src/i18n";
import { en } from "../../src/locales/en";
import { tr } from "../../src/locales/tr";
import {
  addExtra,
  normalizeExtraLimits,
  normalizeLimits,
  normalizeTeamPrompts,
  promptIdFor,
  ROLES,
  teamKey,
  toRole,
  withExtra,
} from "../../src/settings/settingsStore";
import { promptUsage, UsageDocument } from "../../src/features/usage/usage";
import { ALERT_MIN_DAYS, budgetAlerts } from "../../src/features/usage/usageInsights";
import * as fs from "fs";
import * as path from "path";

(globalThis as any).document = { documentElement: { lang: "en" } };

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 700));
  }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
setLanguage("en");

// ---------- Prompt library ----------
const prompts = normalizeTeamPrompts([
  { title: " Weekly update ", prompt: " Write the weekly update. ", category: "  Reporting ", pinned: true },
  { id: "p-kept", title: "DoR check", prompt: "Check the definition of ready for #", category: "x".repeat(60) },
  { id: "p-kept", title: "Duplicate id", prompt: "Same id as before" },
  { id: "bad id!", title: "Retro", prompt: "Summarize the retro.", pinned: "yes" },
  { title: "", prompt: "No title" },
  { title: "No prompt", prompt: "   " },
  null,
]);
check("library: incomplete prompts are dropped", prompts.length === 4, prompts);
check(
  "library: text is trimmed and the category kept",
  prompts[0].title === "Weekly update" &&
    prompts[0].prompt === "Write the weekly update." &&
    prompts[0].category === "Reporting" &&
    prompts[0].pinned === true,
  prompts[0],
);
check(
  "library: prompts saved without an id get one from their title, the same every time",
  prompts[0].id === promptIdFor("Weekly update") &&
    promptIdFor("Weekly update") === promptIdFor("Weekly update") &&
    promptIdFor("Weekly update") !== promptIdFor("Retro"),
);
check(
  "library: valid ids are kept and duplicates made unique",
  prompts[1].id === "p-kept" && prompts[2].id === "p-kept" + "x",
  prompts.map((prompt) => prompt.id),
);
check("library: invalid ids are replaced", prompts[3].id === promptIdFor("Retro"));
check(
  "library: long categories are cut and only true pins count",
  prompts[1].category?.length === 40 && prompts[3].pinned === undefined && prompts[2].category === undefined,
);
const grouped = promptCategories([
  { id: "a", title: "A", prompt: "a" },
  { id: "b", title: "B", prompt: "b", category: "Reporting" },
  { id: "c", title: "C", prompt: "c", category: "Planning" },
  { id: "d", title: "D", prompt: "d", category: "Reporting", pinned: true },
]);
check(
  "library: categories sorted, no category last, pinned first",
  same(
    grouped.map((group) => [group.category, group.prompts.map((prompt) => prompt.id)]),
    [
      ["Planning", ["c"]],
      ["Reporting", ["d", "b"]],
      ["", ["a"]],
    ],
  ),
  grouped,
);
const card = teamPromptCard({ id: "x", title: "Long", prompt: "y".repeat(120), category: "Planning", pinned: true });
check(
  "library: cards show the category and pin, and shorten long prompts",
  card.key === "team-x" && card.badge === "Planning" && card.pinned === true && card.detail.length === 89 && card.prompt.length === 120,
);
const usageDocs = [
  { userId: "u1", prompts: { a: 3, b: 1 } },
  { userId: "u2", prompts: { a: 2, c: 0 } },
  { userId: "u3" },
] as unknown as UsageDocument[];
check(
  "library: uses and people per prompt",
  same(promptUsage(usageDocs), { a: { uses: 5, people: 2 }, b: { uses: 1, people: 1 } }),
  promptUsage(usageDocs),
);

// ---------- Limits approved for one month ----------
const extra = normalizeExtraLimits({
  u1: { month: "2026-11", cost: 10 },
  "team:t1": { month: "2026-11", tokens: 500000.4 },
  "bad key!": { month: "2026-11", cost: 5 },
  u2: { month: "Nov", cost: 5 },
  u3: { month: "2026-11", cost: -5 },
  u4: "nothing",
});
check(
  "extra: only valid keys, months, and amounts are kept",
  same(extra, { u1: { month: "2026-11", cost: 10 }, "team:t1": { month: "2026-11", tokens: 500000 } }),
  extra,
);
check("extra: raises the limit in its month", same(withExtra({ cost: 20 }, extra.u1, "2026-11"), { cost: 30 }));
check("extra: other months keep the usual limit", same(withExtra({ cost: 20 }, extra.u1, "2026-12"), { cost: 20 }));
check(
  "extra: only the parts the limit has are raised",
  same(withExtra({ tokens: 1000000 }, { month: "2026-11", cost: 5, tokens: 200000 }, "2026-11"), { tokens: 1200000 }) &&
    same(withExtra({ name: "Web", cost: 50 }, { month: "2026-11", tokens: 5 }, "2026-11"), { name: "Web", cost: 50 }),
);
check("extra: no limit stays no limit", withExtra(undefined, extra.u1, "2026-11") === undefined);
const added = addExtra(
  { u1: { month: "2026-11", cost: 10 }, u9: { month: "2026-10", cost: 4 }, u8: { month: "2026-11", tokens: 7 } },
  "u1",
  { cost: 5 },
  "2026-11",
);
check(
  "extra: approving again adds up within the month and drops older months",
  same(added, { u1: { month: "2026-11", cost: 15 }, u8: { month: "2026-11", tokens: 7 } }),
  added,
);
check(
  "extra: an old month's amount is replaced",
  same(addExtra({ u1: { month: "2026-10", cost: 10 } }, "u1", { tokens: 1000 }, "2026-11"), { u1: { month: "2026-11", tokens: 1000 } }),
);
check("extra: team key", teamKey("t1") === "team:t1");
check(
  "limits: the work item type for requests is kept",
  normalizeLimits({ requestType: " Task " }).requestType === "Task" && normalizeLimits({}).requestType === undefined,
);

// ---------- Requests ----------
check("requests: one per person and limit", requestIdFor("u1") === "u1" && requestIdFor("u1", "t1") === "u1-team-t1");
check(
  "requests: suggested amount is half the limit",
  same(suggestedExtra({ cost: 25, tokens: 2_000_000 }), { cost: 13, tokens: 1_000_000 }) &&
    same(suggestedExtra({ cost: 1 }), { cost: 1 }) &&
    same(suggestedExtra(undefined), {}),
);
check(
  "requests: incomplete ones are ignored",
  cleanRequest({ id: "u1", userId: "u1" }) === undefined &&
    cleanRequest(null) === undefined &&
    cleanRequest({ id: "", userId: "u1", at: 1 }) === undefined,
);
const forged = cleanRequest({
  id: "u1",
  userId: "u1",
  userName: "A",
  reason: "r".repeat(2000),
  usage: "$20 / $20",
  at: 5,
  status: "open",
  extra: { cost: 999 },
  decidedBy: "Me",
  workItemId: -3,
});
check(
  "requests: amounts and decisions only count once decided; text is limited",
  !!forged &&
    forged.extra === undefined &&
    forged.decidedBy === undefined &&
    forged.reason.length === 1000 &&
    forged.workItemId === undefined,
  forged,
);
const approved = cleanRequest({
  id: "u1-team-t1",
  userId: "u1",
  teamId: "t1",
  reason: "x",
  usage: "",
  at: 5,
  status: "approved",
  extra: { cost: 10, tokens: "a lot" },
  decidedBy: "Admin",
  decidedAt: 9,
  workItemId: 42,
});
check(
  "requests: approved ones keep their amount, team, and work item",
  same(approved, {
    id: "u1-team-t1",
    userId: "u1",
    userName: "u1",
    teamId: "t1",
    teamName: "t1",
    reason: "x",
    usage: "",
    at: 5,
    status: "approved",
    decidedBy: "Admin",
    decidedAt: 9,
    extra: { cost: 10 },
    workItemId: 42,
  }),
  approved,
);
check("requests: unknown status counts as open", cleanRequest({ id: "u1", userId: "u1", at: 1, status: "hacked" })?.status === "open");
const sorted = sortRequests([
  { id: "a", status: "approved", at: 9 },
  { id: "b", status: "open", at: 1 },
  { id: "c", status: "open", at: 5 },
  { id: "d", status: "declined", at: 3 },
] as UsageRequest[]);
check(
  "requests: open first, then newest",
  same(
    sorted.map((request) => request.id),
    ["c", "b", "a", "d"],
  ),
);

// ---------- Activity log ----------
const url = (id: number) => `https://dev.azure.com/org/p/_workitems/edit/${id}`;
const entry = (tool: string, output: unknown, args: Record<string, unknown> = {}, done?: { kind: any; count: number }) =>
  activityEntry({
    tool,
    args,
    output: typeof output === "string" ? output : JSON.stringify(output),
    label: `Label ${tool}`,
    done,
    chat: "Sprint 15 planning",
    at: 1000,
    workItemUrl: url,
  });
const created = entry(
  "create_work_items",
  {
    ok: true,
    created: [
      { id: 101, title: "Login page", url: url(101) },
      { id: 102, title: "API", url: url(102) },
    ],
  },
  {},
  { kind: "workItemsCreated", count: 2 },
);
check(
  "activity: created items with links, kind, count, and chat",
  same(created, {
    at: 1000,
    tool: "create_work_items",
    label: "Label create_work_items",
    kind: "workItemsCreated",
    count: 2,
    targets: [
      { label: "#101 Login page", url: url(101) },
      { label: "#102 API", url: url(102) },
    ],
    chat: "Sprint 15 planning",
  }),
  created,
);
const partial = entry(
  "create_work_items",
  { error: "Created 1 of 3 items, then failed", created: [{ id: 7, title: "One", url: url(7) }] },
  {},
  { kind: "workItemsCreated", count: 1 },
);
check("activity: a partly failed change is logged as partial", !!partial && partial.partial === true && partial.targets.length === 1);
check("activity: a failure that changed nothing is not logged", entry("vote_pull_request", { error: "Not allowed" }) === undefined);
check(
  "activity: declined or unreadable output is not logged",
  entry("add_work_item_comment", { declined: true }) === undefined &&
    entry("add_work_item_comment", "not json") === undefined &&
    entry("add_work_item_comment", "[1,2]") === undefined,
);
const updated = entry(
  "update_work_items",
  {
    ok: false,
    updatedCount: 2,
    failedCount: 1,
    items: [
      { id: 5, title: "Five" },
      { id: 6, title: "Six" },
    ],
  },
  { ids: [5, 6, 7] },
  { kind: "workItemsUpdated", count: 2 },
);
check(
  "activity: updated items, with the failures marked",
  !!updated &&
    same(
      updated.targets.map((target) => target.label),
      ["#5 Five", "#6 Six"],
    ) &&
    updated.targets[0].url === url(5) &&
    updated.partial === true &&
    updated.count === 2,
  updated,
);
const updatedIds = entry("update_work_items", { ok: true, updatedCount: 2 }, { ids: [8, 9] });
check(
  "activity: falls back to the ids that were asked for",
  !!updatedIds &&
    same(
      updatedIds.targets.map((target) => target.label),
      ["#8", "#9"],
    ) &&
    updatedIds.count === 2,
);
check(
  "activity: comments, pull requests, pipelines",
  entry("add_work_item_comment", { ok: true, workItemId: 12, url: url(12) })?.targets[0].label === "#12" &&
    entry("vote_pull_request", { ok: true, pullRequestId: 478, url: "https://x/pr/478" })?.targets[0].label === "!478" &&
    entry("create_pull_request", { ok: true, id: 480, title: "Fix login", url: "https://x/pr/480" })?.targets[0].label ===
      "!480 Fix login" &&
    entry("run_pipeline", { ok: true, id: 3, number: "20261108.2", pipeline: "CI", url: "https://x/b/3" })?.targets[0].label ===
      "CI 20261108.2" &&
    entry("retry_pipeline_stage", { ok: true, runId: 3, stage: "Deploy", url: "https://x/b/3" })?.targets[0].label === "Deploy (3)",
);
const pi = entry(
  "create_pi",
  { ok: true, pi: { name: "PI 27.1" }, sprints: [{ name: "Sprint 1" }, { name: "Sprint 2" }], teams: ["Web"] },
  {},
  { kind: "planning", count: 1 },
);
check(
  "activity: a PI and its sprints",
  !!pi &&
    same(
      pi.targets.map((target) => target.label),
      ["PI 27.1", "Sprint 1", "Sprint 2"],
    ),
);
check(
  "activity: other changes by name, path, or approval",
  entry("save_wiki_page", { ok: true, path: "/Reviews/Sprint 14", url: "https://x/wiki" })?.targets[0].label === "/Reviews/Sprint 14" &&
    entry("decide_pipeline_approval", { ok: true, approvalId: "ab-12", status: "approved" })?.targets[0].label === "ab-12 · approved" &&
    entry("set_test_outcomes", { ok: true, updatedPoints: 3, url: "https://x/tp" })?.targets[0].label === "Label set_test_outcomes",
);
const unsafe = entry("update_work_item", { ok: true, id: 3, title: "Bad", url: "javascript:alert(1)" });
check(
  "activity: only http and https links are kept",
  !!unsafe && unsafe.targets[0].label === "#3 Bad" && unsafe.targets[0].url === undefined,
  unsafe,
);
const many = entry(
  "create_work_items",
  { ok: true, created: Array.from({ length: 40 }, (_, index) => ({ id: index + 1, title: "x" })) },
  {},
  { kind: "workItemsCreated", count: 40 },
);
check("activity: at most 25 items are listed, the count stays", !!many && many.targets.length === 25 && many.count === 40);
const rows = activityRows([
  {
    userId: "u1",
    userName: "Ada",
    entries: [
      entry("add_work_item_comment", { ok: true, workItemId: 1 }),
      { at: 2000, tool: "x", label: "<b>", count: 2, kind: "evil", targets: [{ label: "t", url: "javascript:x" }, { url: "https://x" }] },
      { tool: "no time" },
    ],
  },
  { userName: "No id", entries: [entry("add_work_item_comment", { ok: true, workItemId: 2 })] },
  "garbage",
  { userId: "u2", entries: "not a list" },
]);
check(
  "activity: rows from every person, newest first, cleaned",
  rows.length === 2 &&
    rows[0].at === 2000 &&
    rows[0].userName === "Ada" &&
    rows[0].kind === undefined &&
    same(rows[0].targets, [{ label: "t" }]) &&
    rows[1].targets[0].label === "#1",
  rows,
);

// ---------- Budget forecast alerts ----------
const MONTH = "2026-11";
const priceOf = (ref: string) => (ref === "c/priced" ? { inputPrice: 10, outputPrice: 0 } : undefined);
const dailyDoc = (userId: string, ref: string, days: number, tokens: number, teamId?: string): UsageDocument => ({
  id: userId,
  projectId: "p",
  userId,
  userName: userId,
  month: MONTH,
  updatedAt: 0,
  ...(teamId ? { teamId } : {}),
  models: { [ref]: { label: ref, answers: days, input: tokens * days, output: 0 } },
  days: Object.fromEntries(
    Array.from({ length: days }, (_, index) => [String(index + 1).padStart(2, "0"), { [ref]: [1, tokens, 0, 0, 0] }]),
  ),
});
const priced = [dailyDoc("u1", "c/priced", 10, 1_000_000)];
const projectAlert = budgetAlerts(priced, { month: MONTH, elapsed: 10, priceOf, budget: 250, teams: [] });
check(
  "alerts: the project's pace passes its budget, with the day",
  projectAlert.length === 1 &&
    projectAlert[0].key === "project" &&
    projectAlert[0].unit === "cost" &&
    Math.round(projectAlert[0].used) === 100 &&
    Math.round(projectAlert[0].forecast) === 300 &&
    projectAlert[0].reachDay === 25 &&
    !projectAlert[0].over,
  projectAlert,
);
check(
  "alerts: none when the pace stays under the budget",
  !budgetAlerts(priced, { month: MONTH, elapsed: 10, priceOf, budget: 400, teams: [] }).length,
);
const early = [dailyDoc("u1", "c/priced", 3, 1_000_000)];
check(
  `alerts: no forecast before day ${ALERT_MIN_DAYS}`,
  !budgetAlerts(early, { month: MONTH, elapsed: 3, priceOf, budget: 50, teams: [] }).length,
);
const over = budgetAlerts(early, { month: MONTH, elapsed: 3, priceOf, budget: 25, teams: [] });
check("alerts: already over the budget shows at once", over.length === 1 && over[0].over && over[0].reachDay === undefined, over);
check(
  "alerts: no project alert without prices",
  !budgetAlerts([dailyDoc("u1", "c/free", 10, 1_000_000)], { month: MONTH, elapsed: 10, priceOf, budget: 1, teams: [] }).length,
);
const teamDocs = [
  dailyDoc("u2", "c/free", 10, 1_000_000, "t1"),
  dailyDoc("u3", "c/free", 10, 5_000_000, "t2"),
  dailyDoc("u4", "c/free", 10, 1_000_000),
];
const teamAlerts = budgetAlerts(teamDocs, {
  month: MONTH,
  elapsed: 10,
  priceOf,
  teams: [
    { id: "t1", name: "Web", limit: { tokens: 20_000_000 } },
    { id: "t2", name: "Mobile", limit: { tokens: 40_000_000 } },
    { id: "t3", name: "Data", limit: { cost: 5 } },
  ],
});
check(
  "alerts: teams by tokens, over first, and none for a cost limit without prices",
  same(
    teamAlerts.map((alert) => [alert.team, alert.unit, alert.over, alert.reachDay]),
    [
      ["Mobile", "tokens", true, undefined],
      ["Web", "tokens", false, 20],
    ],
  ),
  teamAlerts,
);
const both = budgetAlerts([dailyDoc("u5", "c/priced", 10, 1_000_000, "t1")], {
  month: MONTH,
  elapsed: 10,
  priceOf,
  teams: [{ id: "t1", name: "Web", limit: { cost: 1000, tokens: 15_000_000 } }],
});
check("alerts: a team with both limits gets the closer one", both.length === 1 && both[0].unit === "tokens", both);

// ---------- Roles ----------
const ids = new Set(capabilities().map((capability) => capability.id));
check(
  "roles: six quick starts each, all real and different",
  ROLES.every(
    (role) =>
      ROLE_QUICK_STARTS[role].length === 6 &&
      new Set(ROLE_QUICK_STARTS[role]).size === 6 &&
      ROLE_QUICK_STARTS[role].every((id) => ids.has(id)),
  ),
);
check(
  "roles: quick starts in the interface language",
  quickStarts("rte")[0].title === t("rolesRte") && quickStarts("developer").length === 6,
);
check("roles: only known roles are read back", toRole("tester") === "tester" && toRole("admin") === "" && toRole(undefined) === "");

// ---------- Strings ----------
const source = ["en", "tr"].map((code) => fs.readFileSync(path.join(__dirname, `../../src/locales/${code}.ts`), "utf8")).join("\n");
const GOVERNANCE_KEY =
  /^(role[A-Z]\w*|exploreTeam|prompt(Pinned|NoCategory|Category|Pin|Unused|UsedOnce|UsesOne|Uses)|request\w*|limitExtraTag|notice\w*|alert\w*|tabActivity|activity\w*|managersHow)$/;
const keys = (Object.keys(en) as MessageKey[]).filter((key) => GOVERNANCE_KEY.test(key));
const sameInTurkish = keys.filter((key) => tr[key] === en[key] && !["roleScrumMaster", "roleRte"].includes(key));
check(`strings: ${keys.length} new strings, all translated to Turkish`, keys.length >= 80 && !sameInTurkish.length, sameInTurkish);
check(
  "strings: role labels exist",
  ROLES.every((role) => t(ROLE_LABELS[role]) && !t(ROLE_LABELS[role]).startsWith("role")),
);
check("strings: no look-alike letters from other scripts", !/[\u0400-\u04FF]/.test(source));
const placeholders = (text: string) => (text.match(/\{\w+\}/g) || []).sort().join();
check(
  "strings: placeholders match in both languages",
  keys.every((key) => placeholders(tr[key]) === placeholders(en[key])),
);
check(
  "strings: managers are named wherever only administrators were",
  /StrideAI managers/.test(t("errAdminOnly")) &&
    /StrideAI managers/.test(t("adminLead", { project: "P" })) &&
    /StrideAI manager/.test(t("limitReachedStop", { detail: "x" })),
);

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
