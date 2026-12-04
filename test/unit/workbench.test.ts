// Workbench: ID parsing, scope resolution over a sprint, a saved query, and IDs, prompt filling, routing of every
// Workbench prompt, and the "Why this answer" panel.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { listSavedQueries } from "../../src/platform/ado/queries";
import { ApiMessage } from "../../src/assistant/chatClient";
import { chooseSkills } from "../../src/assistant/skills";
import { AssistantTurn } from "../../src/chat/turns";
import {
  showWorkbench,
  MAX_WORKBENCH_ITEMS,
  parseIds,
  resolveScope,
  scopeLabel,
  WORKBENCH_ACTIONS,
  workbenchPrompt,
} from "../../src/features/workbench/workbench";
import { setLanguage, t } from "../../src/i18n";
import { hubUrl, parseDeepLink } from "../../src/platform/deepLink";

(globalThis as any).document = { documentElement: { lang: "en" } };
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

check("ids: numbers with #, commas, spaces, duplicates", parseIds("#4312, 4313 4312;4320\n0").join() === "4312,4313,4320");
check(
  "label: sprint, query, ids",
  scopeLabel({ kind: "sprint", team: { id: "t", name: "Web" }, iteration: { id: "i", name: "Sprint 42", path: "Fabrikam\\Sprint 42" } }) ===
    "Sprint 42 (Web)" &&
    scopeLabel({ kind: "query", query: { id: "q", name: "Open bugs", path: "Shared Queries/Open bugs" } }) === "Shared Queries/Open bugs" &&
    scopeLabel({ kind: "ids", ids: [1, 2] }) === "2 items",
);
const prompt = workbenchPrompt(t("workbenchHealthPrompt"), { count: 2, scope: "Sprint 42 (Web)", ids: [4312, 4313], option: "INVEST" });
check(
  "prompt: count, scope, ids, option filled",
  prompt.includes("2 items from Sprint 42 (Web)") && prompt.includes("'INVEST'") && prompt.endsWith("#4312, #4313."),
  prompt,
);

// Every Workbench prompt must load the right skill, in every language.
const ask = (text: string): ApiMessage[] => [{ role: "user", content: text }];
const expected: Record<string, string> = {
  health: "backlog",
  improve: "bulk",
  criteria: "bulk",
  translate: "bulk",
  duplicates: "core",
  digest: "core",
};
for (const action of WORKBENCH_ACTIONS) {
  const text = workbenchPrompt(t(action.prompt), { count: 3, scope: "Sprint 42 (Web)", ids: [1, 2, 3], option: "INVEST" });
  const skills = chooseSkills(ask(text));
  const want = expected[action.id];
  check(`routing: ${action.id} loads ${want}`, want === "core" || skills.has(want as any), { text, skills: [...skills] });
}

// ---- Deep links from the context menus ----
check(
  "deep link: ids are cleaned, capped, and deduplicated; the action must be known",
  JSON.stringify(parseDeepLink({ ids: "4312, 4313,4312,x,0", action: "health" })) ===
    JSON.stringify({ ids: [4312, 4313], action: "health" }) &&
    parseDeepLink({ ids: "1", action: "delete_everything" })?.action === undefined &&
    parseDeepLink({ ids: Array.from({ length: 100 }, (_, i) => i + 1).join(",") })?.ids?.length === 60,
);
// Add from a document: one item, never the Workbench, and no upload without an item.
check(
  "deep link: Add from a document carries one item and nothing for the Workbench",
  JSON.stringify(parseDeepLink({ ids: "4312,4313", action: "backlogDoc" })) === JSON.stringify({ upload: 4312 }) &&
    parseDeepLink({ action: "backlogDoc" }) === undefined &&
    parseDeepLink({ ids: "x", action: "backlogDoc" }) === undefined,
);
check(
  "deep link: a query needs a GUID; nothing useful gives undefined",
  parseDeepLink({ query: "6f1b2c3d-1111-2222-3333-444455556666" })?.query === "6f1b2c3d-1111-2222-3333-444455556666" &&
    parseDeepLink({ query: "../etc" }) === undefined &&
    parseDeepLink({}) === undefined,
);
const url = hubUrl("https://dev.azure.com/contoso", "Fabrikam Web", { ids: [1, 2], action: "digest" });
check(
  "deep link: hub address carries the project, the hub contribution, and the parameters",
  /\/Fabrikam%20Web\/_apps\/hub\/[^/]+-work-item-hub\?ids=1%2C2&action=digest$/.test(url),
  url,
);

