// Delivery: the delivery track's stage rules, Catch me up's visits and history reading, where a change went (pull
// requests, builds, environments) with its verdict, and the tools end to end against a stand-in Azure DevOps.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { executeTool, WRITE_TOOLS } from "../../src/assistant/agent";
import { CARD_TOOLS } from "../../src/chat/cardTools";
import { setLanguage } from "../../src/i18n";
import { actionOn, actionsForLevel, BOX_ACTIONS, STUDIO_ACTIONS } from "../../src/features/studio/actions";
import { DELIVERY_TRACK_MESSAGES } from "../../src/features/deliveryTrack/messages";
import { DEFAULT_FEATURES, normalizeFeatures } from "../../src/features/switchboard/features";
import { artifactIds, deliveryTrack, hasText, TrackItem } from "../../src/features/deliveryTrack/track";
import {
  changesSince,
  lastLook,
  linkKind,
  noteVisit,
  quietField,
  recordVisit,
  SAME_VISIT,
  valueText,
  visitOf,
} from "../../src/features/deliveryTrack/catchUp";
import {
  environmentColumns,
  environmentName,
  isDeployStage,
  ItemDelivery,
  reachOf,
  releaseIdOf,
  runResult,
  verdict,
} from "../../src/features/deliveryTrack/delivered";
import { TrackStrip } from "../../src/features/deliveryTrack/trackStrip";
import { DeliveryCard, verdictText } from "../../src/features/deliveryTrack/deliveryView";
import { CatchUpCard } from "../../src/features/deliveryTrack/catchUpView";
import { CATCH_TEXT } from "../../src/features/deliveryTrack/text";
import en from "../../src/features/deliveryTrack/text.en";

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

// ---- The track ----
const story = (over: Partial<TrackItem> = {}): TrackItem => ({
  id: 1,
  category: "Proposed",
  hasCriteria: true,
  sized: true,
  tests: 1,
  pullRequests: 0,
  deployments: 0,
  ...over,
});
{
  const track = deliveryTrack({ level: "requirement", root: { id: 1, category: "Proposed", hasDescription: true }, items: [story()] });
  check(
    "track: a refined, sized, tested-by story is next started, with Implement",
    track.next === "inProgress" && track.action === "implement" && track.stages.filter((stage) => stage.status === "done").length === 4,
    track,
  );
  const bare = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Proposed", hasDescription: false },
    items: [story({ hasCriteria: false, sized: false, tests: 0 })],
  });
  check("track: no description first, with Improve", bare.next === "shaped" && bare.action === "improve", bare);
  const noSize = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Proposed", hasDescription: true },
    items: [story({ sized: undefined })],
  });
  check(
    "track: without a size field Estimated is unknown and skipped",
    noSize.stages[2].status === "unknown" && noSize.next === "inProgress",
  );
  const merged = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Resolved", hasDescription: true },
    items: [story({ category: "Resolved", pullRequests: 1, deployments: 1 })],
    tests: { total: 4, passed: 2 },
  });
  check(
    "track: resolved with a deploy and half the tests passed: next Tested, with Run tests",
    merged.next === "tested" && merged.action === "runTests" && merged.stages[7].status === "partial",
    merged,
  );
  const done = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Completed", hasDescription: false },
    items: [story({ category: "Completed" })],
  });
  check("track: a done item has no next step", done.next === undefined && done.stages[8].status === "done");
  const feature = deliveryTrack({
    level: "portfolio",
    root: { id: 10, category: "InProgress", hasDescription: true },
    items: [story({ id: 11 }), story({ id: 12, hasCriteria: false }), story({ id: 13, category: "Removed", hasCriteria: false })],
  });
  check(
    "track: a Feature counts its stories, leaves removed ones out, lists the missing and offers no button for their criteria",
    feature.next === "refined" &&
      feature.stages[1].done === 1 &&
      feature.stages[1].total === 2 &&
      feature.stages[1].missing.join() === "12" &&
      !feature.action,
    feature,
  );
  const empty = deliveryTrack({ level: "portfolio", root: { id: 10, category: "Proposed", hasDescription: true }, items: [] });
  check("track: a Feature with no stories is broken down next", empty.next === "refined" && empty.action === "breakdown", empty);
  check("text: tags and spaces don't count", !hasText("<div>&nbsp;</div>") && hasText("<p>Given a cart, when I pay</p>"));
  const ids = artifactIds([
    { rel: "ArtifactLink", url: "vstfs:///Git/PullRequestId/p%2Fr%2F42" },
    { rel: "ArtifactLink", url: "vstfs:///Build/Build/77" },
    { rel: "ArtifactLink", url: "vstfs:///ReleaseManagement/ReleaseEnvironment/p:5:9" },
    { rel: "System.LinkTypes.Related", url: "https://x/_apis/wit/workItems/3" },
  ]);
  check(
    "links: pull request, build and release",
    ids.pullRequests.join() === "42" && ids.builds.join() === "77" && ids.releases === 1,
    ids,
  );
}

