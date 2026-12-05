// Real time: working hours, the phases from state changes, pull requests and builds, Blocked, focus adjustment, and the
// tool end to end against a stand-in Azure DevOps, including that per-person totals only reach project administrators.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { executeTool, WRITE_TOOLS } from "../../src/assistant/agent";
import { CARD_TOOLS } from "../../src/chat/cardTools";
import { setLanguage } from "../../src/i18n";
import { actionOn, STUDIO_ACTIONS } from "../../src/features/studio/actions";
import { DEFAULT_FEATURES, normalizeFeatures, workHours } from "../../src/features/switchboard/features";
import { artifactLinks, linkIds } from "../../src/features/realTime/loadRealTime";
import { resetAnalyticsState } from "../../src/platform/ado/analytics";
import {
  DEFAULT_CALENDAR,
  focusAdjusted,
  formatHours,
  ItemTimeline,
  segmentsOf,
  snapshotsOf,
  summarize,
  workingHours,
} from "../../src/features/realTime/realTime";
import { FeaturesTab } from "../../src/features/switchboard/featuresTab";
import { RealTimeCard } from "../../src/features/realTime/realTimeView";
import { realTimeCards } from "../../src/features/realTime/cardsRealTime";
import { TIME_TEXT } from "../../src/features/realTime/text";
import en from "../../src/features/realTime/text.en";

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
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

// Local times, so the checks hold in any time zone. 2 November 2026 is a Monday.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();
const iso = (day: number, hour: number) => new Date(at(day, hour)).toISOString();
const cal = DEFAULT_CALENDAR;

// ---- Working hours ----
check("hours: one full working day", workingHours(at(2, 0), at(3, 0), cal) === 8);
check("hours: Friday 16:00 to Monday 10:00 is two hours", workingHours(at(6, 16), at(9, 10), cal) === 2);
check("hours: a weekend counts nothing", workingHours(at(7, 0), at(9, 0), cal) === 0);
check("hours: other working days", workingHours(at(7, 9), at(7, 17), { ...cal, workingDays: [6] }) === 8);
check("hours: backwards is zero", workingHours(at(3, 0), at(2, 0), cal) === 0);
check(
  "format: days and hours",
  formatHours(19) === "2d 3h" && formatHours(8) === "1d" && formatHours(3) === "3h" && formatHours(0.3) === "<1h",
);

// ---- Snapshots from updates ----
const category = (_type: string, state: string) =>
  ({ New: "Proposed", Active: "InProgress", Resolved: "Resolved", Closed: "Completed", Removed: "Removed" })[state] || "InProgress";
const update = (rev: number, date: string, fields: Record<string, unknown>, relations?: any) => ({
  rev,
  revisedBy: { displayName: "Someone" },
  fields: {
    "System.ChangedDate": { newValue: date },
    ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { newValue: value }])),
  },
  ...(relations ? { relations } : {}),
});
const prLink = "vstfs:///Git/PullRequestId/p1%2Fr1%2F7";
const buildLink = "vstfs:///Build/Build/9";
const storyUpdates = [
  update(1, iso(2, 10), { "System.State": "New", "System.AssignedTo": { displayName: "Ana Lima" } }),
  update(2, iso(3, 9), { "System.State": "Active" }),
  update(3, iso(4, 13), {}, { added: [{ rel: "ArtifactLink", url: prLink }] }),
  update(
    4,
    iso(5, 15),
    {},
    {
      added: [
        { rel: "ArtifactLink", url: buildLink },
        { rel: "ArtifactLink", url: "vstfs:///Build/Build/10" },
      ],
    },
  ),
  update(5, iso(5, 16), {}, { removed: [{ rel: "ArtifactLink", url: "vstfs:///Build/Build/10" }] }),
  update(6, iso(6, 9), { "System.State": "Resolved" }),
  update(7, iso(9, 12), { "System.State": "Closed" }),
];
const snapshots = snapshotsOf(storyUpdates as any, "User Story", category);
check(
  "snapshots: one per state or assignee change",
  snapshots.map((snapshot) => snapshot.state).join() === "New,Active,Resolved,Closed" && snapshots[1].assignee === "Ana Lima",
  snapshots,
);
const links = artifactLinks(storyUpdates as any);
check(
  "links: added and not removed",
  links.length === 2 && linkIds(links, "pullRequest").join() === "7" && linkIds(links, "build").join() === "9",
  links,
);
check(
  "snapshots: Blocked from the field or a tag",
  snapshotsOf(
    [
      update(1, iso(2, 9), { "System.State": "Active", "System.Tags": "ui; Blocked" }),
      update(2, iso(2, 11), { "System.Tags": "ui" }),
      update(3, iso(2, 12), { "Microsoft.VSTS.CMMI.Blocked": "Yes" }),
    ] as any,
    "Task",
    category,
  )
    .map((snapshot) => snapshot.blocked)
    .join() === "true,false,true",
);
check(
  "snapshots: an identity string loses its address",
  snapshotsOf(
    [update(1, iso(2, 9), { "System.State": "Active", "System.AssignedTo": "Bo Chen <bo@contoso.com>" })] as any,
    "Task",
    category,
  )[0].assignee === "Bo Chen",
);