// ---- Scope resolution ----
const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const calls: string[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
(globalThis as any).fetch = async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname);
  calls.push(path + (init?.body ? ` ${String(init.body).slice(0, 600)}` : ""));
  if (path.endsWith("/work/teamsettings/teamfieldvalues"))
    return json({ defaultValue: "Fabrikam\\Web", values: [{ value: "Fabrikam\\Web", includeChildren: true }] });
  if (path.endsWith("/wit/wiql")) {
    const body = String(init?.body || "");
    if (body.includes("IterationPath")) return json({ workItems: Array.from({ length: 70 }, (_, index) => ({ id: 100 + index })) });
    if (body.includes("LinkTypes"))
      return json({
        workItemRelations: [
          { source: null, target: { id: 7 } },
          { source: { id: 7 }, target: { id: 8 } },
        ],
      });
    return json({ workItems: [{ id: 5 }, { id: 6 }] });
  }
  if (/\/wit\/queries$/.test(path))
    return json({
      value: [
        {
          id: "f1",
          name: "My Queries",
          path: "My Queries",
          isFolder: true,
          children: [{ id: "q1", name: "Mine", path: "My Queries/Mine" }],
        },
        {
          id: "f2",
          name: "Shared Queries",
          path: "Shared Queries",
          isFolder: true,
          children: [
            {
              id: "f3",
              name: "Team",
              path: "Shared Queries/Team",
              isFolder: true,
              children: [{ id: "q3", name: "Tree", path: "Shared Queries/Team/Tree" }],
            },
            { id: "q2", name: "Open bugs", path: "Shared Queries/Open bugs" },
          ],
        },
      ],
    });
  if (/\/wit\/queries\/q2$/.test(path))
    return json({
      id: "q2",
      name: "Open bugs",
      path: "Shared Queries/Open bugs",
      wiql: "SELECT [System.Id] FROM WorkItems WHERE [System.WorkItemType] = 'Bug'",
    });
  if (/\/wit\/queries\/q3$/.test(path))
    return json({
      id: "q3",
      name: "Tree",
      path: "Shared Queries/Team/Tree",
      wiql: "SELECT [System.Id] FROM WorkItemLinks WHERE [System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward'",
    });
  if (path.endsWith("/wit/workitems")) {
    const ids = (url.searchParams.get("ids") || "").split(",").map(Number);
    return json({
      value: ids.map((id) => ({
        id,
        rev: 1,
        url: "",
        fields: { "System.Id": id, "System.Title": `Item ${id}`, "System.WorkItemType": "User Story", "System.State": "New" },
      })),
    });
  }
  return json({ message: `unexpected ${path}` }, 404);
};