// ---- Catch me up ----
{
  const first = recordVisit(undefined, 1000);
  const quick = recordVisit(first, 1000 + 60_000);
  const later = recordVisit(quick, 1000 + SAME_VISIT + 120_000);
  check(
    "visits: a reload is the same visit; a later one keeps the one before",
    quick.previous === undefined && later.previous === quick.last && lastLook(later, later.last + 1000) === quick.last,
    later,
  );
  check("visits: after a while, the last visit is the last look", lastLook(later, later.last + SAME_VISIT + 1) === later.last);
  noteVisit("p1", 5, 10_000);
  noteVisit("p1", 5, 10_000 + SAME_VISIT + 1);
  check("visits: stored per project and item", visitOf("p1", 5)?.previous === 10_000 && visitOf("p2", 5) === undefined);
  check(
    "fields: bookkeeping is quiet",
    quietField("System.ChangedDate") && quietField("System.AttachedFileCount") && !quietField("System.State"),
  );
  check("values: names and text", valueText({ displayName: "Ana" }) === "Ana" && valueText("<p>a&nbsp;&amp;b</p>") === "a &b");
  check(
    "links: kinds",
    linkKind("System.LinkTypes.Hierarchy-Forward", "") === "child" &&
      linkKind("ArtifactLink", "vstfs:///Git/PullRequestId/a%2Fb%2F1") === "pullRequest" &&
      linkKind("Microsoft.VSTS.Common.TestedBy-Forward", "") === "test",
  );
  const since = Date.parse("2026-11-20T00:00:00Z");
  const history = changesSince(
    [
      {
        revisedBy: { displayName: "Old" },
        fields: { "System.ChangedDate": { newValue: "2026-11-19T10:00:00Z" }, "System.State": { newValue: "New" } },
      },
      {
        revisedBy: { displayName: "Ana" },
        fields: {
          "System.ChangedDate": { newValue: "2026-11-21T10:00:00Z" },
          "System.State": { oldValue: "New", newValue: "Active" },
          "System.Rev": { newValue: 3 },
        },
      },
      {
        revisedBy: { displayName: "Bo" },
        fields: {
          "System.ChangedDate": { newValue: "2026-11-22T10:00:00Z" },
          "System.State": { oldValue: "Active", newValue: "Resolved" },
          "System.Title": { oldValue: "A", newValue: "B" },
        },
        relations: { added: [{ rel: "System.LinkTypes.Hierarchy-Forward", url: "https://x/_apis/wit/workItems/44" }] },
      },
      {
        revisedBy: { displayName: "Bo" },
        fields: { "System.ChangedDate": { newValue: "2026-11-23T10:00:00Z" }, "System.Title": { oldValue: "B", newValue: "A" } },
      },
    ],
    since,
  );
  check(
    "history: one row per field from then to now, a change undone drops out, links and people",
    history.fields.length === 1 &&
      history.fields[0].from === "New" &&
      history.fields[0].to === "Resolved" &&
      history.fields[0].by.join() === "Ana,Bo" &&
      history.links[0]?.kind === "child" &&
      history.links[0]?.target === 44 &&
      history.saves === 3 &&
      history.people.join() === "Ana,Bo",
    history,
  );
}

