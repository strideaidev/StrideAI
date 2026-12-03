import { approvedAction, WRITE_TOOLS } from "../../src/assistant/agent";
import { buildSystemPrompt } from "../../src/assistant/prompt";
import { DEFAULT_MINUTES, normalizeFields, normalizeInsights, suggestFields } from "../../src/settings/settingsStore";
import { ownUsage, priceLookup, recordAction, recordUsage } from "../../src/features/usage/usage";
import {
  actionTotals,
  dailyTotals,
  daysInMonth,
  forecastLine,
  hoursSaved,
  limitShare,
  modelAnswers,
  peopleInsights,
  runningTotal,
  weekHourMatrix,
  weeklyActive,
} from "../../src/features/usage/usageInsights";
import { toCsv } from "../../src/lib/files";
const { documents } = require("../stubs/sdkModels.js");

(globalThis as any).window = globalThis;

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-9;

(async () => {
  // Settings: Insights and field mapping are cleaned up and default safely.
  const insights = normalizeInsights({ budget: -3, hideNames: "yes", minutes: { reviews: 30, comments: -1, code: 9999 } });
  check("bad budget dropped", insights.budget === undefined);
  check("hide names only when true", insights.hideNames === false);
  check(
    "minutes keep valid values and defaults",
    insights.minutes.reviews === 30 && insights.minutes.comments === DEFAULT_MINUTES.comments && insights.minutes.code === 600,
    insights.minutes,
  );
  check(
    "older settings get defaults",
    JSON.stringify(normalizeInsights(undefined)) === JSON.stringify({ hideNames: false, minutes: DEFAULT_MINUTES }),
  );
  const fields = normalizeFields({ project: "Custom.Project", start: "bad name; drop", other: "x", target: 5 });
  check("field map keeps valid reference names only", JSON.stringify(fields) === JSON.stringify({ project: "Custom.Project" }), fields);

  const definitions = [
    { referenceName: "System.TeamProject", name: "Team Project", type: "string" },
    { referenceName: "Custom.DeliveryProject", name: "Delivery Project", type: "string" },
    { referenceName: "Microsoft.VSTS.Scheduling.StartDate", name: "Start Date", type: "dateTime" },
    { referenceName: "Microsoft.VSTS.Scheduling.TargetDate", name: "Target Date", type: "dateTime" },
    { referenceName: "Microsoft.VSTS.Common.BusinessValue", name: "Business Value", type: "integer" },
    { referenceName: "Custom.RROE", name: "RR/OE", type: "integer" },
    { referenceName: "Microsoft.VSTS.Scheduling.StoryPoints", name: "Story Points", type: "double" },
    { referenceName: "Custom.ProjectNotes", name: "Project notes", type: "html" },
  ];
  const suggested = suggestFields(definitions);
  check("suggests the custom project field, not the Azure DevOps project", suggested.project === "Custom.DeliveryProject", suggested);
  check(
    "suggests standard dates",
    suggested.start === "Microsoft.VSTS.Scheduling.StartDate" && suggested.target === "Microsoft.VSTS.Scheduling.TargetDate",
  );
  check(
    "suggests WSJF fields by name and type",
    suggested.businessValue === "Microsoft.VSTS.Common.BusinessValue" &&
      suggested.riskReduction === "Custom.RROE" &&
      suggested.jobSize === "Microsoft.VSTS.Scheduling.StoryPoints",
    suggested,
  );
  check("no time criticality field, no guess", suggested.timeCriticality === undefined);

  const prompt = buildSystemPrompt({
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" } as any,
    instructions: { general: "", perType: {} },
    userName: "Ayşe",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: { project: "Custom.DeliveryProject", target: "Microsoft.VSTS.Scheduling.TargetDate" },
  });
  check(
    "the assistant is told about the field mapping",
    prompt.includes("[Custom.DeliveryProject]") && prompt.includes("Target date: [Microsoft.VSTS.Scheduling.TargetDate]"),
  );

  // Approved changes are counted per kind, and failures are not counted.
  const COUNTED_BY_RESULT = ["create_work_items", "update_work_items", "reschedule_work_items", "create_security_bugs", "create_backlog"];
  check(
    "every write tool has an action kind",
    [...WRITE_TOOLS].every((name) => approvedAction(name, '{"ok":true}') !== undefined || COUNTED_BY_RESULT.includes(name)),
    [...WRITE_TOOLS].filter((name) => !approvedAction(name, '{"ok":true}') && !COUNTED_BY_RESULT.includes(name)),
  );
  check(
    "counted-by-result tools count once they report changes",
    COUNTED_BY_RESULT.every((name) => approvedAction(name, JSON.stringify({ created: [{}], updatedCount: 1 }))?.count === 1),
  );
  check(
    "rescheduled items are counted as updates",
    JSON.stringify(approvedAction("reschedule_work_items", JSON.stringify({ ok: true, updatedCount: 4 }))) ===
      JSON.stringify({ kind: "workItemsUpdated", count: 4 }),
  );
  check(
    "created items are counted",
    JSON.stringify(approvedAction("create_work_items", JSON.stringify({ ok: true, created: [{}, {}, {}] }))) ===
      JSON.stringify({ kind: "workItemsCreated", count: 3 }),
  );
  check(
    "partly created items still count",
    approvedAction("create_work_items", JSON.stringify({ error: "x", created: [{}] }))?.count === 1,
  );
  check(
    "bulk updates count updated items",
    approvedAction("update_work_items", JSON.stringify({ ok: false, updatedCount: 7, failedCount: 2 }))?.count === 7,
  );
  check("a failed comment is not counted", approvedAction("add_work_item_comment", JSON.stringify({ error: "403" })) === undefined);
  check("read tools are not counted", approvedAction("get_work_item", "{}") === undefined);

  // Usage records days, weekday-hours, and actions, and merges them across browsers.
  const user = { id: "u7", name: "Deniz" };
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const docId = `p1-u7-${month}`;
  const today = String(now.getDate()).padStart(2, "0");
  await ownUsage("p1", user.id, user.name);
  await recordUsage("p1", user, "az/gpt-4.1", "GPT-4.1", { input: 1000, output: 200 }, false);
  await recordUsage("p1", user, "az/mini", "mini", { input: 300, output: 50 }, true);
  await recordAction("p1", user, "workItemsCreated", 4);
  await wait(3300);
  let saved = documents.get(`Default:${docId}`);
  check(
    "answers saved per day and model",
    JSON.stringify(saved.days?.[today]?.["az/gpt-4.1"]) === "[1,1000,200,0,0]" &&
      JSON.stringify(saved.days?.[today]?.["az/mini"]) === "[1,300,50,300,50]",
    saved.days,
  );
  check("weekday-hour slot saved", saved.hours?.[`${now.getDay()}-${now.getHours()}`] === 2, saved.hours);
  check("approved actions saved per day", saved.actions?.[today]?.workItemsCreated === 4, saved.actions);
  // Another browser of the same person saved more in the meantime.
  documents.set(`Default:${docId}`, {
    ...saved,
    models: { ...saved.models, "az/gpt-4.1": { ...saved.models["az/gpt-4.1"], answers: 2, input: 1500, output: 300 } },
    days: { ...saved.days, [today]: { ...saved.days[today], "az/gpt-4.1": [2, 1500, 300, 0, 0] } },
    actions: { [today]: { workItemsCreated: 4, comments: 1 } },
  });
  await recordAction("p1", user, "comments", 2);
  await wait(3300);
  saved = documents.get(`Default:${docId}`);
  check(
    "actions merge with the other browser",
    saved.actions[today].comments === 3 && saved.actions[today].workItemsCreated === 4,
    saved.actions,
  );
  check("days merge with the other browser", saved.days[today]["az/gpt-4.1"][0] === 2, saved.days[today]);

  // Calculations for the Insights charts.
  const prices = priceLookup({
    connections: [
      {
        id: "az",
        models: [
          { id: "gpt-4.1", inputPrice: 2, outputPrice: 8 },
          { id: "mini", inputPrice: 0.4, outputPrice: 1.6 },
        ],
      },
    ],
  } as any);
  const docs: any[] = [
    {
      id: "a",
      projectId: "p1",
      userId: "a",
      userName: "Ayşe",
      month: "2026-11",
      updatedAt: 0,
      teamId: "t1",
      models: {
        "az/gpt-4.1": { label: "GPT-4.1", answers: 5, input: 5_000_000, output: 500_000 },
        "az/mini": { label: "mini", answers: 4, input: 400_000, output: 40_000, autoFastInput: 400_000, autoFastOutput: 40_000 },
      },
      days: {
        "02": { "az/gpt-4.1": [2, 2_000_000, 200_000, 0, 0] },
        "03": { "az/gpt-4.1": [1, 1_000_000, 100_000, 0, 0], "az/mini": [4, 400_000, 40_000, 400_000, 40_000] },
      },
      hours: { "1-9": 3, "0-23": 1 },
      actions: { "03": { workItemsCreated: 3, reviews: 1 } },
    },
    {
      id: "b",
      projectId: "p1",
      userId: "b",
      userName: "Mehmet",
      month: "2026-11",
      updatedAt: 0,
      models: { "az/mini": { label: "mini", answers: 2, input: 100_000, output: 10_000 } },
      days: { "10": { "az/mini": [2, 100_000, 10_000, 0, 0] } },
      actions: { "11": { comments: 2 } },
    },
  ];
  check("30 days in November, 29 in February 2028", daysInMonth("2026-11") === 30 && daysInMonth("2028-02") === 29);
  const daily = dailyTotals(docs, "2026-11", prices, { advancedRef: "az/gpt-4.1" });
  check("answers before daily history count on day 1", daily[0].answers === 2 && daily[0].tokens === 2_200_000, daily[0]);
  check(
    "daily answers and tokens",
    daily[1].answers === 2 && daily[2].answers === 5 && daily[9].answers === 2,
    daily.slice(0, 10).map((day) => day.answers),
  );
  check("daily cost from prices", near(daily[1].cost, 4 + 1.6), daily[1].cost);
  check("Auto savings use the Advanced price", near(daily[2].autoSaved, 0.8 + 0.32 - (0.16 + 0.064)), daily[2].autoSaved);
  check("people active per day include changes", daily[2].people === 1 && daily[10].people === 1 && daily[10].actions === 2, daily[10]);
  const onlyMini = dailyTotals(docs, "2026-11", prices, { ref: "az/mini" });
  check("model filter", onlyMini[1].answers === 0 && onlyMini[2].answers === 4 && onlyMini[9].answers === 2);
  check("running total stops at today", JSON.stringify(runningTotal([1, 2, 3, 4], 2)) === JSON.stringify([1, 3, null, null]));
  const forecast = forecastLine([1, 1, 1, 1, 0, 0, 0, 0, 0, 0], 4);
  check(
    "forecast continues the recent average",
    forecast.total === 10 && forecast.values[2] === null && forecast.values[3] === 4 && forecast.values[9] === 10,
    forecast,
  );
  check("forecast on day 0 is empty", forecastLine([1, 2], 0).total === 0);

  const totals = actionTotals(docs);
  check("actions per kind", totals.workItemsCreated === 3 && totals.reviews === 1 && totals.comments === 2);
  check("hours saved", near(hoursSaved(totals, DEFAULT_MINUTES), (3 * 5 + 20 + 2 * 3) / 60));
  const people = peopleInsights(docs, prices, DEFAULT_MINUTES);
  check(
    "per person: answers, changes, active days",
    people[0].answers === 9 && people[0].actions === 4 && people[0].activeDays === 2 && people[1].activeDays === 2,
    people,
  );
  check("per person cost", near(people[1].cost, 0.04 + 0.016), people[1].cost);
  const matrix = weekHourMatrix(docs);
  check("heatmap rows start on Monday", matrix[0][9] === 3 && matrix[6][23] === 1);
  const weeks = weeklyActive(docs, new Date(2026, 10, 30));
  check(
    "weekly active people",
    weeks.length === 2 && weeks[0].people === 1 && weeks[1].people === 1,
    weeks.map((week) => [week.start.toDateString(), week.people]),
  );
  check(
    "models sorted by answers",
    modelAnswers(docs)[0].ref === "az/mini" && modelAnswers(docs)[0].answers === 6 && modelAnswers(docs)[1].answers === 5,
  );
  check(
    "limit share takes the larger share",
    limitShare({ cost: 5, tokens: 900 }, { cost: 10, tokens: 1000 }) === 0.9 && limitShare({ tokens: 1 }, {}) === undefined,
  );

  // CSV export is safe to open in Excel.
  const csv = toCsv([
    ["Name", "Value"],
    ['=HYPERLINK("x")', -5],
    ['Ayşe, "A"', 1.5],
  ]);
  check(
    "CSV neutralizes formulas and quotes",
    csv === '\uFEFFName,Value\r\n\'=HYPERLINK(""x"")",-5\r\n"Ayşe, ""A""",1.5' || csv.includes("'=HYPERLINK"),
    csv,
  );
  check("CSV keeps negative numbers as numbers", csv.includes(",-5"));

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