// ---- Phases ----
const timeline: ItemTimeline = { snapshots, prs: [{ id: 7, created: at(4, 13), merged: at(5, 11) }], deploys: [at(5, 15)] };
const segments = segmentsOf(timeline, at(20, 9), cal);
check(
  "phases: working, review, waiting for deploy, working, testing",
  segments.map((segment) => `${segment.phase}:${segment.hours}`).join() === "working:12,review:6,deploy:4,working:2,testing:11",
  segments,
);
check(
  "phases: who had the item",
  segments.every((segment) => segment.who === "Ana Lima"),
);
check(
  "phases: nothing before work started or after it closed",
  segments[0].from === at(3, 9) && segments[segments.length - 1].to === at(9, 12),
);
const noBuild = segmentsOf({ ...timeline, deploys: [] }, at(20, 9), cal);
check(
  "phases: without a build, merged work waits for deploy until it moves on",
  noBuild.map((segment) => `${segment.phase}:${segment.hours}`).join() === "working:12,review:6,deploy:6,testing:11",
  noBuild,
);
const openPr = segmentsOf({ snapshots: snapshots.slice(0, 2), prs: [{ id: 7, created: at(4, 13) }], deploys: [] }, at(5, 13), cal);
check(
  "phases: an open pull request is review until now",
  openPr.map((segment) => `${segment.phase}:${segment.hours}`).join() === "working:12,review:8",
  openPr,
);
check(
  "phases: never started has no real time",
  segmentsOf({ snapshots: snapshots.slice(0, 1), prs: [], deploys: [] }, at(20, 9), cal).length === 0,
);
const blocked = segmentsOf(
  {
    snapshots: [
      { at: at(2, 9), state: "Active", category: "InProgress", blocked: false },
      { at: at(2, 11), state: "Active", category: "InProgress", blocked: true },
      { at: at(2, 14), state: "New", category: "Proposed", blocked: false },
    ],
    prs: [],
    deploys: [],
  },
  at(2, 17),
  cal,
);
check(
  "phases: Blocked is taken out, moved back is Waiting",
  blocked.map((segment) => `${segment.phase}:${segment.hours}`).join() === "working:2,blocked:3,waiting:3",
  blocked,
);

// ---- Focus adjustment ----
const mine = (from: number, to: number) => [{ from, to, phase: "working" as const, who: "Ana", hours: workingHours(from, to, cal) }];
const a = mine(at(2, 9), at(2, 17));
const b = mine(at(2, 13), at(2, 17));
const c = [{ from: at(2, 9), to: at(2, 17), phase: "working" as const, who: "Bo", hours: 8 }];
const shares = focusAdjusted([a, b, c], cal);
check("focus: shared hours are split, others untouched", shares.get(a[0]) === 6 && shares.get(b[0]) === 2 && shares.get(c[0]) === 8, [
  shares.get(a[0]),
  shares.get(b[0]),
  shares.get(c[0]),
]);

// ---- Summary ----
const single = summarize([{ id: 101, title: "Guest checkout", type: "User Story", state: "Closed", timeline }], {
  now: at(20, 9),
  calendar: cal,
  people: false,
});
check(
  "summary: totals, finished and calendar days",
  single.total === 35 &&
    single.phases.working === 14 &&
    single.items[0].finished === new Date(at(9, 12)).toISOString() &&
    single.items[0].days === 6.1 &&
    single.longestWait === "testing",
  single,
);
check(
  "summary: one item has its timeline and markers",
  single.segments?.length === 5 && single.prs?.[0].merged && single.deploys?.length === 1,
);
check("summary: no people unless asked", single.people === undefined);