// ---- Where it went ----
{
  check(
    "stages: deploy stages count, build and test stages don't",
    isDeployStage("Deploy_Prod") && isDeployStage("UAT") && !isDeployStage("Build") && !isDeployStage("Unit tests"),
  );
  check("stages: names", environmentName("Deploy to Production") === "Production" && environmentName("deploy_test") === "test");
  check(
    "results",
    runResult("partiallySucceeded") === "succeeded" &&
      runResult(undefined, "inProgress") === "inProgress" &&
      runResult("rejected") === "failed",
  );
  check(
    "releases: id from the link",
    releaseIdOf("vstfs:///ReleaseManagement/ReleaseEnvironment/abc:12:3") === 12 && releaseIdOf("vstfs:///Build/Build/1") === undefined,
  );
  const bug: ItemDelivery = {
    id: 7,
    title: "Crash",
    type: "Bug",
    state: "Resolved",
    pullRequests: [
      {
        id: 1,
        title: "Fix",
        repository: "shop",
        source: "fix",
        target: "main",
        status: "completed",
        created: "2026-11-27T09:00:00Z",
        closed: "2026-11-28T09:00:00Z",
      },
    ],
    builds: [
      {
        id: 50,
        number: "20261128.1",
        pipeline: "shop-ci",
        branch: "main",
        result: "succeeded",
        finished: "2026-11-28T10:00:00Z",
        linked: true,
        stages: [
          { name: "Deploy_Test", result: "succeeded", at: "2026-11-29T08:00:00Z" },
          { name: "Deploy_Prod", result: "notStarted" },
        ],
      },
    ],
    releases: [],
  };
  const parts = verdict(bug);
  check(
    "verdict: merged, in Test, not yet in Production",
    parts.map((part) => part.key).join() === "merged,inEnvironment,notYetIn" && verdictText(parts).includes("Not yet in Prod"),
    parts,
  );
  check(
    "reach: the first success, not started is shown as such",
    reachOf(bug)
      .map((entry) => `${entry.name}:${entry.result}`)
      .join() === "Test:succeeded,Prod:notStarted",
  );
  check("verdict: nothing linked", verdict({ ...bug, pullRequests: [], builds: [] })[0].key === "nothingLinked");
  check(
    "verdict: in review",
    verdict({ ...bug, pullRequests: [{ ...bug.pullRequests[0], status: "active", closed: undefined }], builds: [] })[0].key === "inReview",
  );
  check(
    "columns: in order reached, Production last",
    environmentColumns([
      {
        builds: [
          {
            ...bug.builds[0],
            stages: [
              { name: "Deploy_Prod", result: "succeeded", at: "2026-11-01T00:00:00Z" },
              { name: "Deploy_Dev", result: "succeeded", at: "2026-11-02T00:00:00Z" },
            ],
          },
        ],
        releases: [],
      },
    ]).join() === "Dev,Prod",
  );
}

// ---- Registration ----
check(
  "registration: read tools with cards, Delivery in the box on every level, Catch me up behind its switch",
  !WRITE_TOOLS.has("get_delivery") &&
    !WRITE_TOOLS.has("catch_me_up") &&
    CARD_TOOLS.has("get_delivery") &&
    CARD_TOOLS.has("catch_me_up") &&
    (["portfolio", "requirement", "task", "unknown"] as const).every((level) => BOX_ACTIONS[level].includes("delivery")) &&
    !actionOn(
      { ...DEFAULT_FEATURES, deliveryTrack: false },
      STUDIO_ACTIONS.find((action) => action.id === "catchUp")!,
    ) &&
    normalizeFeatures({}).deliveryTrack,
);
{
  const implement = STUDIO_ACTIONS.find((action) => action.id === "implement")!;
  const on = (level: Parameters<typeof actionsForLevel>[1], bug = false) =>
    actionsForLevel(STUDIO_ACTIONS, level, bug).some((action) => action.id === "implement");
  check(
    "implement: a chat action (no pipeline) for stories, bugs and tasks, not Features or Epics, off with the code area",
    !implement.pipeline &&
      on("requirement") &&
      on("requirement", true) &&
      on("task") &&
      !on("portfolio") &&
      !actionOn({ ...DEFAULT_FEATURES, off: ["code"] }, implement),
  );
  check(
    "implement: every language asks for a draft pull request through the approval tools, with the item's id",
    Object.values(DELIVERY_TRACK_MESSAGES).every(
      (words) =>
        /#\{id\}/.test(words.implPrompt) &&
        /commit_changes/.test(words.implPrompt) &&
        /create_pull_request/.test(words.implPrompt) &&
        /draft true/.test(words.implPrompt) &&
        words.implHint.length <= 80 &&
        words.implTitle.length <= 32,
    ),
  );
}
check(
  "text: every language has every card word with the same placeholders",
  Object.entries(CATCH_TEXT).every(([, words]) =>
    (Object.keys(en) as (keyof typeof en)[]).every(
      (key) => words[key] && (en[key].match(/\{\w+\}/g) || []).sort().join() === (words[key]!.match(/\{\w+\}/g) || []).sort().join(),
    ),
  ),
);

