// Change Impact: link classification, the crawl, the risks, the card; and Watch chats that start with a teammate.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { AgentContext } from "../../src/assistant/toolkit";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { ApiMessage } from "../../src/assistant/chatClient";
import { chooseSkills } from "../../src/assistant/skills";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { CardActionsContext } from "../../src/chat/cards";
import { artifactWebUrl, assessRisks, classifyLink, countByKind, ImpactedItem, impactLevel } from "../../src/features/impact/impact";
import { impactTools } from "../../src/features/impact/toolsImpact";
import { outerAngles } from "../../src/features/impact/impactMap";
import { watchConversation, watchTeammate } from "../../src/features/watch/watchFeed";
import { parseTeammate } from "../../src/features/teammates/spec";
import { setLanguage } from "../../src/i18n";
import { STUDIO_ACTIONS } from "../../src/features/studio/actions";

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

// ---- Links ----
const wi = (rel: string, id: number) => ({ rel, url: `https://dev.azure.com/c/_apis/wit/workItems/${id}` });
check(
  "links: hierarchy and dependency kinds",
  classifyLink(wi("System.LinkTypes.Hierarchy-Forward", 5))?.kind === "child" &&
    classifyLink(wi("System.LinkTypes.Dependency-Forward", 6))?.kind === "successor" &&
    classifyLink(wi("Microsoft.VSTS.Common.TestedBy-Forward", 7))?.kind === "testedBy",
);
const pr = classifyLink({ rel: "ArtifactLink", url: "vstfs:///Git/PullRequestId/p%2Fr%2F42", attributes: { name: "Pull Request" } });
check("links: pull request artifact", pr?.kind === "pullRequest" && pr.artifact?.id === "42");
check(
  "links: commit artifact and unknown rel",
  classifyLink({ rel: "ArtifactLink", url: "vstfs:///Git/Commit/p/r/abcdef1234567890", attributes: { name: "Fixed in Commit" } })?.artifact
    ?.id === "abcdef12" && classifyLink({ rel: "Hyperlink", url: "https://x" }) === undefined,
);

check(
  "links: artifact links become pages a person can open",
  artifactWebUrl("https://dev.azure.com/c", "Web Shop", "vstfs:///Git/PullRequestId/p%2Fr%2F42") ===
    "https://dev.azure.com/c/p/_git/r/pullrequest/42" &&
    artifactWebUrl("https://dev.azure.com/c/", "Web Shop", "vstfs:///Git/Commit/p%2Fr%2Fabcdef12") ===
      "https://dev.azure.com/c/p/_git/r/commit/abcdef12" &&
    artifactWebUrl("https://dev.azure.com/c/", "Web Shop", "vstfs:///Git/Ref/p%2Fr%2FGBfeature%2Fx") ===
      "https://dev.azure.com/c/p/_git/r?version=GBfeature%2Fx" &&
    artifactWebUrl("https://dev.azure.com/c/", "Web Shop", "vstfs:///Build/Build/7") ===
      "https://dev.azure.com/c/Web%20Shop/_build/results?buildId=7" &&
    artifactWebUrl("https://dev.azure.com/c/", "Web Shop", "vstfs:///ReleaseManagement/ReleaseEnvironment/1") === "" &&
    artifactWebUrl("https://dev.azure.com/c/", "Web Shop", "%E0%A4%A") === "",
);