// ---- Wiring ----
check(
  "wiring: card and tool registered, read only",
  CARD_TOOLS.has("get_real_time") && realTimeCards.tools.includes("get_real_time") && !WRITE_TOOLS.has("get_real_time"),
);
const action = STUDIO_ACTIONS.find((entry) => entry.id === "realTime")!;
check("wiring: the studio action runs the pipeline", action?.pipeline === "get_real_time" && action.skill === "backlog");
check(
  "wiring: the feature switch hides the tile",
  actionOn(DEFAULT_FEATURES, action) && !actionOn({ ...DEFAULT_FEATURES, realTime: false }, action),
);
check(
  "text: every language has every card word",
  Object.entries(TIME_TEXT).every(([, text]) =>
    Object.keys(en).every((key) => typeof (text as any)[key] === "string" && (text as any)[key].length),
  ),
);

// ---- The tool against a stand-in Azure DevOps ----
let admin = false;
let daysOffOn = false;
const updatesOf: Record<number, unknown[]> = {
  101: storyUpdates,
  102: [
    update(1, iso(2, 9), { "System.State": "Active", "System.AssignedTo": { displayName: "Bo Chen" } }),
    update(2, iso(3, 9), { "System.State": "Closed" }),
  ],
  103: [update(1, iso(2, 9), { "System.State": "New" })],
};
const fields = (id: number) =>
  ({
    100: { "System.Title": "Checkout", "System.WorkItemType": "Feature", "System.State": "Active" },
    101: {
      "System.Title": "Guest checkout",
      "System.WorkItemType": "User Story",
      "System.State": "Closed",
      "System.AssignedTo": { displayName: "Ana Lima" },
    },
    102: {
      "System.Title": "Saved cards",
      "System.WorkItemType": "User Story",
      "System.State": "Closed",
      "Microsoft.VSTS.Scheduling.OriginalEstimate": 6,
    },
    103: { "System.Title": "Vouchers", "System.WorkItemType": "User Story", "System.State": "New" },
    104: {
      "System.Title": "Build the form",
      "System.WorkItemType": "Task",
      "System.State": "Closed",
      "Microsoft.VSTS.Scheduling.OriginalEstimate": 10,
      "Microsoft.VSTS.Scheduling.CompletedWork": 12,
    },
  })[id] || {};
