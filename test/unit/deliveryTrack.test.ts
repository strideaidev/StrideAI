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
import { artifactIds, deliveryTrack, hasText, Proof, StageId, TrackItem } from "../../src/features/deliveryTrack/track";
import { changeDeployedAt, ItemFacts, itemProof, Revision, shapedProof, stateSince } from "../../src/features/deliveryTrack/proof";
import { loadTrack } from "../../src/features/deliveryTrack/loadTrack";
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
const proven = (stages: StageId[]): TrackItem["proof"] =>
  Object.fromEntries(stages.map((stage) => [stage, [{ key: "moved", state: "x", item: 1 } as Proof]]));
const story = (over: Partial<TrackItem> = {}): TrackItem => ({
  id: 1,
  category: "Proposed",
  proof: proven(["refined", "estimated", "testsReady"]),
  ...over,
});
const described: Proof[] = [{ key: "field", field: "description", item: 1, by: "Ana", at: "2026-11-01T10:00:00Z" }];
{
  const track = deliveryTrack({ level: "requirement", root: { id: 1, category: "Proposed", proof: described }, items: [story()] });
  check(
    "track: a refined, sized, tested-by story is next started, with Implement",
    track.next === "inProgress" && track.action === "implement" && track.stages.filter((stage) => stage.status === "done").length === 4,
    track,
  );
  const bare = deliveryTrack({ level: "requirement", root: { id: 1, category: "Proposed", proof: [] }, items: [story({ proof: {} })] });
  check("track: no description first, with Improve", bare.next === "shaped" && bare.action === "improve", bare);
  const noSize = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Proposed", proof: described },
    items: [story({ proof: proven(["refined", "testsReady"]), unknown: { estimated: "noSizeField" } })],
  });
  check(
    "track: without a size field Estimated is unknown, says why, and is skipped",
    noSize.stages[2].status === "unknown" && noSize.stages[2].reason === "noSizeField" && noSize.next === "inProgress",
    noSize,
  );
  const resolvedOnly = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Resolved", proof: described },
    items: [story({ category: "Resolved" })],
  });
  check(
    "track: a resolved state alone proves neither review nor deployment",
    resolvedOnly.stages[5].status === "open" && resolvedOnly.stages[6].status === "open",
    resolvedOnly,
  );
  const closed = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Completed", proof: described },
    items: [story({ category: "Completed", proof: proven(["refined", "estimated", "testsReady", "inProgress", "done"]) })],
    tests: { points: [] },
  });
  check(
    "track: done without a pull request, deployment or tests is not ticked and is flagged",
    closed.next === undefined &&
      closed.stages[8].status === "done" &&
      closed.stages[6].status === "open" &&
      closed.gaps?.join() === "inReview,deployed,tested",
    closed,
  );
  const ahead = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "InProgress", proof: described },
    items: [story({ category: "InProgress", proof: proven(["refined", "testsReady", "inProgress", "inReview"]) })],
  });
  check("track: next is the first gap after the last proven stage", ahead.next === "deployed" && !ahead.action, ahead);
  const unread = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "InProgress", proof: described },
    items: [story({ category: "InProgress", unknown: { inReview: "access", deployed: "access" } })],
  });
  check(
    "track: what can't be read stays unknown, not missing",
    unread.stages[5].status === "unknown" && unread.stages[5].reason === "access" && unread.stages[6].status === "unknown",
    unread,
  );
  const feature = deliveryTrack({
    level: "portfolio",
    root: { id: 10, category: "InProgress", proof: described },
    items: [story({ id: 11 }), story({ id: 12, proof: {} }), story({ id: 13, category: "Removed", proof: {} })],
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
  const empty = deliveryTrack({ level: "portfolio", root: { id: 10, category: "Proposed", proof: described }, items: [] });
  check("track: a Feature with no stories is broken down next", empty.next === "refined" && empty.action === "breakdown", empty);

  // Tested: passes count only after the latest change reached an environment.
  const tested = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Resolved", proof: described },
    items: [story({ category: "Resolved", testCaseIds: [5, 6], changeDeployedAt: "2026-11-20T10:00:00Z" })],
    tests: {
      points: [
        { testCaseId: 5, passed: true, runId: 90, at: "2026-11-21T09:00:00Z" },
        { testCaseId: 6, passed: true, runId: 80, at: "2026-11-19T09:00:00Z" },
        { testCaseId: 6, passed: false },
      ],
    },
  });
  const testedStage = tested.stages[7];
  check(
    "track: a pass before the latest deployment doesn't count and is shown",
    testedStage.status === "partial" &&
      testedStage.done === 1 &&
      testedStage.total === 3 &&
      testedStage.proofs[0].key === "tests" &&
      testedStage.proofs[1].key === "staleTests",
    testedStage,
  );
  const notDeployed = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Resolved", proof: described },
    items: [story({ category: "Resolved", testCaseIds: [5], changeDeployedAt: "notDeployed" })],
    tests: { points: [{ testCaseId: 5, passed: true, runId: 90, at: "2026-11-21T09:00:00Z" }] },
  });
  check(
    "track: a pass while the latest change isn't deployed doesn't count",
    notDeployed.stages[7].status === "open" &&
      notDeployed.stages[7].proofs[0].key === "staleTests" &&
      !("since" in notDeployed.stages[7].proofs[0] && notDeployed.stages[7].proofs[0].since),
    notDeployed.stages[7],
  );
  const undated = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Resolved", proof: described },
    items: [story({ category: "Resolved", testCaseIds: [5], changeDeployedAt: "2026-11-20T10:00:00Z" })],
    tests: { points: [{ testCaseId: 5, passed: true, runId: 90 }] },
  });
  check(
    "track: a pass with no date can't be placed after the deployment: shown as undated, not counted",
    undated.stages[7].status === "open" && undated.stages[7].proofs[0].key === "undatedTests",
    undated.stages[7],
  );
  const someUnread = deliveryTrack({
    level: "portfolio",
    root: { id: 10, category: "InProgress", proof: described },
    items: [
      story({ id: 11, proof: proven(["refined", "inReview"]) }),
      story({ id: 12, proof: proven(["refined"]), unknown: { inReview: "access" } }),
    ],
  });
  check(
    "track: an item that can't be read stays in the total, so the stage isn't done",
    someUnread.stages[5].status === "partial" &&
      someUnread.stages[5].done === 1 &&
      someUnread.stages[5].total === 2 &&
      someUnread.stages[5].reason === "access" &&
      someUnread.stages[5].missing.length === 0,
    someUnread.stages[5],
  );
  const fresh = deliveryTrack({
    level: "requirement",
    root: { id: 221, category: "Proposed", proof: described, state: "New", stateAt: "2026-11-24T09:00:00Z" },
    items: [story({ id: 221, category: "Proposed", started: false, state: "New", proof: proven(["refined", "estimated"]) })],
  });
  check(
    "track: a New story with criteria and size is not started, and Tests ready is what's missing",
    fresh.phase === "notStarted" && fresh.state === "New" && fresh.next === "testsReady" && fresh.action === "tests",
    fresh,
  );
  const heldTrack = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Proposed", proof: described, state: "New" },
    items: [
      story({
        category: "Proposed",
        started: false,
        testCaseIds: [5],
        held: { inReview: [{ key: "pr", id: 9, title: "x", status: "completed", target: "main", item: 1 }] },
      }),
    ],
    tests: { points: [{ testCaseId: 5, passed: true, at: "2026-11-21T09:00:00Z" }] },
  });
  check(
    "track: work found on a story still New is flagged and its test passes don't count",
    heldTrack.heldItems?.join() === "1" &&
      heldTrack.stages[5].status === "open" &&
      heldTrack.stages[5].held?.length === 1 &&
      heldTrack.stages[7].status === "open" &&
      heldTrack.stages[7].held?.[0].key === "heldTests",
    heldTrack,
  );
  const unmapped = deliveryTrack({
    level: "requirement",
    root: { id: 1, category: "Proposed", proof: described, state: "New" },
    items: [story({ category: "Proposed", started: false })],
    tests: { points: [{ testCaseId: 77, passed: true, at: "2026-11-21T09:00:00Z" }] },
  });
  check(
    "track: a pass of a test case linked another way doesn't count while the story is New",
    unmapped.stages[7].status === "open" && unmapped.stages[7].held?.[0].key === "heldTests",
    unmapped.stages[7],
  );
  const heldStrip = renderToStaticMarkup(
    React.createElement(TrackStrip, {
      project: { collectionUri: "https://x/", id: "p", name: "p" } as any,
      track: heldTrack,
      initialOpen: "inReview",
    }),
  );
  check(
    "strip: the state comes first, the groups are named, and held work is shown as not counted",
    /New · not started/.test(heldStrip) &&
      /Work found, but the state is still New/.test(heldStrip) &&
      /Ready to start/.test(heldStrip) &&
      /Delivery/.test(heldStrip) &&
      /not counted until the work item/.test(heldStrip) &&
      /count only once the work item/.test(heldStrip),
    heldStrip,
  );
  check(
    "track: test results not read yet are unknown",
    deliveryTrack({ level: "requirement", root: { id: 1, category: "Resolved", proof: described }, items: [story()] }).stages[7].status ===
      "unknown",
  );

  check("text: tags and spaces don't count", !hasText("<div>&nbsp;</div>") && hasText("<p>Given a cart, when I pay</p>"));
  const ids = artifactIds([
    { rel: "ArtifactLink", url: "vstfs:///Git/PullRequestId/p%2Fr%2F42" },
    { rel: "ArtifactLink", url: "vstfs:///Build/Build/77" },
    { rel: "ArtifactLink", url: "vstfs:///ReleaseManagement/ReleaseEnvironment/p:5:9" },
    { rel: "ArtifactLink", url: "vstfs:///Git/Ref/p%2Fr%2FGBfeature%2Fcart" },
    { rel: "ArtifactLink", url: "vstfs:///Git/Commit/p%2Fr%2FA1B2C3D4E5F6" },
    { rel: "System.LinkTypes.Related", url: "https://x/_apis/wit/workItems/3" },
  ]);
  check(
    "links: pull request, build, release, branch and commit",
    ids.pullRequests.join() === "42" &&
      ids.builds.join() === "77" &&
      ids.releases === 1 &&
      ids.branches.join() === "feature/cart" &&
      ids.commits.join() === "a1b2c3d4e5f6",
    ids,
  );
}

