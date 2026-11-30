import { executeTool } from "../../src/assistant/agent";
import { plannedPi } from "../../src/features/safe/definitions";
import {
  dependencyHealth,
  exposure,
  findPis,
  pickPi,
  piSprints,
  piVerdict,
  predictability,
  roamOf,
  scale5,
  sprintIndex,
  teamOf,
  validIterationName,
  wsjf,
} from "../../src/features/safe/safe";

(globalThis as any).window = globalThis;
(globalThis as any).DOMParser = class {
  parseFromString(value: string) {
    return { body: { textContent: value.replace(/<[^>]+>/g, " ") } };
  }
};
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
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 700));
  }
}
const addDays = (day: string, count: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

(async () => {
  // ---------- Pure ----------
  const node = (path: string, depth: number, childCount: number, start?: string, finish?: string) => ({
    path,
    name: path.split("\\").pop()!,
    depth,
    childCount,
    start,
    finish,
  });
  const nodes = [
    node("Shop", 0, 4),
    node("Shop\\Sprint 0", 1, 0, "2026-01-05", "2026-01-16"),
    node("Shop\\PI 26.3", 1, 2, "2026-06-01", "2026-07-10"),
    node("Shop\\PI 26.3\\S1", 2, 0, "2026-06-01", "2026-06-12"),
    node("Shop\\PI 26.3\\S2", 2, 0, "2026-06-15", "2026-07-10"),
    node("Shop\\PI 26.4", 1, 2),
    node("Shop\\PI 26.4\\S2", 2, 0, "2026-07-27", "2026-08-07"),
    node("Shop\\PI 26.4\\S1", 2, 0, "2026-07-13", "2026-07-24"),
    node("Shop\\Release 1", 1, 1),
    node("Shop\\Release 1\\PI 1", 2, 1),
    node("Shop\\Release 1\\PI 1\\A", 3, 0, "2025-01-06", "2025-01-17"),
  ];
  const pis = findPis(nodes);
  check(
    "PIs: parents of dated sprints, not the root or a release",
    pis.map((pi) => pi.name).join() === "PI 1,PI 26.3,PI 26.4",
    pis.map((pi) => pi.name),
  );
  const pi264 = pis.find((pi) => pi.name === "PI 26.4")!;
  check(
    "PI dates come from its sprints when it has none",
    pi264.start === "2026-07-13" && pi264.finish === "2026-08-07" && pi264.sprints.map((sprint) => sprint.name).join() === "S1,S2",
  );
  check(
    "pick: current, next, previous, by name and path",
    pickPi(pis, undefined, "2026-07-20")?.name === "PI 26.4" &&
      pickPi(pis, "next", "2026-06-20")?.name === "PI 26.4" &&
      pickPi(pis, "previous", "2026-07-20")?.name === "PI 26.3" &&
      pickPi(pis, "pi 26.3", "2026-07-20")?.name === "PI 26.3" &&
      pickPi(pis, "Shop\\Release 1\\PI 1", "2026-07-20")?.name === "PI 1" &&
      pickPi(pis, "26.4", "2026-07-20")?.name === "PI 26.4" &&
      pickPi(pis, "nope", "2026-07-20") === undefined,
  );
  check("pick: between PIs, the next one is current", pickPi(pis, "current", "2026-07-11")?.name === "PI 26.4");
  check(
    "sprint index",
    sprintIndex(pi264, "shop\\pi 26.4\\s2") === 1 &&
      sprintIndex(pi264, "Shop\\PI 26.4\\S1\\Day 1") === 0 &&
      sprintIndex(pi264, "Shop\\PI 26.4") === -1 &&
      sprintIndex(pi264, "Shop\\PI 26.4\\S10") === -1,
  );
  const teams = [
    { name: "Web", areas: [{ value: "Shop\\Web", includeChildren: true }] },
    { name: "Checkout", areas: [{ value: "Shop\\Web\\Checkout", includeChildren: true }] },
    { name: "Ops", areas: [{ value: "Shop\\Ops", includeChildren: false }] },
  ];
  check(
    "team of an area: the most specific wins",
    teamOf("Shop\\Web\\Checkout\\Cards", teams) === "Checkout" &&
      teamOf("Shop\\Web\\Search", teams) === "Web" &&
      teamOf("Shop\\Ops", teams) === "Ops" &&
      teamOf("Shop\\Ops\\Infra", teams) === undefined,
  );
  check(
    "dependency health",
    [
      dependencyHealth(0, 1, false),
      dependencyHealth(1, 1, false),
      dependencyHealth(2, 1, false),
      dependencyHealth(-1, 1, false),
      dependencyHealth(1, -1, false),
      dependencyHealth(3, 0, true),
    ].join() === "healthy,atRisk,critical,critical,atRisk,done",
  );
  check(
    "WSJF score",
    wsjf({ businessValue: 8, timeCriticality: 5, riskReduction: 3, jobSize: 8 }, true).score === 2 &&
      wsjf({ businessValue: 13, timeCriticality: 8, jobSize: 5 }, false).score === 4.2,
  );
  check(
    "WSJF missing values",
    wsjf({ businessValue: 8, timeCriticality: 5, jobSize: 0 }, false).missing.join() === "jobSize" &&
      wsjf({ businessValue: 8, jobSize: 3 }, true).missing.join() === "timeCriticality,riskReduction" &&
      wsjf({}, false).score === undefined,
  );
  const scored = predictability([
    { committed: true, planned: 10, actual: 8 },
    { committed: true, planned: 5, actual: 4 },
    { committed: false, planned: 3, actual: 3 },
  ]);
  check(
    "predictability: actual of all against planned of committed",
    scored.planned === 15 && scored.actual === 15 && scored.percent === 100 && scored.scored,
  );
  check("predictability: not scored without actual values", predictability([{ committed: true, planned: 10 }]).percent === undefined);
  check(
    "ROAM from a field or tags",
    roamOf("O - Owned", "") === "owned" &&
      roamOf(undefined, "frontend; ROAM: Accepted") === "accepted" &&
      roamOf("", "Mitigated") === "mitigated" &&
      roamOf("Resolved", "Owned") === "resolved" &&
      roamOf(undefined, "Unowned; risk") === undefined,
  );
  check(
    "1 to 5 scales",
    [
      scale5("2 - High"),
      scale5("High"),
      scale5("Very low"),
      scale5(3),
      scale5(60),
      scale5(0.35),
      scale5("abc"),
      scale5(0),
      scale5(250),
      scale5("1 - Critical"),
    ].join() === "4,4,1,3,3,2,,,,5",
  );
  check(
    "exposure",
    exposure(3, 4).level === "high" &&
      exposure(2, 3).level === "medium" &&
      exposure(1, 4).level === "low" &&
      exposure(undefined, 3).level === undefined,
  );
  const base = {
    today: "2026-07-20",
    start: "2026-07-01",
    finish: "2026-09-08",
    scopeDone: 20,
    scopeTotal: 80,
    criticalDependencies: 0,
    highRisks: 0,
    unroamedRisks: 0,
    committedObjectives: 0,
    committedDone: 0,
  };
  check("verdict: clearly late is off track", piVerdict({ ...base, forecastDaysLate: 14 }).level === "offTrack");
  check("verdict: a little late is at risk", piVerdict({ ...base, forecastDaysLate: 3 }).level === "atRisk");
  const onTime = piVerdict({ ...base, forecastDaysLate: -4 });
  check(
    "verdict: on time is on track",
    onTime.level === "onTrack" && onTime.reasons[0].key === "onTimeForecast" && onTime.elapsed === 0.28,
    onTime,
  );
  check(
    "verdict: critical dependencies or high risks make it at risk",
    piVerdict({ ...base, forecastDaysLate: -4, criticalDependencies: 2 }).level === "atRisk" &&
      piVerdict({ ...base, forecastDaysLate: -4, highRisks: 1 }).level === "atRisk",
  );
  check("verdict: unROAMed risks are only mentioned", piVerdict({ ...base, forecastDaysLate: -4, unroamedRisks: 3 }).level === "onTrack");
  check(
    "verdict: objectives behind halfway",
    piVerdict({ ...base, today: "2026-08-15", forecastDaysLate: -2, committedObjectives: 4, committedDone: 0 }).reasons.some(
      (reason) => reason.key === "objectivesBehind",
    ),
  );
  check(
    "verdict: not started and finished",
    piVerdict({ ...base, today: "2026-06-20" }).reasons[0].key === "notStarted" &&
      piVerdict({ ...base, scopeDone: 80 }).reasons[0].key === "finished",
  );
  check("verdict: no forecast after a quarter is at risk", piVerdict({ ...base, today: "2026-07-30" }).reasons[0].key === "noProgress");
  const plan = piSprints("PI 27.1", "2026-11-09", 4, 2, true);
  check(
    "PI sprints: back to back, Friday ends, IP last",
    plan.map((sprint) => `${sprint.name}:${sprint.start}:${sprint.finish}`).join("|") ===
      "PI 27.1 Sprint 1:2026-11-09:2026-11-20|PI 27.1 Sprint 2:2026-11-23:2026-12-04|PI 27.1 Sprint 3:2026-12-07:2026-12-18|PI 27.1 Sprint 4:2026-12-21:2027-01-01|PI 27.1 IP:2027-01-04:2027-01-15",
    plan,
  );
  check(
    "iteration names",
    validIterationName("PI 27.1") && !validIterationName("PI/27") && !validIterationName(" PI") && !validIterationName("a#b"),
  );
  let threw = 0;
  for (const args of [
    { name: "PI:1", startDate: "2026-11-09" },
    { name: "PI 1", startDate: "11/09/2026" },
    { name: "PI 1", startDate: "2026-11-09", sprints: 13 },
    { name: "PI 1", startDate: "2026-11-09", sprintWeeks: 5 },
  ]) {
    try {
      plannedPi(args);
    } catch {
      threw++;
    }
  }
  check(
    "create_pi input is checked",
    threw === 4 &&
      plannedPi({ name: "PI 1", startDate: "2026-11-09", ipSprint: false, sprints: 2, sprintWeeks: 3 }).finish === "2026-12-18",
  );

  // ---------- Tools against a fake Azure DevOps ----------
  const piStart = addDays(today, -21);
  const sprintPath = (index: number) => `Shop\\PI 26.4\\Sprint ${index + 1}`;
  const sprintDates = Array.from({ length: 5 }, (_, index) => ({
    start: addDays(piStart, index * 14),
    finish: addDays(piStart, index * 14 + 11),
  }));
  const tree = {
    name: "Shop",
    path: "\\Shop\\Iteration",
    children: [
      {
        name: "Sprint 0",
        path: "\\Shop\\Iteration\\Sprint 0",
        attributes: { startDate: `${addDays(piStart, -60)}T00:00:00Z`, finishDate: `${addDays(piStart, -49)}T00:00:00Z` },
      },
      {
        name: "Sprint -1",
        path: "\\Shop\\Iteration\\Sprint -1",
        attributes: { startDate: `${addDays(piStart, -46)}T00:00:00Z`, finishDate: `${addDays(piStart, -35)}T00:00:00Z` },
      },
      {
        name: "PI 26.4",
        path: "\\Shop\\Iteration\\PI 26.4",
        attributes: { startDate: `${piStart}T00:00:00Z`, finishDate: `${sprintDates[4].finish}T00:00:00Z` },
        children: sprintDates.map((dates, index) => ({
          name: `Sprint ${index + 1}`,
          path: `\\Shop\\Iteration\\PI 26.4\\Sprint ${index + 1}`,
          attributes: { startDate: `${dates.start}T00:00:00Z`, finishDate: `${dates.finish}T00:00:00Z` },
        })),
      },
    ],
  };
  const teamIterations: Record<string, { id: string; name: string; path: string; attributes: Record<string, string> }[]> = {
    t1: [
      {
        id: "old1",
        name: "Sprint 0",
        path: "Shop\\Sprint 0",
        attributes: {
          startDate: `${addDays(piStart, -60)}T00:00:00Z`,
          finishDate: `${addDays(piStart, -49)}T00:00:00Z`,
          timeFrame: "past",
        },
      },
      {
        id: "old2",
        name: "Sprint -1",
        path: "Shop\\Sprint -1",
        attributes: {
          startDate: `${addDays(piStart, -46)}T00:00:00Z`,
          finishDate: `${addDays(piStart, -35)}T00:00:00Z`,
          timeFrame: "past",
        },
      },
      ...sprintDates.map((dates, index) => ({
        id: `s${index + 1}`,
        name: `Sprint ${index + 1}`,
        path: sprintPath(index),
        attributes: { startDate: `${dates.start}T00:00:00Z`, finishDate: `${dates.finish}T00:00:00Z` },
      })),
    ],
    t2: sprintDates.map((dates, index) => ({
      id: `s${index + 1}`,
      name: `Sprint ${index + 1}`,
      path: sprintPath(index),
      attributes: { startDate: `${dates.start}T00:00:00Z`, finishDate: `${dates.finish}T00:00:00Z` },
    })),
    t3: [{ id: "old1", name: "Sprint 0", path: "Shop\\Sprint 0", attributes: {} }],
  };
  const areaOf: Record<string, string> = { t1: "Shop\\Web", t2: "Shop\\Payments", t3: "Shop\\Mobile" };
  type Item = Record<string, unknown> & { id: number; closed?: string };
  const item = (
    id: number,
    type: string,
    title: string,
    area: string,
    iteration: string,
    state: string,
    extra: Record<string, unknown> = {},
    closed?: string,
  ): Item => ({
    id,
    closed,
    "System.Id": id,
    "System.WorkItemType": type,
    "System.Title": title,
    "System.AreaPath": `Shop\\${area}`,
    "System.IterationPath": iteration,
    "System.State": state,
    "System.Tags": "",
    ...extra,
  });
  const PI = "Shop\\PI 26.4";
  const items: Item[] = [
    item(100, "Feature", "Saved cards", "Web", sprintPath(0), "Active", {
      "Microsoft.VSTS.Common.BusinessValue": 8,
      "Microsoft.VSTS.Common.TimeCriticality": 5,
      "Microsoft.VSTS.Scheduling.Effort": 13,
    }),
    item(101, "Feature", "One-click checkout", "Web", PI, "Active", {
      "Microsoft.VSTS.Common.BusinessValue": 13,
      "Microsoft.VSTS.Common.TimeCriticality": 8,
      "Microsoft.VSTS.Scheduling.Effort": 5,
    }),
    item(102, "Feature", "Card vault API", "Payments", PI, "New", {
      "Microsoft.VSTS.Common.BusinessValue": 5,
      "Microsoft.VSTS.Common.TimeCriticality": 3,
    }),
    item(103, "Feature", "Token service", "Payments", sprintPath(1), "Closed", {}, addDays(piStart, 12)),
    item(600, "Epic", "Wallets", "Web", "Shop", "New", {
      "Microsoft.VSTS.Common.BusinessValue": 20,
      "Microsoft.VSTS.Common.TimeCriticality": 13,
      "Microsoft.VSTS.Scheduling.Effort": 20,
    }),
    item(
      200,
      "User Story",
      "Store a card",
      "Web",
      sprintPath(0),
      "Closed",
      { "Microsoft.VSTS.Scheduling.StoryPoints": 3 },
      addDays(piStart, 7),
    ),
    item(201, "User Story", "Pick a card", "Web", sprintPath(1), "Active", { "Microsoft.VSTS.Scheduling.StoryPoints": 5 }),
    item(202, "User Story", "Pay in one click", "Web", sprintPath(2), "New", { "Microsoft.VSTS.Scheduling.StoryPoints": 8 }),
    item(
      204,
      "User Story",
      "Issue tokens",
      "Payments",
      sprintPath(1),
      "Closed",
      { "Microsoft.VSTS.Scheduling.StoryPoints": 2 },
      addDays(piStart, 12),
    ),
    item(205, "User Story", "Old story", "Web", "Shop\\Sprint 0", "Closed", { "Microsoft.VSTS.Scheduling.StoryPoints": 6 }),
    item(206, "User Story", "Older story", "Web", "Shop\\Sprint -1", "Closed", { "Microsoft.VSTS.Scheduling.StoryPoints": 4 }),
    item(300, "Feature", "Fraud checks", "Payments", "Shop\\Sprint 0", "New"),
    item(400, "Feature", "Objective: saved cards live", "Web", PI, "Closed", {
      "System.Tags": "PI Objective",
      "Microsoft.VSTS.Common.BusinessValue": 8,
      "Custom.ActualValue": 7,
    }),
    item(401, "Feature", "Objective: wallets pilot", "Web", PI, "Active", {
      "System.Tags": "PI Objective; Uncommitted",
      "Microsoft.VSTS.Common.BusinessValue": 3,
      "Custom.ActualValue": 3,
    }),
    item(402, "Feature", "Objective: token service", "Payments", PI, "Active", {
      "System.Tags": "PI Objective",
      "Microsoft.VSTS.Common.BusinessValue": 10,
    }),
    item(500, "Risk", "Vault vendor late", "Payments", PI, "Active", {
      "System.Tags": "ROAM: Owned",
      "Microsoft.VSTS.CMMI.Probability": 60,
      "Microsoft.VSTS.Common.Severity": "2 - High",
    }),
    item(501, "Risk", "PCI audit", "Web", PI, "Active", { "Microsoft.VSTS.Common.Priority": 1, "Microsoft.VSTS.CMMI.Probability": "Low" }),
    item(502, "Risk", "Old risk", "Web", PI, "Closed"),
  ];
  // Objectives 400-402 are features too; keep them off the board by giving the board only Feature work without the tag.
  const parent: Record<number, number> = { 200: 100, 201: 101, 202: 101, 204: 103 };
  const deps: [number, number][] = [
    [102, 101],
    [100, 101],
    [103, 100],
    [101, 300],
  ];
  const fieldList = [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
    "System.AreaPath",
    "System.IterationPath",
    "System.Tags",
    "System.AssignedTo",
    "Microsoft.VSTS.Common.BusinessValue",
    "Microsoft.VSTS.Common.TimeCriticality",
    "Microsoft.VSTS.Scheduling.Effort",
    "Microsoft.VSTS.Scheduling.StoryPoints",
    "Microsoft.VSTS.CMMI.Probability",
    "Microsoft.VSTS.Common.Severity",
    "Microsoft.VSTS.Common.Priority",
    "Custom.ActualValue",
    "Microsoft.VSTS.Common.ClosedDate",
    "System.ChangedDate",
  ].map((referenceName) => ({
    referenceName,
    name: referenceName
      .split(".")
      .pop()!
      .replace(/([a-z])([A-Z])/g, "$1 $2"),
    type: /Value|Criticality|Effort|Points|Priority/.test(referenceName) ? "double" : "string",
  }));
  const states = [
    { name: "New", category: "Proposed" },
    { name: "Active", category: "InProgress" },
    { name: "Closed", category: "Completed" },
    { name: "Removed", category: "Removed" },
  ];
  const stateAt = (entry: Item, asOf?: string) =>
    asOf && entry.closed && entry.closed > asOf.slice(0, 10) ? "Active" : entry["System.State"];
  const list = (text: string) => [...text.matchAll(/'((?:[^']|'')*)'/g)].map((match) => match[1].replace(/''/g, "'").toLowerCase());
  const matches = (entry: Item, query: string) => {
    const q = query.replace(/\s+ASOF\s+'[^']*'\s*$/i, "");
    const types = /\[System\.WorkItemType\] IN \(([^)]*)\)/.exec(q);
    const tag = /\[System\.Tags\] CONTAINS '([^']*)'/.exec(q);
    const typeOk = types ? list(types[1]).includes(String(entry["System.WorkItemType"]).toLowerCase()) : true;
    const tagOk = tag
      ? String(entry["System.Tags"])
          .toLowerCase()
          .split(";")
          .map((part) => part.trim())
          .includes(tag[1].toLowerCase())
      : true;
    if (types && tag && /OR \[System\.Tags\]/.test(q) ? !(typeOk || tagOk) : !(typeOk && tagOk)) return false;
    const under = /\[System\.IterationPath\] UNDER '([^']*)'/.exec(q);
    const path = String(entry["System.IterationPath"]).toLowerCase();
    if (under && !(path === under[1].toLowerCase() || path.startsWith(`${under[1].toLowerCase()}\\`))) return false;
    const inPaths = /\[System\.IterationPath\] IN \(([^)]*)\)/.exec(q);
    if (inPaths && !list(inPaths[1]).includes(path)) return false;
    const stateIn = /\[System\.State\] IN \(([^)]*)\)/.exec(q);
    if (stateIn && !list(stateIn[1]).includes(String(entry["System.State"]).toLowerCase())) return false;
    const stateNot = /\[System\.State\] NOT IN \(([^)]*)\)/.exec(q);
    if (stateNot && list(stateNot[1]).includes(String(entry["System.State"]).toLowerCase())) return false;
    const areas = [...q.matchAll(/\[System\.AreaPath\] (UNDER|=) '([^']*)'/g)];
    if (areas.length) {
      const area = String(entry["System.AreaPath"]).toLowerCase();
      if (
        !areas.some((match) => area === match[2].toLowerCase() || (match[1] === "UNDER" && area.startsWith(`${match[2].toLowerCase()}\\`)))
      )
        return false;
    }
    return true;
  };
  const posts: { url: string; body: any }[] = [];
  let created = 0;
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
    const decoded = decodeURIComponent(url);
    if (init.method === "POST" && url.includes("classificationnodes/Iterations")) {
      const body = JSON.parse(String(init.body));
      posts.push({ url: decoded, body });
      const identifier = `new-${++created}`;
      let parent: any = tree;
      const under = /classificationnodes\/Iterations\/([^?]+)/.exec(decoded)?.[1];
      for (const name of under ? under.split("/") : []) parent = parent?.children?.find((child: any) => child.name === name);
      if (parent) (parent.children = parent.children || []).push({ identifier, name: body.name, attributes: body.attributes });
      return json({ identifier, name: body.name });
    }
    if (init.method === "POST" && url.includes("/work/teamsettings/iterations")) {
      posts.push({ url: decoded, body: JSON.parse(String(init.body)) });
      return json({});
    }
    if (url.includes("classificationnodes/Iterations")) {
      // A single node is looked up by its path, like Azure DevOps; the bare collection returns the whole tree.
      const at = /classificationnodes\/Iterations\/([^?]+)/.exec(decoded)?.[1];
      if (!at) return json(tree);
      let node: any = tree;
      for (const name of at.split("/")) node = node?.children?.find((child: any) => child.name === name);
      return node ? json({ identifier: node.identifier || node.name, ...node }) : json({ message: "VS402485: not found" }, 404);
    }
    if (url.includes("/teams?"))
      return json({
        value: [
          { id: "t1", name: "Web" },
          { id: "t2", name: "Payments" },
          { id: "t3", name: "Mobile" },
        ],
      });
    const team = /\/p1\/(t\d)\/_apis\//.exec(url)?.[1];
    if (team && url.includes("teamfieldvalues"))
      return json({ defaultValue: areaOf[team], values: [{ value: areaOf[team], includeChildren: true }] });
    if (team && url.includes("/capacities"))
      return json({
        teamMembers: [
          { teamMember: { displayName: "A" }, activities: [{ name: "Dev", capacityPerDay: 6 }] },
          { teamMember: { displayName: "B" }, activities: [{ capacityPerDay: 4 }] },
        ],
      });
    if (team && url.includes("teamdaysoff")) return json({ daysOff: [] });
    if (team && url.includes("/work/teamsettings/iterations")) return json({ value: teamIterations[team] });
    if (url.includes("/_apis/wit/fields")) return json({ value: fieldList });
    if (url.includes("/_apis/wit/workitemtypes"))
      return json({ value: ["Epic", "Feature", "User Story", "Task", "Bug", "Risk"].map((name) => ({ name, states })) });
    if (url.includes("/_apis/wit/wiql")) {
      const query = JSON.parse(String(init.body)).query as string;
      if (/FROM WorkItemLinks/i.test(query)) {
        const ids = (pattern: RegExp) => {
          const match = pattern.exec(query);
          return match ? match[1].split(",").map(Number) : [];
        };
        const sources = ids(/\[Source\]\.\[System\.Id\] IN \(([\d,]+)\)/);
        const targets = ids(/\[Target\]\.\[System\.Id\] IN \(([\d,]+)\)/);
        const pairs: [number, number][] = /Hierarchy-Forward/.test(query)
          ? Object.entries(parent).map(([child, of]) => [of, Number(child)])
          : deps;
        const either = /OR \[Target\]/.test(query);
        const found = pairs.filter(([source, target]) =>
          either
            ? sources.includes(source) || targets.includes(target)
            : sources.length
              ? sources.includes(source)
              : targets.includes(target),
        );
        return json({ workItemRelations: found.map(([source, target]) => ({ rel: "x", source: { id: source }, target: { id: target } })) });
      }
      const asOf = /ASOF '([^']*)'/.exec(query)?.[1];
      return json({
        workItems: items
          .filter((entry) => matches({ ...entry, "System.State": stateAt(entry, asOf) }, query))
          .map((entry) => ({ id: entry.id })),
      });
    }
    const batch = /\/_apis\/wit\/workitems\?ids=([\d,]+)/.exec(decoded);
    if (batch) {
      const params = new URL(url).searchParams;
      const wanted = params.get("fields")?.split(",") || [];
      const asOf = params.get("asOf") || undefined;
      return json({
        value: batch[1]
          .split(",")
          .map(Number)
          .map((id) => items.find((entry) => entry.id === id))
          .filter(Boolean)
          .map((entry) => ({
            id: entry!.id,
            rev: 1,
            url: "",
            fields: Object.fromEntries(
              wanted
                .filter((name) => entry![name] !== undefined)
                .map((name) => [name, name === "System.State" ? stateAt(entry!, asOf) : entry![name]]),
            ),
          })),
      });
    }
    return json({ value: [] });
  };
  const ctx: any = {
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" },
    instructions: { general: "", perType: {} },
    userName: "Ayşe",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: { actualValue: "Custom.ActualValue" },
  };
  const run = async (name: string, args: Record<string, unknown>) => JSON.parse(await executeTool(ctx, name, args));

  const board = await run("get_program_board", {});
  if (board.error) console.log("board error:", board.error);
  check(
    "board: current PI and the teams that follow it",
    board.pi?.name === "PI 26.4" &&
      board.teams.join() === "Web,Payments" &&
      board.pi.sprints
        .filter((sprint: any) => sprint.current)
        .map((sprint: any) => sprint.name)
        .join() === "Sprint 2",
    { pi: board.pi?.name, teams: board.teams },
  );
  const feature = (id: number) => board.features.find((entry: any) => entry.id === id);
  check(
    "board: features placed by their own sprint or their stories'",
    feature(100).sprint === 0 &&
      feature(100).plannedBy === "item" &&
      feature(101).sprint === 2 &&
      feature(101).plannedBy === "stories" &&
      feature(102).sprint === -1 &&
      feature(102).plannedBy === "none" &&
      feature(101).team === "Web" &&
      feature(102).team === "Payments" &&
      feature(101).stories.total === 2,
    board.features,
  );
  const health = Object.fromEntries(board.dependencies.map((dep: any) => [`${dep.predecessor}>${dep.successor}`, dep.health]));
  check(
    "board: dependency health",
    health["102>101"] === "critical" && health["100>101"] === "healthy" && health["103>100"] === "done" && health["101>300"] === "atRisk",
    health,
  );
  check(
    "board: critical first, items outside the PI described",
    board.dependencies[0].health === "critical" &&
      board.outside.some((entry: any) => entry.id === 300 && entry.iteration === "Shop\\Sprint 0"),
  );
  check(
    "board: counts",
    board.counts.critical === 1 && board.counts.atRisk === 1 && board.counts.notPlanned === 4 && board.counts.features === 4 + 3,
    board.counts,
  );

  const teamPlan = await run("get_team_plan", { team: "Web" });
  if (teamPlan.error) console.log("team plan error:", teamPlan.error);
  check(
    "team plan: load per sprint in points",
    teamPlan.unit === "points" &&
      teamPlan.sprints
        .slice(0, 3)
        .map((sprint: any) => sprint.load)
        .join() === "3,5,8" &&
      teamPlan.sprints[0].done === 3,
    teamPlan.sprints,
  );
  check(
    "team plan: velocity from the last sprints before the PI",
    teamPlan.velocity === 5 && teamPlan.velocitySprints.join() === "Sprint 0,Sprint -1",
    { velocity: teamPlan.velocity, sprints: teamPlan.velocitySprints },
  );
  check(
    "team plan: lanes by feature",
    teamPlan.lanes.length === 2 &&
      teamPlan.lanes[0].id === 100 &&
      teamPlan.lanes[1].cells[1].join() === "201" &&
      teamPlan.lanes[1].cells[2].join() === "202",
    teamPlan.lanes,
  );
  let weekdays = 0;
  for (let day = sprintDates[0].start; day <= sprintDates[0].finish; day = addDays(day, 1))
    if (![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay())) weekdays++;
  check(
    "team plan: capacity from Azure Boards",
    teamPlan.sprints[0].capacityHours === 10 * weekdays,
    teamPlan.sprints.map((sprint: any) => sprint.capacityHours),
  );

  const ranking = await run("get_wsjf", { types: ["Epic", "Feature"] });
  if (ranking.error) console.log("wsjf error:", ranking.error);
  const order = ranking.items.map((entry: any) => entry.id);
  check(
    "WSJF: ranked by score, missing values last",
    order.slice(0, 3).join() === "101,600,100" &&
      ranking.items[0].score === 4.2 &&
      ranking.items.find((entry: any) => entry.id === 102).missing.join() === "jobSize",
    ranking.items.map((entry: any) => [entry.id, entry.score, entry.missing]),
  );
  check(
    "WSJF: finished items left out, fields named",
    !order.includes(103) &&
      ranking.fields.businessValue === "Business Value" &&
      ranking.riskReductionTracked === false &&
      /risk reduction/.test(ranking.note),
    ranking.fields,
  );

  const goals = await run("get_pi_objectives", {});
  if (goals.error) console.log("objectives error:", goals.error);
  const web = goals.teams.find((team: any) => team.name === "Web");
  check(
    "objectives: per team with committed and uncommitted",
    goals.count === 3 && web.objectives.length === 2 && web.objectives.find((entry: any) => entry.id === 401).committed === false,
    goals.teams,
  );
  check(
    "objectives: predictability per team and train",
    web.predictability === 125 &&
      goals.train.planned === 18 &&
      goals.train.actual === 10 &&
      goals.train.predictability === 56 &&
      goals.train.final === false,
    { web: web.predictability, train: goals.train },
  );

  const riskBoard = await run("get_risks", {});
  if (riskBoard.error) console.log("risks error:", riskBoard.error);
  const risk = (id: number) => riskBoard.risks.find((entry: any) => entry.id === id);
  check(
    "risks: ROAM from tags, closed ones resolved",
    risk(500).roam === "owned" && risk(501).roam === undefined && risk(502).roam === "resolved" && riskBoard.counts.notRoamed === 1,
    riskBoard.counts,
  );
  check(
    "risks: probability and impact from percent, severity, and priority",
    risk(500).probability === 3 &&
      risk(500).impact === 4 &&
      risk(500).level === "high" &&
      risk(501).probability === 2 &&
      risk(501).impact === 5 &&
      risk(501).level === "medium",
    [risk(500), risk(501)],
  );
  check(
    "risks: exposure matrix counts open risks",
    riskBoard.matrix[3][2] === 1 &&
      riskBoard.matrix[4][1] === 1 &&
      riskBoard.matrix.flat().reduce((sum: number, value: number) => sum + value, 0) === 2,
  );
  check("risks: sorted by exposure", riskBoard.risks[0].id === 500);

  const status = await run("get_pi_status", {});
  if (status.error) console.log("status error:", status.error);
  check(
    "PI status: scope from the PI's stories",
    status.scope.total === 18 && status.scope.done === 5 && status.unit === "points",
    status.scope,
  );
  check(
    "PI status: burnup history and forecast against the PI end",
    Array.isArray(status.burnup?.points) &&
      status.burnup.points.length > 2 &&
      status.burnup.points[status.burnup.points.length - 1].done === 5,
    status.burnup?.points?.slice(-3),
  );
  check(
    "PI status: dependencies, objectives, and risks",
    status.dependencies.critical === 1 &&
      status.objectives.committed === 2 &&
      status.objectives.committedDone === 1 &&
      status.risks.high === 1 &&
      status.risks.notRoamed === 1,
    { d: status.dependencies, o: status.objectives, r: status.risks },
  );
  check(
    "PI status: a verdict with reasons",
    ["onTrack", "atRisk", "offTrack"].includes(status.verdict.level) &&
      status.verdict.level !== "onTrack" &&
      status.verdict.reasons.some((reason: any) => reason.key === "criticalDependencies") &&
      status.verdict.reasons.some((reason: any) => reason.key === "highRisks"),
    status.verdict,
  );
  check(
    "PI status: a running predictability doesn't count against the PI",
    status.objectives.predictability === 56 &&
      status.objectives.final === false &&
      !status.verdict.reasons.some((reason: any) => reason.key === "lowPredictability"),
  );
  items.find((entry) => entry.id === 402)!["Custom.ActualValue"] = 4;
  const scoredStatus = await run("get_pi_status", {});
  check(
    "PI status: once every committed objective is scored, low predictability counts",
    scoredStatus.objectives.final === true &&
      scoredStatus.verdict.reasons.some((reason: any) => reason.key === "lowPredictability" && reason.percent === 78),
    scoredStatus.objectives,
  );

  const named = await run("get_program_board", { teams: ["Payments"] });
  check(
    "board: named teams limit the work to their areas",
    named.teams.join() === "Payments" && named.features.every((entry: any) => entry.team === "Payments"),
    named.features?.map((entry: any) => entry.id),
  );
  const missingPi = await run("get_program_board", { pi: "PI 99" });
  check("board: an unknown PI lists the PIs", /PI 99' was not found\. PIs: PI 26.4/.test(missingPi.error), missingPi);

  const createdPi = await run("create_pi", {
    name: "PI 27.1",
    startDate: "2026-11-09",
    sprints: 2,
    sprintWeeks: 2,
    ipSprint: true,
    teams: ["Web", "Payments"],
  });
  if (createdPi.error) console.log("create error:", createdPi.error);
  const nodePosts = posts.filter((post) => post.url.includes("classificationnodes"));
  check(
    "create_pi: the PI, then its sprints under it",
    nodePosts.length === 4 &&
      nodePosts[0].body.name === "PI 27.1" &&
      /classificationnodes\/Iterations\?/.test(nodePosts[0].url) &&
      nodePosts.slice(1).every((post) => post.url.includes("classificationnodes/Iterations/PI 27.1?")) &&
      nodePosts[3].body.name === "PI 27.1 IP" &&
      nodePosts[0].body.attributes.finishDate === "2026-12-18",
    nodePosts.map((post) => [post.url.split("_apis/")[1], post.body.name]),
  );
  const teamPosts = posts.filter((post) => post.url.includes("teamsettings"));
  check(
    "create_pi: sprints added to each team",
    teamPosts.length === 6 &&
      teamPosts
        .filter((post) => post.url.includes("/t1/"))
        .map((post) => post.body.id)
        .join() === "new-2,new-3,new-4",
    teamPosts.map((post) => post.url.split("/_apis/")[0].split("/").pop() + ":" + post.body.id),
  );
  check(
    "create_pi: result",
    createdPi.ok &&
      createdPi.sprints.length === 3 &&
      createdPi.pi.path === "Shop\\PI 27.1" &&
      createdPi.sprints[0].path === "Shop\\PI 27.1\\PI 27.1 Sprint 1" &&
      createdPi.teams.join() === "Web,Payments",
    createdPi,
  );

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