let analyticsOn = false;
let analyticsCalls = 0;
let updateCalls = 0;
/** The stand-in's updates as Analytics revisions: every revision carries the item's whole state at that moment. */
const revisionsOf = (id: number) => {
  let state: unknown = null;
  let person: unknown = null;
  let blocked: unknown = null;
  let tags: unknown = null;
  return ((updatesOf[id] || []) as any[]).map((entry) => {
    const fields = entry.fields || {};
    if (fields["System.State"]) state = fields["System.State"].newValue;
    if (fields["System.AssignedTo"]) person = fields["System.AssignedTo"].newValue?.displayName ?? null;
    if (fields["Microsoft.VSTS.CMMI.Blocked"]) blocked = fields["Microsoft.VSTS.CMMI.Blocked"].newValue ?? null;
    if (fields["System.Tags"]) tags = fields["System.Tags"].newValue ?? null;
    return {
      WorkItemId: id,
      Revision: entry.rev,
      ChangedDate: fields["System.ChangedDate"]?.newValue,
      State: state,
      Blocked: blocked,
      TagNames: tags,
      AssignedTo: person ? { UserName: person } : null,
    };
  });
};
(globalThis as any).fetch = async (url: string) => {
  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
  if (url.includes("/_odata/")) {
    analyticsCalls++;
    if (!analyticsOn) return json({ message: "Analytics is not enabled" }, 403);
    const ids = (/WorkItemId in \(([\d,]+)\)/.exec(decodeURIComponent(url))?.[1] || "").split(",").map(Number);
    return json({ value: ids.flatMap(revisionsOf) });
  }
  if (new URL(url).searchParams.get("$expand") === "relations" && new URL(url).searchParams.has("ids")) {
    const ids = (new URL(url).searchParams.get("ids") || "").split(",").map(Number);
    return json({
      value: ids.map((id) => ({
        id,
        fields: fields(id),
        relations: artifactLinks((updatesOf[id] || []) as any).map((link) => ({ rel: "ArtifactLink", url: link })),
      })),
    });
  }
  if (url.includes("/updates")) updateCalls++;
  if (url.includes("permissionevaluationbatch")) return json({ evaluations: [{ value: admin }] });
  if (url.includes("/teams?")) return json({ value: [{ id: "t1", name: "Shop Team" }] });
  if (url.includes("/teamdaysoff"))
    return json({ daysOff: daysOffOn ? [{ start: "2026-11-02T00:00:00Z", end: "2026-11-02T00:00:00Z" }] : [] });
  if (url.includes("teamsettings/iterations?"))
    return json({
      value: [
        {
          id: "s0",
          name: "Sprint 0",
          path: "Shop\\Sprint 0",
          attributes: { startDate: "2026-10-01T00:00:00Z", finishDate: "2026-10-14T00:00:00Z" },
        },
        {
          id: "s1",
          name: "Sprint 1",
          path: "Shop\\Sprint 1",
          attributes: { startDate: "2026-11-02T00:00:00Z", finishDate: "2026-11-13T00:00:00Z" },
        },
      ],
    });
  if (url.includes("teamsettings")) return json({ workingDays: ["monday", "tuesday", "wednesday", "thursday", "friday"] });
  if (url.includes("backlogconfiguration")) return json({});
  if (url.includes("workitemtypes"))
    return json({
      value: ["Feature", "User Story", "Task"].map((name) => ({
        name,
        states: [
          { name: "New", category: "Proposed" },
          { name: "Active", category: "InProgress" },
          { name: "Resolved", category: "Resolved" },
          { name: "Closed", category: "Completed" },
        ],
      })),
    });
  if (url.includes("/_apis/wit/wiql"))
    return json({ workItemRelations: [100, 101, 102, 103, 104].map((id) => ({ source: { id: 100 }, target: { id } })) });
  if (url.includes("git/pullrequests/7"))
    return json({ pullRequestId: 7, status: "completed", creationDate: iso(4, 13), closedDate: new Date(at(5, 11)).toISOString() });
  if (url.includes("build/builds/9")) return json({ id: 9, result: "succeeded", finishTime: iso(5, 15) });
  const updates = /workitems\/(\d+)\/updates/.exec(url);
  if (updates) return json({ value: updatesOf[Number(updates[1])] || [] });
  const one = /workitems\/(\d+)\?/.exec(url);
  if (one) return json({ id: Number(one[1]), fields: fields(Number(one[1])) });
  if (url.includes("/_apis/wit/workitems")) {
    const ids = (new URL(url).searchParams.get("ids") || "").split(",").map(Number);
    return json({ value: ids.map((id) => ({ id, fields: { "System.Id": id, ...fields(id) } })) });
  }
  return json({ message: `unexpected ${url}` }, 404);
};