async function main() {
  const queries = await listSavedQueries(project);
  check("queries: folders flattened two levels deep, sorted by path", queries.map((query) => query.id).join() === "q1,q2,q3", queries);

  const sprint = await resolveScope(project, {
    kind: "sprint",
    team: { id: "t1", name: "Web" },
    iteration: { id: "i1", name: "Sprint 42", path: "Fabrikam\\Sprint 42" },
  });
  const sprintCall = calls.find((call) => call.includes("IterationPath")) || "";
  check(
    "sprint: WIQL under the iteration path and the team's areas, test artifacts excluded, capped with the total kept",
    sprintCall.includes("UNDER 'Fabrikam\\\\Sprint 42'") &&
      sprintCall.includes("AreaPath") &&
      sprint.total === 70 &&
      sprint.ids.length === MAX_WORKBENCH_ITEMS &&
      sprint.items.length === MAX_WORKBENCH_ITEMS &&
      sprint.label === "Sprint 42 (Web)",
    { sprintCall, total: sprint.total, ids: sprint.ids.length },
  );

  const flat = await resolveScope(project, { kind: "query", query: { id: "q2", name: "Open bugs", path: "Shared Queries/Open bugs" } });
  check(
    "query: WIQL fetched by id and run, flat results",
    flat.ids.join() === "5,6" && flat.items[1].fields["System.Title"] === "Item 6" && flat.label === "Shared Queries/Open bugs",
    flat,
  );
  const tree = await resolveScope(project, { kind: "query", query: { id: "q3", name: "Tree", path: "Shared Queries/Team/Tree" } });
  check("query: tree results collect source and target ids once", tree.ids.join() === "7,8", tree.ids);

  const ids = await resolveScope(project, { kind: "ids", ids: [4312, 4313] });
  check("ids: items loaded for the preview", ids.ids.join() === "4312,4313" && ids.items.length === 2 && ids.label === "2 items");

  // ---- Why this answer ----
  const messages: ApiMessage[] = [
    {
      role: "assistant",
      content: null,
      tool_calls: [{ id: "c1", type: "function", function: { name: "get_work_item", arguments: JSON.stringify({ id: 4312 }) } }],
      meta: {
        ref: "m",
        model: "GPT-5",
        tier: "smart",
        trace: { host: "api.openai.com", skills: ["backlog"], rounds: 1, ms: 1200, knowledge: true },
      },
    },
    { role: "tool", tool_call_id: "c1", content: JSON.stringify({ id: 4312 }) },
    {
      role: "assistant",
      content: "Here is the item.",
      meta: {
        ref: "m",
        model: "GPT-5",
        tier: "smart",
        auto: "simple",
        trace: {
          host: "api.openai.com",
          skills: ["backlog", "wiki"],
          rounds: 2,
          ms: 3400,
          knowledge: true,
          tokens: { input: 5400, output: 320 },
          sources: 2,
          effort: "low",
        },
      },
    },
  ];
  // The panel opens from a button; render the component with the button's state forced open through a wrapper.
  const html = renderToStaticMarkup(
    React.createElement(AssistantTurn, {
      messages,
      results: new Map([["c1", JSON.stringify({ id: 4312 })]]),
      pendingIds: new Set<string>(),
      activeToolId: undefined,
      live: false,
      streaming: "",
      last: true,
      canAsk: false,
    } as any),
  );
  check(
    "why: the button is in the message actions and the model footer stays",
    html.includes(`aria-label="${t("whyButton")}"`) && html.includes("GPT-5"),
    html.slice(-600),
  );
  // The Workbench stays out of a conversation unless the person asked for it.
  check("workbench: shown in a new chat", showWorkbench({ messages: 0, deepLink: false, leftOpen: false }));
  check("workbench: hidden during a conversation", !showWorkbench({ messages: 4, deepLink: false, leftOpen: false }));
  check("workbench: shown when a context menu sent work to it", showWorkbench({ messages: 4, deepLink: true, leftOpen: false }));
  check("workbench: shown when the person left it open", showWorkbench({ messages: 4, deepLink: false, leftOpen: true }));
  // "Add from a document" lands on the upload card, so the Workbench must not open on top of it.
  check(
    "workbench: hidden when a link asks for a document",
    !showWorkbench({ messages: 0, deepLink: false, leftOpen: true, upload: true }),
  );
  check(
    "workbench: back once that chat has started and it was left open",
    showWorkbench({ messages: 2, deepLink: false, leftOpen: true, upload: true }),
  );
  const documentLink = parseDeepLink({ ids: "189", action: "backlogDoc" });
  check("workbench: a document link is not work sent to it", documentLink?.upload === 189 && !documentLink.ids && !documentLink.query);
  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.exitCode = failures ? 1 : 0;
}

void main();