// ---- The tools against a stand-in Azure DevOps ----
const now = Date.now();
const ago = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
const fields: Record<number, Record<string, unknown>> = {
  200: {
    "System.Title": "Checkout",
    "System.WorkItemType": "Feature",
    "System.State": "Active",
    "System.Description": "<p>Pay for the cart in one step, with cards and vouchers.</p>",
  },
  201: {
    "System.Title": "Pay by card",
    "System.WorkItemType": "User Story",
    "System.State": "Resolved",
    "Microsoft.VSTS.Common.AcceptanceCriteria": "<p>Given a card, when I pay, then it works</p>",
  },
  202: { "System.Title": "Crash on pay", "System.WorkItemType": "Bug", "System.State": "Active" },
};
const relations: Record<number, unknown[]> = {
  200: [
    { rel: "System.LinkTypes.Hierarchy-Forward", url: "https://dev.azure.com/contoso/_apis/wit/workItems/201" },
    { rel: "System.LinkTypes.Hierarchy-Forward", url: "https://dev.azure.com/contoso/_apis/wit/workItems/202" },
  ],
  201: [
    { rel: "ArtifactLink", url: "vstfs:///Git/PullRequestId/p%2Fr%2F31" },
    { rel: "ArtifactLink", url: "vstfs:///Build/Build/61" },
  ],
  202: [{ rel: "ArtifactLink", url: "vstfs:///Git/PullRequestId/p%2Fr%2F32" }],
};
(globalThis as any).fetch = async (url: string) => {
  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
  if (url.includes("workitemtypecategories")) return json({ defaultWorkItemType: { name: "Bug" } });
  if (url.includes("backlogconfiguration")) return json({ requirementBacklog: { workItemTypes: [{ name: "User Story" }] } });
  if (url.includes("workitemtypes"))
    return json({
      value: ["Feature", "User Story", "Bug", "Task"].map((name) => ({
        name,
        states: [
          { name: "New", category: "Proposed" },
          { name: "Active", category: "InProgress" },
          { name: "Resolved", category: "Resolved" },
          { name: "Closed", category: "Completed" },
        ],
      })),
    });
  if (url.includes("/_apis/wit/fields"))
    return json({
      value: [
        { referenceName: "System.State", name: "State" },
        { referenceName: "System.Title", name: "Title" },
      ],
    });
  if (url.includes("/_apis/wit/wiql"))
    return json({ workItemRelations: [200, 201, 202].map((id) => ({ source: { id: 200 }, target: { id } })) });
  if (url.includes("git/pullrequests/31"))
    return json({
      pullRequestId: 31,
      title: "Card payments",
      status: "completed",
      creationDate: ago(60),
      closedDate: ago(50),
      sourceRefName: "refs/heads/card",
      targetRefName: "refs/heads/main",
      repository: { id: "r1", name: "shop" },
    });
  if (url.includes("git/pullrequests/32"))
    return json({
      pullRequestId: 32,
      title: "Fix crash",
      status: "active",
      creationDate: ago(5),
      sourceRefName: "refs/heads/fix",
      targetRefName: "refs/heads/main",
      repository: { id: "r1", name: "shop" },
    });
  if (url.includes("build/builds/61/timeline"))
    return json({
      records: [
        { id: "a", type: "Stage", name: "Build", result: "succeeded", order: 1, finishTime: ago(49) },
        { id: "b", type: "Stage", name: "Deploy to Test", result: "succeeded", order: 2, finishTime: ago(48) },
        { id: "c", type: "Stage", name: "Deploy to Production", state: "pending", order: 3 },
      ],
    });
  if (url.includes("build/builds/61"))
    return json({
      id: 61,
      buildNumber: "20261128.2",
      result: "succeeded",
      finishTime: ago(49),
      sourceBranch: "refs/heads/main",
      definition: { id: 1, name: "shop-ci" },
    });
  const updates = /workitems\/(\d+)\/updates/.exec(url);
  if (updates)
    return json({
      value: [
        {
          revisedBy: { displayName: "Ana" },
          fields: { "System.ChangedDate": { newValue: ago(3) }, "System.State": { oldValue: "New", newValue: "Active" } },
        },
      ],
    });
  if (/workItems\/\d+\/comments/i.test(url))
    return json({ comments: [{ text: "<p>Repro on Safari</p>", createdBy: { displayName: "Bo" }, createdDate: ago(2) }] });
  const one = /workitems\/(\d+)\?/.exec(url);
  if (one) {
    const id = Number(one[1]);
    return json({ id, rev: 4, fields: fields[id] || {}, relations: relations[id] || [] });
  }
  if (url.includes("/_apis/wit/workitems")) {
    const ids = (new URL(url).searchParams.get("ids") || "").split(",").map(Number);
    return json({
      value: ids.map((id) => ({
        id,
        fields: { "System.Id": id, "System.ChangedDate": ago(1), ...fields[id] },
        relations: relations[id] || [],
      })),
    });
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
  const feature = JSON.parse(await executeTool(ctx, "get_delivery", { id: 200 }));
  if (feature.error) console.log("tool error:", feature.error);
  const card = feature.items?.find((item: any) => item.id === 201);
  const bug = feature.items?.find((item: any) => item.id === 202);
  check(
    "delivery: a Feature through its story and bug; the story is merged, in Test and not yet in Production",
    feature.items?.length === 2 &&
      card?.verdict.map((part: any) => part.key).join() === "merged,inEnvironment,notYetIn" &&
      bug?.verdict[0]?.key === "inReview" &&
      feature.environments.join() === "Test,Production",
    feature,
  );
  const single = JSON.parse(await executeTool(ctx, "get_delivery", { id: 202 }));
  check("delivery: a bug on its own", single.items?.length === 1 && single.items[0].id === 202 && /in review/.test(single.summary), single);
  const html = renderToStaticMarkup(React.createElement(DeliveryCard, { data: feature }));
  check(
    "delivery card: the grid with environments and verdicts",
    /Delivery of the items below #200/.test(html) && /Merged to main/.test(html) && /dlv-grid/.test(html),
    html.slice(0, 300),
  );
  const bugHtml = renderToStaticMarkup(React.createElement(DeliveryCard, { data: single }));
  check(
    "delivery card: one item shows its verdict and pull requests",
    /Delivery of #202/.test(bugHtml) && /Fix crash/.test(bugHtml) && /dlv-verdict/.test(bugHtml),
  );

  const caught = JSON.parse(await executeTool(ctx, "catch_me_up", { id: 202, since: "1d" }));
  if (caught.error) console.log("tool error:", caught.error);
  check(
    "catch up: fields, comments and pull requests since a day ago",
    caught.from === "asked" &&
      caught.fields[0]?.name === "State" &&
      caught.comments[0]?.text === "Repro on Safari" &&
      caught.pullRequests[0]?.event === "opened",
    caught,
  );
  const catchHtml = renderToStaticMarkup(React.createElement(CatchUpCard, { data: caught }));
  check("catch up card: rows", /What changed on #202/.test(catchHtml) && /Repro on Safari/.test(catchHtml) && /Active/.test(catchHtml));
  const off = JSON.parse(
    await executeTool({ ...ctx, features: { ...DEFAULT_FEATURES, deliveryTrack: false } }, "catch_me_up", { id: 202 }),
  );
  check("catch up: refuses when turned off", /turned off/.test(String(off.error || "")), off);

  const strip = renderToStaticMarkup(
    React.createElement(TrackStrip, {
      project: ctx.project,
      track: deliveryTrack({ level: "requirement", root: { id: 1, category: "Proposed", hasDescription: false }, items: [story()] }),
      actionLabel: "Improve",
      onAction: () => undefined,
    }),
  );
  check(
    "strip: stages, next and its button",
    /Delivery track/.test(strip) && /Next: Shaped/.test(strip) && /dtrack-next/.test(strip) && />Improve</.test(strip),
    strip,
  );

  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.stdout.write("", () => process.exit(failures ? 1 : 0));
})();
