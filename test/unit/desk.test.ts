// Desk: duty lines in agent.md, when a duty is due, the claim that keeps two browsers from running the same duty, the
// prompt a duty asks, scope preparation, and the panel.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseTeammate } from "../../src/features/teammates/spec";
import { CLAIM_MS, cleanDutyRuns, dutyKey, dutyPrompt, isDue, nextDue, parseDuties, parseDuty } from "../../src/features/desk/desk";
import { claimRun, finishRun, loadRuns } from "../../src/features/desk/deskStore";
import { prepareDuty } from "../../src/features/desk/runDuty";
import { deskEntries, DeskPanel } from "../../src/features/desk/deskPanel";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { setLanguage } from "../../src/i18n";

(globalThis as any).document = { documentElement: { lang: "en" }, visibilityState: "visible" };
(globalThis as any).window = globalThis;
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

// ---- Parsing ----
const good = parseDuty("every day | sprint current | Find the stories without acceptance criteria and draft them").duty!;
check(
  "duty: every, scope, task",
  good.every === "day" && good.scope.kind === "sprint" && good.scope.value === "current" && good.task.startsWith("Find the stories"),
);
check(
  "duty: query scope keeps the path",
  parseDuty("every week | query Shared Queries/Open bugs | Find duplicates among them").duty?.scope.value === "Shared Queries/Open bugs",
);
check(
  "duty: wiql must be a SELECT that only reads",
  !!parseDuty("every hour | wiql SELECT [System.Id] FROM WorkItems WHERE [System.State] = 'New' | Tag them").duty &&
    !!parseDuty("every hour | wiql DELETE x | y y y y y y").issue &&
    !!parseDuty("every hour | wiql SELECT * FROM WorkItems; UPDATE x | long enough task").issue,
);
check(
  "duty: a task may itself contain |",
  parseDuty("every day | ids 1, 2 | Compare A | B and say which").duty?.task === "Compare A | B and say which",
);
check(
  "duty: bad lines explain themselves",
  /three parts/.test(parseDuty("every day").issue || "") &&
    /every hour/.test(parseDuty("daily | sprint current | do something useful").issue || "") &&
    /scope/.test(parseDuty("every day | everywhere | do something useful").issue || "") &&
    /sentence/.test(parseDuty("every day | sprint current | x").issue || ""),
);
const many = parseDuties(Array.from({ length: 10 }, (_, i) => `every day | ids ${i + 1} | Do the thing number ${i + 1} properly`));
check(
  "duties: capped at eight with a note, duplicates folded",
  many.duties.length === 8 &&
    many.issues.length === 1 &&
    parseDuties(["every day | ids 1 | Do it well", "every day | ids 1 | Do it well"]).duties.length === 1,
);
check(
  "duty: id is stable for the same line",
  parseDuty("every day | ids 1 | Do it well").duty?.id === parseDuty("every day | ids 1 | Do it well").duty?.id,
);

const known = { tools: new Set(TOOLS.map((tool) => tool.function.name)), writeTools: WRITE_TOOLS, skills: new Set<string>(["backlog"]) };
const parsed = parseTeammate(
  { repository: "r", repositoryId: "r", path: "/.strideai/agents/po/agent.md", commit: "c" },
  "---\nname: PO\nskills: [backlog]\nduties:\n  - every day | sprint current | Draft acceptance criteria for stories that have none\n  - nonsense\n---\nHelp the PO.",
  known,
);
check(
  "teammate: duties parsed from agent.md and bad lines reported",
  parsed.teammate?.duties.length === 1 && parsed.issues.some((issue) => /three parts/.test(issue)),
  parsed.issues,
);

// ---- Due ----
const now = Date.parse("2026-11-11T12:00:00Z");
const hourly = parseDuty("every hour | ids 1 | Do it well").duty!;
check("due: never ran", isDue(hourly, undefined, now));
check(
  "due: interval passed since the last start",
  isDue(hourly, { startedAt: "2026-11-11T10:30:00Z", finishedAt: "2026-11-11T10:31:00Z", by: "a" }, now) &&
    !isDue(hourly, { startedAt: "2026-11-11T11:30:00Z", finishedAt: "2026-11-11T11:31:00Z", by: "a" }, now),
);
check(
  "due: a fresh unfinished claim blocks, a stale one doesn't",
  !isDue(hourly, { startedAt: new Date(now - CLAIM_MS / 2).toISOString(), by: "a" }, now) &&
    isDue(hourly, { startedAt: new Date(now - CLAIM_MS - 3600_000).toISOString(), by: "a" }, now),
);
check(
  "due: next time is start plus interval",
  nextDue(hourly, { startedAt: "2026-11-11T11:00:00Z", by: "a" }) === Date.parse("2026-11-11T12:00:00Z"),
);

// ---- Prompt ----
const prompt = dutyPrompt(good, [4312, 4313], "Sprint 42 (Web)");
check(
  "prompt: task first, then the items, review and approval spelled out",
  prompt.startsWith(good.task) && prompt.includes("2 items from Sprint 42 (Web): #4312, #4313") && /approve/.test(prompt),
);