// ---- Proof from the item's records ----
{
  const categoryOf = (state: string) =>
    ({ new: "Proposed", active: "InProgress", resolved: "Resolved", closed: "Completed" })[state.toLowerCase()] || "Proposed";
  const history: Revision[] = [
    {
      by: "Ana",
      at: "2026-11-01T09:00:00Z",
      fields: { "System.State": { newValue: "New" }, "System.Description": { newValue: "<p>Pay by card at checkout, quickly</p>" } },
    },
    {
      by: "Bo",
      at: "2026-11-02T09:00:00Z",
      fields: { "Microsoft.VSTS.Common.AcceptanceCriteria": { newValue: "Given a cart, when I pay, then it's paid" } },
      added: [{ rel: "Microsoft.VSTS.Common.TestedBy-Forward", url: "https://x/_apis/wit/workItems/5" }],
    },
    {
      by: "Cem",
      at: "2026-11-03T09:00:00Z",
      fields: { "System.State": { oldValue: "New", newValue: "Active" }, "System.BoardColumn": { newValue: "Doing" } },
    },
    { by: "Cem", at: "2026-11-05T09:00:00Z", fields: { "System.State": { oldValue: "Active", newValue: "Closed" } } },
  ];
  const facts: ItemFacts = {
    id: 1,
    type: "User Story",
    category: "Completed",
    fields: {
      "System.State": "Closed",
      "System.BoardColumn": "Doing",
      "Microsoft.VSTS.Common.AcceptanceCriteria": "Given a cart, when I pay, then it's paid",
      "Microsoft.VSTS.Scheduling.StoryPoints": 3,
    },
    relations: [
      { rel: "Microsoft.VSTS.Common.TestedBy-Forward", url: "https://x/_apis/wit/workItems/5" },
      { rel: "Microsoft.VSTS.Common.TestedBy-Forward", url: "https://x/_apis/wit/workItems/6" },
    ],
    history,
    categoryOf,
    sizeField: "Microsoft.VSTS.Scheduling.StoryPoints",
    testCases: new Map([
      [5, { title: "Pay by card", category: "InProgress" }],
      [6, { title: "Old case", category: "Removed" }],
    ]),
    delivery: {
      pullRequests: [
        { id: 31, title: "Card", status: "completed", target: "main", created: "2026-11-03T10:00:00Z", closed: "2026-11-04T10:00:00Z" },
        { id: 32, title: "Draft", status: "active", draft: true, target: "main", created: "2026-11-04T11:00:00Z" },
        { id: 33, title: "Gone", status: "abandoned", target: "main", created: "2026-11-02T11:00:00Z" },
      ],
      reach: [
        { name: "Test", result: "succeeded", at: "2026-11-04T12:00:00Z", source: "shop-ci 7", url: "https://x/build/7" },
        { name: "Production", result: "failed", at: "2026-11-04T13:00:00Z", source: "shop-ci 7" },
      ],
    },
  };
  const item = itemProof(facts);
  check(
    "proof: criteria with who wrote it and when",
    item.proof.refined?.[0].by === "Bo" && item.proof.refined?.[0].at === "2026-11-02T09:00:00Z",
    item.proof.refined,
  );
  check("proof: size from the size field", item.proof.estimated?.[0].key === "size", item.proof.estimated);
  check(
    "proof: linked test cases, leaving removed ones out, with who linked them",
    item.proof.testsReady?.length === 1 && item.proof.testsReady[0].by === "Bo",
    item.proof.testsReady,
  );
  check(
    "proof: the start is the first move to an active state in the history",
    item.proof.inProgress?.length === 1 && item.proof.inProgress[0].key === "moved" && item.proof.inProgress[0].by === "Cem",
    item.proof.inProgress,
  );
  check(
    "proof: review counts the merged pull request, not the draft or the abandoned one",
    item.proof.inReview?.map((entry) => (entry.key === "pr" ? entry.id : 0)).join() === "31",
    item.proof.inReview,
  );
  check(
    "proof: deployed only where a deployment succeeded, with its link",
    item.proof.deployed?.length === 1 && item.proof.deployed[0].url === "https://x/build/7",
    item.proof.deployed,
  );
  check("proof: done with the move into the done state", item.proof.done?.[0].at === "2026-11-05T09:00:00Z", item.proof.done);
  check(
    "proof: the board column is context with its date",
    item.board?.key === "board" && item.board.at === "2026-11-03T09:00:00Z",
    item.board,
  );
  check("proof: the change reached an environment after its last merge", item.changeDeployedAt === "2026-11-04T12:00:00Z", item);
  check(
    "proof: shaped from the description's history",
    shapedProof({ "System.Description": "<p>Pay by card at checkout, quickly</p>" }, history, 1)[0]?.by === "Ana",
  );

  const nothing = itemProof({
    ...facts,
    category: "InProgress",
    fields: {},
    relations: [],
    history: [],
    delivery: undefined,
    deliveryUnread: true,
  });
  check(
    "proof: an unread delivery is unknown; a state isn't guessed",
    nothing.unknown?.inReview === "access" && nothing.unknown?.deployed === "access" && !nothing.proof.done && !nothing.proof.inProgress,
    nothing,
  );
  const imported = itemProof({
    ...facts,
    history: [{ created: true, by: "Ana", at: "2026-11-01T09:00:00Z", fields: { "System.State": { newValue: "Closed" } } }],
  });
  check(
    "proof: an item created as done says so rather than claiming a move",
    imported.proof.done?.[0].key === "moved" &&
      imported.proof.done[0].created === true &&
      !imported.proof.inProgress?.some((entry) => entry.key === "moved"),
    imported.proof,
  );
  const branchOnly = itemProof({
    ...facts,
    category: "Proposed",
    history: [],
    relations: [{ rel: "ArtifactLink", url: "vstfs:///Git/Ref/p%2Fr%2FGBfeature%2Fcard" }],
    delivery: { pullRequests: [], reach: [] },
  });
  check(
    "proof: a linked branch on a story still New doesn't prove the start; it is held and shown",
    !branchOnly.proof.inProgress && branchOnly.started === false && branchOnly.held?.inProgress?.[0].key === "branch",
    branchOnly,
  );
  const branchActive = itemProof({
    ...facts,
    category: "InProgress",
    history: [],
    relations: [{ rel: "ArtifactLink", url: "vstfs:///Git/Ref/p%2Fr%2FGBfeature%2Fcard" }],
    delivery: { pullRequests: [], reach: [] },
  });
  check(
    "proof: in progress without the move in its history: the branch is context, not proof",
    !branchActive.proof.inProgress && branchActive.context?.inProgress?.[0].key === "branch",
    branchActive,
  );
  const newWithPr = itemProof({
    ...facts,
    category: "Proposed",
    fields: { ...facts.fields, "System.State": "New" },
    history: [history[0]],
  });
  check(
    "proof: a merged pull request and a deployment while the story is New are held, not counted",
    !newWithPr.proof.inReview &&
      !newWithPr.proof.deployed &&
      newWithPr.held?.inReview?.length === 1 &&
      newWithPr.held?.deployed?.length === 1 &&
      newWithPr.state === "New" &&
      newWithPr.stateAt === "2026-11-01T09:00:00Z",
    newWithPr,
  );
  check(
    "proof: a deployment before the latest merge doesn't count as the change's",
    changeDeployedAt({
      pullRequests: [{ id: 1, title: "", status: "completed", target: "main", created: "2026-11-01", closed: "2026-11-10T00:00:00Z" }],
      reach: [{ name: "Test", result: "succeeded", at: "2026-11-09T00:00:00Z", source: "" }],
    }) === "notDeployed",
  );
  check(
    "proof: a later deployment to an environment reached before counts, not only the first one there",
    changeDeployedAt({
      pullRequests: [{ id: 1, title: "", status: "completed", target: "main", created: "2026-11-01", closed: "2026-11-10T00:00:00Z" }],
      reach: [{ name: "Test", result: "succeeded", at: "2026-11-09T00:00:00Z", source: "" }],
      deployments: [{ at: "2026-11-09T00:00:00Z" }, { at: "2026-11-12T00:00:00Z" }],
    }) === "2026-11-12T00:00:00Z",
  );
  check(
    "proof: nothing merged leaves no cutoff",
    changeDeployedAt({ pullRequests: [], reach: [{ name: "Test", result: "succeeded", at: "2026-11-09T00:00:00Z", source: "" }] }) ===
      undefined,
  );
  const unreadCases = itemProof({ ...facts, testCases: new Map() });
  check(
    "proof: test cases that couldn't be read don't prove Tests ready; it is unknown",
    !unreadCases.proof.testsReady && unreadCases.unknown?.testsReady === "access",
    unreadCases,
  );
  const noHistory = itemProof({ ...facts, relations: [], delivery: { pullRequests: [], reach: [] }, history: undefined });
  check(
    "proof: without the history, Done and In progress are unknown, never taken from the state now",
    !noHistory.proof.done && noHistory.unknown?.done === "history" && noHistory.unknown?.inProgress === "history",
    noHistory,
  );
  const noMove = itemProof({ ...facts, history: [history[0], history[1]] });
  check("proof: done now with no move in the history is unknown", !noMove.proof.done && noMove.unknown?.done === "history", noMove);
  const backToNew = itemProof({
    ...facts,
    category: "Proposed",
    history: [
      ...history.slice(0, 3),
      { by: "Cem", at: "2026-11-06T09:00:00Z", fields: { "System.State": { oldValue: "Active", newValue: "New" } } },
    ],
  });
  check(
    "proof: an item moved back to New holds its earlier start rather than counting it",
    !backToNew.proof.inProgress && backToNew.held?.inProgress?.[0].key === "moved" && backToNew.stateAt === "2026-11-06T09:00:00Z",
    backToNew,
  );
  const activeWithBranch = itemProof({
    ...facts,
    category: "InProgress",
    relations: [...(facts.relations || []), { rel: "ArtifactLink", url: "vstfs:///Git/Ref/p%2Fr%2FGBfeature%2Fcard" }],
  });
  check(
    "proof: a linked branch stays visible as context when the state move proves the start",
    activeWithBranch.proof.inProgress?.[0].key === "moved" && activeWithBranch.context?.inProgress?.some((entry) => entry.key === "branch"),
    activeWithBranch,
  );
  const cut = Object.assign([...history], { truncated: true });
  check(
    "proof: with a history cut short, the state date comes from the state change date field",
    stateSince({ "System.State": "Closed", "Microsoft.VSTS.Common.StateChangeDate": "2026-12-01T00:00:00Z" }, cut).stateAt ===
      "2026-12-01T00:00:00Z" && stateSince({ "System.State": "Closed" }, cut).stateAt === undefined,
  );
  const prUnread = itemProof({
    ...facts,
    category: "InProgress",
    history: [],
    relations: [{ rel: "ArtifactLink", url: "vstfs:///Git/PullRequestId/p%2Fr%2F42" }],
    delivery: undefined,
    deliveryUnread: true,
  });
  check(
    "proof: a linked pull request whose details can't be read is shown with In progress, not counted",
    !prUnread.proof.inProgress && prUnread.context?.inProgress?.[0].key === "prLinked" && prUnread.unknown?.inReview === "access",
    prUnread.proof,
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
  noteVisit("p1", "u1", 5, 10_000);
  noteVisit("p1", "u1", 5, 10_000 + SAME_VISIT + 1);
  check(
    "visits: stored per person, project and item",
    visitOf("p1", "u1", 5)?.previous === 10_000 && visitOf("p2", "u1", 5) === undefined && visitOf("p1", "u2", 5) === undefined,
  );
  check(
    "fields: bookkeeping is quiet",
    quietField("System.ChangedDate") && quietField("System.AttachedFileCount") && !quietField("System.State"),
  );
  check("values: names and text", valueText({ displayName: "Ana" }) === "Ana" && valueText("<p>a&nbsp;&amp;b</p>") === "a &b");
  check("values: an escaped entity stays text, it is not decoded twice", valueText("&amp;lt;b&amp;gt;") === "&lt;b&gt;");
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
  203: { "System.Title": "Vouchers", "System.WorkItemType": "User Story", "System.State": "Resolved" },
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
  // Merged with no build linked: the run after the merge counts only because its changes hold the merge commit.
  203: [{ rel: "ArtifactLink", url: "vstfs:///Git/PullRequestId/p%2Fr%2F33" }],
};
let failTimelines = false;
(globalThis as any).fetch = async (url: string) => {
  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
  if (failTimelines && url.includes("/timeline")) return json({ message: "No access" }, 403);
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
  if (url.includes("git/pullrequests/33"))
    return json({
      pullRequestId: 33,
      title: "Vouchers",
      status: "completed",
      creationDate: ago(40),
      closedDate: ago(30),
      sourceRefName: "refs/heads/vouchers",
      targetRefName: "refs/heads/main",
      repository: { id: "r1", name: "shop" },
      lastMergeCommit: { commitId: "abc123def" },
    });
  if (url.includes("build/builds?"))
    return json({
      value: [
        {
          id: 69,
          buildNumber: "20261129.0",
          result: "succeeded",
          sourceVersion: "eee",
          queueTime: ago(31),
          definition: { id: 1, name: "shop-ci" },
        },
        {
          id: 70,
          buildNumber: "20261129.1",
          result: "succeeded",
          sourceVersion: "fff",
          queueTime: ago(29),
          finishTime: ago(28),
          definition: { id: 1, name: "shop-ci" },
        },
      ],
    });
  if (url.includes("build/builds/70/changes")) return json({ value: [{ id: "ABC123DEF" }] });
  if (url.includes("build/builds/70/timeline"))
    return json({ records: [{ id: "b", type: "Stage", name: "Deploy to Test", result: "succeeded", order: 1, finishTime: ago(27) }] });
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

  const own = await loadTrack(ctx.project, 201, "requirement");
  const ownTrack = deliveryTrack(own.input);
  const proofOf = (id: StageId) => ownTrack.stages.find((stage) => stage.id === id)!;
  check(
    "load track: started from the history, in review and deployed from the delivery records",
    proofOf("inProgress").proofs[0]?.key === "moved" &&
      proofOf("inProgress").proofs[0]?.by === "Ana" &&
      proofOf("inReview").status === "done" &&
      proofOf("deployed")
        .proofs.map((entry) => (entry.key === "deploy" ? entry.environment : ""))
        .join() === "Test" &&
      proofOf("done").status === "open",
    ownTrack.stages,
  );
  const merged = deliveryTrack((await loadTrack(ctx.project, 203, "requirement")).input);
  const deployed = merged.stages.find((stage) => stage.id === "deployed")!;
  check(
    "load track: the run after a merge counts only with the merge commit in its changes",
    deployed.status === "done" && deployed.proofs[0]?.key === "deploy" && deployed.proofs[0].source === "shop-ci 20261129.1",
    deployed,
  );
  failTimelines = true;
  const noStages = deliveryTrack((await loadTrack(ctx.project, 203, "requirement")).input);
  failTimelines = false;
  check(
    "load track: a run whose deployment stages can't be read leaves Deployed unknown, not missing",
    noStages.stages[6].status === "unknown" && noStages.stages[6].reason === "access",
    noStages.stages[6],
  );
  const portfolio = await loadTrack(ctx.project, 200, "portfolio", [
    { id: 201, category: "Completed" },
    { id: 202, category: "InProgress" },
  ] as any);
  const portfolioTrack = deliveryTrack(portfolio.input);
  check(
    "load track: a Feature counts review across its story and bug",
    portfolioTrack.stages[5].done === 2 && portfolioTrack.stages[6].done === 1 && portfolioTrack.stages[6].missing.join() === "202",
    portfolioTrack.stages,
  );
  const proofStrip = renderToStaticMarkup(
    React.createElement(TrackStrip, { project: ctx.project, track: ownTrack, initialOpen: "deployed" }),
  );
  check(
    "strip: an open stage shows its proof with a link",
    /Deployed to Test/.test(proofStrip) && /dtrack-proof/.test(proofStrip),
    proofStrip,
  );

  const strip = renderToStaticMarkup(
    React.createElement(TrackStrip, {
      project: ctx.project,
      track: deliveryTrack({ level: "requirement", root: { id: 1, category: "Proposed", proof: [] }, items: [story({ proof: {} })] }),
      actionLabel: "Improve",
      onAction: () => undefined,
    }),
  );
  check(
    "strip: stages, next and its button",
    /Delivery track/.test(strip) &&
      /Ready to start: 0 of 4\. Missing: Shaped\./.test(strip) &&
      /Write a description/.test(strip) &&
      /dtrack-next/.test(strip) &&
      />Improve</.test(strip),
    strip,
  );

  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.stdout.write("", () => process.exit(failures ? 1 : 0));
})();