// ---- Risks ----
const roots = [{ id: 1, title: "Root", type: "User Story", state: "Active", area: "P\\A", iteration: "P\\S1", url: "" }];
const items: ImpactedItem[] = [
  {
    id: 2,
    title: "Child in progress",
    type: "Task",
    state: "Active",
    stateCategory: "InProgress",
    via: "child",
    distance: 1,
    url: "",
    area: "P\\A",
    iteration: "P\\S1",
  },
  {
    id: 3,
    title: "Successor",
    type: "User Story",
    state: "New",
    stateCategory: "Proposed",
    via: "successor",
    distance: 1,
    url: "",
    area: "P\\B",
    iteration: "P\\S2",
  },
  {
    id: 4,
    title: "Parent",
    type: "Feature",
    state: "Active",
    stateCategory: "InProgress",
    via: "parent",
    distance: 1,
    url: "",
    area: "P\\A",
    iteration: "P\\S2",
  },
];
const risks = assessRisks(roots, items, [{ kind: "pullRequest", id: "42", label: "PR", url: "x" }]);
check(
  "risks: in progress (not parents), successors, no tests, other area, other sprint (not parents), PR; ordered high first",
  risks[0].level === "high" &&
    risks.some((risk) => /in progress/.test(risk.text) && risk.ids.join() === "2") &&
    risks.some((risk) => /depend/.test(risk.text)) &&
    risks.some((risk) => /No test cases/.test(risk.text)) &&
    risks.some((risk) => /another area/.test(risk.text) && risk.ids.join() === "3") &&
    risks.some((risk) => /another sprint/.test(risk.text) && risk.ids.join() === "3") &&
    risks.some((risk) => /pull request/.test(risk.text)),
  risks,
);
check(
  "counts by kind",
  JSON.stringify(countByKind(items, [{ kind: "pullRequest", id: "42", label: "PR", url: "x" }])) ===
    JSON.stringify({ child: 1, successor: 1, parent: 1, pullRequest: 1 }),
);

// ---- Registry ----
const ask = (content: string): ApiMessage => ({ role: "user", content });
check(
  "skill: impact words load backlog",
  chooseSkills([ask("What does changing #12 affect?")]).has("backlog") &&
    chooseSkills([ask("Is it safe to move #12 to the next sprint?")]).has("backlog"),
);
check(
  "tool: read-only with a card",
  TOOLS.some((tool) => tool.function.name === "assess_change_impact") &&
    !WRITE_TOOLS.has("assess_change_impact") &&
    CARD_TOOLS.has("assess_change_impact"),
);

// ---- Crawl against a stand-in ----
const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
};
const toolCtx = { ...ctx, runTool: async () => "" };
const graph: Record<
  number,
  { fields: Record<string, unknown>; relations: { rel: string; url: string; attributes?: Record<string, unknown> }[] }
> = {
  100: {
    fields: {
      "System.Title": "Export orders",
      "System.WorkItemType": "User Story",
      "System.State": "Active",
      "System.AreaPath": "Fabrikam\\Web",
      "System.IterationPath": "Fabrikam\\Sprint 24",
    },
    relations: [
      wi("System.LinkTypes.Hierarchy-Reverse", 10),
      wi("System.LinkTypes.Hierarchy-Forward", 101),
      wi("System.LinkTypes.Dependency-Forward", 200),
      wi("Microsoft.VSTS.Common.TestedBy-Forward", 300),
      { rel: "ArtifactLink", url: "vstfs:///Git/PullRequestId/p%2Fr%2F42", attributes: { name: "Pull Request" } },
    ],
  },
  10: {
    fields: { "System.Title": "Portal", "System.WorkItemType": "Feature", "System.State": "Active", "System.AreaPath": "Fabrikam\\Web" },
    relations: [wi("System.LinkTypes.Hierarchy-Forward", 100), wi("System.LinkTypes.Hierarchy-Forward", 11)],
  },
  11: { fields: { "System.Title": "Sibling", "System.WorkItemType": "User Story", "System.State": "New" }, relations: [] },
  101: {
    fields: {
      "System.Title": "Build exporter",
      "System.WorkItemType": "Task",
      "System.State": "Active",
      "System.AreaPath": "Fabrikam\\Web",
      "System.IterationPath": "Fabrikam\\Sprint 24",
    },
    relations: [wi("System.LinkTypes.Related", 102)],
  },
  102: { fields: { "System.Title": "Related doc", "System.WorkItemType": "Task", "System.State": "Closed" }, relations: [] },
  200: {
    fields: {
      "System.Title": "Reconciliation report",
      "System.WorkItemType": "User Story",
      "System.State": "Active",
      "System.AreaPath": "Fabrikam\\Finance",
      "System.IterationPath": "Fabrikam\\Sprint 25",
    },
    relations: [],
  },
  300: { fields: { "System.Title": "Export 10 orders", "System.WorkItemType": "Test Case", "System.State": "Design" }, relations: [] },
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
(globalThis as any).fetch = async (input: string) => {
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname);
  if (path.endsWith("/_apis/wit/workitems")) {
    const wanted = (url.searchParams.get("ids") || "").split(",").map(Number);
    return json({ value: wanted.filter((id) => graph[id]).map((id) => ({ id, rev: 1, url: "", ...graph[id] })) });
  }
  if (path.endsWith("/_apis/wit/workitemtypes"))
    return json({
      value: [
        {
          name: "User Story",
          states: [
            { name: "New", category: "Proposed" },
            { name: "Active", category: "InProgress" },
            { name: "Closed", category: "Completed" },
          ],
        },
        {
          name: "Task",
          states: [
            { name: "Active", category: "InProgress" },
            { name: "Closed", category: "Completed" },
          ],
        },
      ],
    });
  return json({ message: `unexpected ${path}` }, 404);
};