(async () => {
  // ---- Claims in extension data ----
  const key = dutyKey("po", good);
  check(
    "claim: first browser wins, second within the claim window loses",
    (await claimRun("p1", key, "Ada")) && !(await claimRun("p1", key, "Bob")),
  );
  await finishRun("p1", key, { items: 3, conversationId: "c1" });
  const runs = await loadRuns("p1");
  check(
    "claim: finish records items and the conversation",
    runs[key]?.items === 3 && runs[key].conversationId === "c1" && !!runs[key].finishedAt && runs[key].by === "Ada",
    runs[key],
  );
  check("claim: finished runs can be claimed again", await claimRun("p1", key, "Bob"));

  // ---- Scope preparation against a fetch stand-in ----
  const project = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  (globalThis as any).fetch = async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const path = decodeURIComponent(url.pathname);
    if (/\/projects\/p1\/teams$/.test(path)) return json({ value: [{ id: "t1", name: "Web" }] });
    if (path.endsWith("/work/teamsettings/iterations"))
      return json({ value: [{ id: "i1", name: "Sprint 42", path: "Fabrikam\\Sprint 42", attributes: { timeFrame: "current" } }] });
    if (path.endsWith("/work/teamsettings/teamfieldvalues")) return json({ values: [] });
    if (path.endsWith("/wit/wiql")) {
      const query = String(init?.body || "");
      return json({ workItems: query.includes("IterationPath") ? [{ id: 11 }, { id: 12 }] : query.includes("Nothing") ? [] : [{ id: 5 }] });
    }
    if (/\/wit\/queries$/.test(path))
      return json({
        value: [{ id: "q1", name: "Open bugs", path: "Shared Queries/Open bugs", wiql: "SELECT [System.Id] FROM WorkItems WHERE Bug" }],
      });
    if (path.endsWith("/wit/workitems")) {
      const ids = (url.searchParams.get("ids") || "").split(",").map(Number);
      return json({ value: ids.map((id) => ({ id, rev: 1, url: "", fields: { "System.Title": `Item ${id}` } })) });
    }
    return new Response("{}", { status: 404 });
  };
  const sprint = await prepareDuty(project, good);
  check(
    "prepare: current sprint of the person's team → items and label",
    sprint?.ids.join() === "11,12" && sprint.label === "Sprint 42 (Web)" && sprint.prompt.includes("#11, #12"),
    sprint,
  );
  const query = await prepareDuty(project, parseDuty("every week | query Open bugs | Find duplicates among them").duty!);
  check("prepare: saved query by name", query?.ids.join() === "5" && query.label === "Shared Queries/Open bugs", query);
  const none = await prepareDuty(
    project,
    parseDuty("every hour | wiql SELECT [System.Id] FROM WorkItems WHERE Nothing | Do something with them").duty!,
  );
  check("prepare: an empty scope is undefined, not an error", none === undefined);
  const ids = await prepareDuty(project, parseDuty("every day | ids 7, 8, 7 | Compare them carefully").duty!);
  check("prepare: ids deduplicated", ids?.ids.join() === "7,8");

  // ---- Panel ----
  const teammate = parsed.teammate!;
  const entries = deskEntries([teammate], {
    [dutyKey("po", teammate.duties[0])]: {
      startedAt: "2026-11-11T08:00:00Z",
      finishedAt: "2026-11-11T08:02:00Z",
      by: "Ada",
      items: 4,
      conversationId: "c9",
    },
  });
  const html = renderToStaticMarkup(
    React.createElement(DeskPanel, {
      entries,
      waiting: 2,
      disabled: false,
      initialOpen: true,
      onRun: () => undefined,
      onOpen: () => undefined,
    }),
  );
  check(
    "panel: title, waiting count, teammate, schedule, last run, open result and run now",
    html.includes("Desk") &&
      html.includes("2 results waiting") &&
      html.includes("PO · every day · current sprint") &&
      html.includes("Ada") &&
      html.includes("Open result") &&
      html.includes("Run now"),
    html.slice(0, 400),
  );
  const manual = renderToStaticMarkup(
    React.createElement(DeskPanel, {
      entries,
      waiting: 0,
      disabled: false,
      initialOpen: true,
      onRun: () => undefined,
      onOpen: () => undefined,
      onAuto: () => undefined,
    }),
  );
  const auto = renderToStaticMarkup(
    React.createElement(DeskPanel, {
      entries,
      waiting: 0,
      disabled: false,
      initialOpen: true,
      auto: true,
      onRun: () => undefined,
      onOpen: () => undefined,
      onAuto: () => undefined,
    }),
  );
  check(
    "panel: duties start by themselves only after the person turns it on",
    manual.includes("Run due duties by themselves") &&
      !manual.includes('checked=""') &&
      manual.includes("only run when you select Run now") &&
      auto.includes('checked=""') &&
      auto.includes("Duties run in your browser while"),
    manual.slice(-600),
  );
  check(
    "panel: nothing without duties",
    renderToStaticMarkup(
      React.createElement(DeskPanel, { entries: [], waiting: 0, disabled: false, onRun: () => undefined, onOpen: () => undefined }),
    ) === "",
  );

  const stored = cleanDutyRuns({
    ok: { startedAt: "2026-11-30T10:00:00Z", by: "Ana", items: 2 },
    badError: { startedAt: "2026-11-30T10:00:00Z", by: "Ana", error: { text: "x" } },
    noStart: { by: "Ana" },
    junk: "x",
  });
  check("runs: stored runs a member planted with the wrong types are left out", Object.keys(stored).join() === "ok", stored);
  check("runs: anything but an object reads as no runs", Object.keys(cleanDutyRuns([1, 2])).length === 0);

  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.stdout.write("", () => process.exit(failures ? 1 : 0));
})();