(async () => {
  const ctx: any = {
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" },
    instructions: { general: "", perType: {} },
    userName: "Ayşe",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: {},
  };
  const feature = JSON.parse(await executeTool(ctx, "get_real_time", { id: 100 }));
  if (feature.error) console.log("tool error:", feature.error);
  check(
    "tool: a Feature is measured through its stories",
    feature.items?.map((item: any) => item.id).join() === "101,102,103",
    feature.items,
  );
  check(
    "tool: pull request and build shape the phases",
    feature.items?.[0]?.phases.review === 6 && feature.items[0].phases.deploy === 4,
    feature.items?.[0],
  );
  check("tool: estimate and completed work from every item below", feature.estimate === 16 && feature.completed === 12, [
    feature.estimate,
    feature.completed,
  ]);
  check("tool: not started is counted", feature.notStarted === 1);
  check("tool: people hidden from non-administrators", feature.people === undefined && feature.peopleHidden === true, feature);
  check(
    "tool: no assignee per item for non-administrators",
    feature.items?.every((item: any) => item.assignee === undefined),
    feature.items,
  );
  check("tool: one-day story", feature.items?.[1]?.phases.working === 8);
  const longer = JSON.parse(
    await executeTool({ ...ctx, features: { ...DEFAULT_FEATURES, workStart: 8, workEnd: 18 } }, "get_real_time", { id: 102 }),
  );
  check(
    "tool: the working day an administrator set counts (8:00 to 18:00)",
    longer.items?.[0]?.phases.working === 10 && longer.calendar.startHour === 8 && longer.calendar.endHour === 18,
    longer.items?.[0],
  );
  daysOffOn = true;
  const holiday = JSON.parse(await executeTool(ctx, "get_real_time", { id: 102 }));
  daysOffOn = false;
  check(
    "tool: a team day off in the sprint is not counted",
    holiday.calendar.daysOff?.join() === "2026-11-02" && !holiday.items?.[0]?.phases.working,
    holiday,
  );
  // Analytics answers every history in one query; the result is the same as reading each item's updates.
  resetAnalyticsState();
  analyticsOn = true;
  analyticsCalls = 0;
  updateCalls = 0;
  const viaAnalytics = JSON.parse(await executeTool(ctx, "get_real_time", { id: 100 }));
  analyticsOn = false;
  resetAnalyticsState();
  check("analytics: one query and no per-item updates", analyticsCalls === 1 && updateCalls === 0, { analyticsCalls, updateCalls });
  check(
    "analytics: same phases, totals and markers as the item-by-item read",
    JSON.stringify(viaAnalytics.items?.map((item: any) => [item.id, item.phases, item.finished])) ===
      JSON.stringify(feature.items?.map((item: any) => [item.id, item.phases, item.finished])) && viaAnalytics.total === feature.total,
    { analytics: viaAnalytics.items, rest: feature.items },
  );
  const tab = renderToStaticMarkup(React.createElement(FeaturesTab, { features: DEFAULT_FEATURES, onChange: () => undefined }));
  check(
    "settings: the working day sits under the Real time switch, end after start",
    tab.includes("Working day") &&
      tab.includes('aria-label="Working day starts"') &&
      !/Working day ends[^]*?value="9"/.test(tab.split("Working day ends")[1]?.split("</select>")[0] || ""),
  );
  check(
    "hours: settings keep a working day that makes sense",
    workHours({ workStart: 7, workEnd: 15 }).workEnd === 15 &&
      workHours({ workStart: 17, workEnd: 9 }).workStart === 9 &&
      workHours({ workStart: "x" }).workEnd === 17 &&
      normalizeFeatures({ workStart: 6, workEnd: 14 }).workStart === 6,
  );

  const own = JSON.parse(await executeTool({ ...ctx, userName: "Ana Lima" }, "get_real_time", { id: 100 }));
  check(
    "tool: a person sees only their own row",
    own.people?.map((person: any) => person.name).join() === "Ana Lima" && own.peopleHidden === true,
    own.people,
  );
  check(
    "tool: a person sees their own name on items, nobody else's",
    own.items?.some((item: any) => item.assignee === "Ana Lima") &&
      own.items.every((item: any) => item.assignee === undefined || item.assignee === "Ana Lima"),
    own.items,
  );

  admin = true;
  const asAdmin = JSON.parse(await executeTool(ctx, "get_real_time", { id: 100 }));
  check(
    "tool: administrators see per person",
    asAdmin.people?.map((person: any) => person.name).join() === "Ana Lima,Bo Chen" && !asAdmin.peopleHidden,
    asAdmin.people,
  );
  check(
    "tool: administrators see who each item is assigned to",
    asAdmin.items?.some((item: any) => item.assignee),
    asAdmin.items,
  );

  const story = JSON.parse(await executeTool(ctx, "get_real_time", { id: 101 }));
  check("tool: a story is measured itself, with its timeline", story.items?.length === 1 && story.segments?.length === 5, story);

  const off = JSON.parse(await executeTool({ ...ctx, features: { ...DEFAULT_FEATURES, realTime: false } }, "get_real_time", { id: 101 }));
  check("tool: refuses when turned off", /turned off/.test(String(off.error || "")), off);

  const html = renderToStaticMarkup(React.createElement(RealTimeCard, { data: asAdmin }));
  check(
    "card: totals, bar, items and people",
    /Real time of #100/.test(html) && /rtime-bar/.test(html) && /Guest checkout/.test(html) && /By person/.test(html),
    html.slice(0, 400),
  );
  const storyHtml = renderToStaticMarkup(React.createElement(RealTimeCard, { data: story }));
  check(
    "card: one item shows its timeline and markers",
    /Timeline/.test(storyHtml) && /Pull request !7/.test(storyHtml) && /Build finished/.test(storyHtml),
  );

  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.stdout.write("", () => process.exit(failures ? 1 : 0));
})();