(async () => {
  const report = (await impactTools.run(toolCtx, "assess_change_impact", { ids: [100], change: "change the CSV format" })) as Record<
    string,
    any
  >;
  const ids = report.items.map((item: ImpactedItem) => item.id).sort((a: number, b: number) => a - b);
  check(
    "crawl: direct links plus second step through children, siblings via the parent excluded",
    ids.join() === "10,101,102,200,300",
    ids,
  );
  check(
    "crawl: via and distance",
    report.items.find((item: ImpactedItem) => item.id === 102)?.distance === 2 &&
      report.items.find((item: ImpactedItem) => item.id === 200)?.via === "successor" &&
      report.items.find((item: ImpactedItem) => item.id === 300)?.via === "testedBy",
  );
  check(
    "crawl: artifacts, risks, counts",
    report.artifacts.length === 1 &&
      report.byKind.pullRequest === 1 &&
      report.risks.some((risk: { text: string }) => /test case covers/.test(risk.text)) &&
      report.risks.some((risk: { text: string; ids: number[] }) => /another area/.test(risk.text) && risk.ids.includes(200)),
    report.risks,
  );
  check(
    "crawl: depth 1 stops at direct links",
    ((await impactTools.run(toolCtx, "assess_change_impact", { ids: [100], depth: 1 })) as Record<string, any>).items.length === 4,
  );
  let missing = "";
  await impactTools.run(toolCtx, "assess_change_impact", { ids: [999] }).catch((error: Error) => (missing = error.message));
  check("crawl: missing root explained", /not found/.test(missing));
  const byId = (id: number) => report.items.find((item: ImpactedItem) => item.id === id) as ImpactedItem;
  check(
    "level: successor in progress is 5, test case 4, closed item two steps away 1, second step remembers its parent",
    byId(200).level === 5 && byId(300).level === 4 && byId(102).level === 1 && byId(102).from === 101 && byId(10).from === undefined,
    report.items.map((item: ImpactedItem) => [item.id, item.level, item.from]),
  );
  check(
    "level: weights, steps and states, clamped to 1 to 5",
    impactLevel({ via: "child", distance: 1, stateCategory: "Proposed" }) === 4 &&
      impactLevel({ via: "child", distance: 2, stateCategory: "InProgress" }) === 4 &&
      impactLevel({ via: "related", distance: 1, stateCategory: "Completed" }) === 1 &&
      impactLevel({ via: "successor", distance: 1, stateCategory: "Resolved" }) === 5 &&
      impactLevel({ via: "other", distance: 2, stateCategory: "" }) === 1,
  );
  // Four direct links, three second-step items under one of them: every dot gets its own place.
  const fanned = outerAngles([0.5, 0.5, 0.5], 4);
  const twoParents = outerAngles([0, 0, Math.PI / 2, Math.PI], 4);
  const busy = outerAngles([0, 0, 0, 1, undefined, 2], 3);
  const distinct = (angles: number[]) => new Set(angles.map((angle) => angle.toFixed(4))).size === angles.length;
  check(
    "map: items that share a parent each get their own place, inside the parent's share of the ring",
    distinct(fanned) &&
      fanned.every((angle) => Math.abs(angle - 0.5) < Math.PI / 4) &&
      distinct(twoParents) &&
      twoParents.slice(0, 2).every((angle) => Math.abs(angle) < Math.PI / 4) &&
      distinct(busy) &&
      busy.length === 6,
    { fanned, twoParents, busy },
  );
  const single = (await impactTools.run(toolCtx, "assess_change_impact", { id: 100 })) as Record<string, any>;
  check(
    "one click: a single id works like ids, and the label names it",
    single.items.length === report.items.length &&
      single.roots[0].id === 100 &&
      impactTools.label("assess_change_impact", { id: 100 }) === impactTools.label("assess_change_impact", { ids: [100] }),
  );
  check(
    "one click: the Impact tile runs the impact check directly",
    STUDIO_ACTIONS.find((action) => action.id === "impact")?.pipeline === "assess_change_impact",
  );

  const asked: string[] = [];
  const html = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: { ask: (text: string) => asked.push(text) } },
      React.createElement(ResultCard, { name: "assess_change_impact", content: JSON.stringify(report), collapsed: false }),
    ),
  );
  check(
    "card: title, root, risks, kind chips, items, actions",
    html.includes("impact-map") &&
      html.includes("impact-map-root") &&
      (html.match(/class="impact-level"/g) || []).length === report.items.length &&
      html.includes("Inner ring: direct links") &&
      html.includes("Change impact of #100") &&
      html.includes("Export orders") &&
      html.includes("impact-risk") &&
      html.includes("Depends on this") &&
      html.includes("Test case") &&
      html.includes("two steps away") &&
      html.includes("Tell the owners"),
    html.slice(0, 300),
  );

  // ---- Mitigation tasks from the ticked risks ----
  const proposals: { tool: string; args: any }[] = [];
  const withPropose = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: { ask: () => undefined, propose: (tool: string, args: unknown) => proposals.push({ tool, args }) } as any },
      React.createElement(ResultCard, { name: "assess_change_impact", content: JSON.stringify(report), collapsed: false }),
    ),
  );
  const highAndMedium = (report as any).risks.filter((risk: any) => risk.level !== "low").length;
  check(
    "card: risks get a checkbox and a mitigation button counting high and medium risks",
    withPropose.includes(`Create ${highAndMedium} mitigation tasks`) &&
      (withPropose.match(/type="checkbox"/g) || []).length === (report as any).risks.length,
    { highAndMedium, html: withPropose.slice(0, 200) },
  );

  // ---- Watch chats start with the teammate that takes them on ----
  const known = { tools: new Set(TOOLS.map((tool) => tool.function.name)), writeTools: WRITE_TOOLS, skills: new Set<string>() };
  const sre = parseTeammate(
    { repository: "r", repositoryId: "r", path: "/.strideai/agents/sre/agent.md", commit: "c" },
    "---\nname: SRE\non: [pipelineFailures, pipelineSlower]\n---\nKeep pipelines green.",
    known,
  ).teammate!;
  const po = parseTeammate(
    { repository: "r", repositoryId: "r", path: "/.strideai/agents/po/agent.md", commit: "c" },
    "---\nname: PO\non: watch\n---\nx",
    known,
  ).teammate!;
  check("teammate: on parsed", sre.on.join() === "pipelineFailures,pipelineSlower" && po.on.join() === "watch");
  check(
    "watch: the first teammate whose on list matches a finding kind is chosen; 'watch' takes all",
    watchTeammate([{ kind: "bugInflow" }], [sre, po]) === "po" &&
      watchTeammate([{ kind: "pipelineFailures" }], [sre, po]) === "sre" &&
      watchTeammate([{ kind: "bugInflow" }], [sre]) === undefined,
  );
  const chat = watchConversation(
    "p1",
    {
      buildId: 5,
      report: {
        generatedAt: new Date().toISOString(),
        checked: { runs: 1, bugs: 0, changes: 0 },
        window: { days: 1 },
        notes: [],
        findings: [{ kind: "pipelineFailures", severity: "high", subject: "CI", values: {} }],
      },
    } as any,
    "sre",
  );
  check("watch: the chat remembers its teammate", chat?.teammate === "sre" && chat.watch?.buildId === 5);

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
  process.stdout.write("", () => process.exit(0));
})();
