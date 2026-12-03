import { executeTool } from "../../src/assistant/agent";
import {
  cleanSession,
  cleanVote,
  inviteSessions,
  newKeys,
  openVote,
  PokerSession,
  sealVote,
  summarizeVotes,
  votePayload,
} from "../../src/features/poker/poker";
import {
  castVote,
  changeSession,
  closeSession,
  dismissedInvites,
  dismissInvite,
  loadPoker,
  revealVotes,
} from "../../src/features/poker/pokerStore";
import { assessPullRequest, PullRequestFacts } from "../../src/features/pullRequests/prRisk";
import { store, user } from "../stubs/sdkPoker.js";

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
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}
async function throws(run: () => Promise<unknown>, pattern: RegExp): Promise<boolean> {
  try {
    await run();
    return false;
  } catch (error) {
    return pattern.test(error instanceof Error ? error.message : String(error));
  }
}
const as = (id: string, name: string) => {
  user.id = id;
  user.name = name;
  user.displayName = name;
};
const vote = (userId: string, name: string, value: string, note?: string) => ({ userId, name, value, note });

(async () => {
  // Sealed votes
  const keys = await newKeys();
  const other = await newKeys();
  const sealed = await sealVote(keys.publicKey, { value: "8", note: "API not ready" });
  // Base64 ciphertext can contain "API" by chance, so look for text with characters base64 never uses.
  check(
    "a sealed vote hides the value and note",
    !sealed.includes("API not ready") && !sealed.includes('"value"') && !atob(sealed).includes("API not ready") && sealed.length > 300,
  );
  const opened = await openVote(keys.privateKey, sealed);
  check("the facilitator's key opens it", opened.value === "8" && opened.note === "API not ready", opened);
  check("another key can't open it", await throws(() => openVote(other.privateKey, sealed), /./));
  const longNote = "ğüşİçö".repeat(40);
  check("a long note is shortened to fit one block", votePayload({ value: "13", note: longNote }).length <= 190);
  const openedLong = await openVote(keys.privateKey, await sealVote(keys.publicKey, { value: "13", note: longNote }));
  check(
    "the value survives a shortened note",
    openedLong.value === "13" && !!openedLong.note && longNote.startsWith(openedLong.note),
    openedLong,
  );

  // Summaries
  const spread = summarizeVotes(
    [vote("a", "A", "3"), vote("b", "B", "5"), vote("c", "C", "5"), vote("d", "D", "13", "migration"), vote("e", "E", "?")],
    "fibonacci",
  );
  check(
    "spread: range, average, suggestion",
    spread.min === "3" && spread.max === "13" && spread.average === 6.5 && spread.suggestion === "5" && !spread.consensus,
    spread,
  );
  check(
    "spread: highest and lowest voters",
    spread.high.map((item) => item.name).join() === "D" && spread.low.map((item) => item.name).join() === "A",
  );
  check("a tie suggests the larger value", summarizeVotes([vote("a", "A", "3"), vote("b", "B", "5")], "fibonacci").suggestion === "5");
  const same = summarizeVotes([vote("a", "A", "5"), vote("b", "B", "5"), vote("c", "C", "?")], "fibonacci");
  check("consensus ignores ?", same.consensus && same.high.length === 0 && same.low.length === 0);
  const shirts = summarizeVotes([vote("a", "A", "M"), vote("b", "B", "XL")], "tshirt");
  check("t-shirt sizes have no average", shirts.average === undefined && shirts.min === "M" && shirts.max === "XL");
  const confidence = summarizeVotes([vote("a", "A", "4"), vote("b", "B", "2", "QA is short"), vote("c", "C", "5")], "confidence");
  check(
    "confidence: average and concerns",
    confidence.average === 3.7 && confidence.concerns.map((item) => item.name).join() === "B" && confidence.suggestion === undefined,
    confidence,
  );
  check("no votes", summarizeVotes([], "fibonacci").consensus === false);

  // Stored data is cleaned
  const raw = {
    id: "abc123",
    type: "session",
    kind: "poker",
    title: "S",
    deck: "fibonacci",
    facilitator: { id: "u1", name: "Ayşe" },
    publicKey: {},
    createdAt: "2026-11-08",
    current: 9,
    items: [
      {
        key: "1",
        workItemId: 5,
        title: "x",
        readiness: ["noDescription"],
        round: 1,
        references: [{ id: 7, title: { bad: true }, value: 3 }, { id: "nope" }],
      },
    ],
  };
  const clean = cleanSession(raw)!;
  check(
    "session: current is clamped and references are plain text",
    clean.current === 0 &&
      clean.items[0].references.length === 1 &&
      clean.items[0].references[0].title === "" &&
      clean.items[0].references[0].value === "",
    clean.items[0].references,
  );
  check(
    "session: bad ids, decks, and empty sessions are refused",
    !cleanSession({ ...raw, id: "../x" }) &&
      !cleanSession({ ...raw, deck: "tarot" }) &&
      !cleanSession({ ...raw, items: [] }) &&
      !cleanSession({ ...raw, type: "vote" }),
  );
  check(
    "votes need a sealed value",
    !cleanVote({ type: "vote", userId: "u1" }) && !!cleanVote({ type: "vote", userId: "u1", sealed: "x", sessionId: "s" }),
  );

  // Pull request risk
  const facts = (change: Partial<PullRequestFacts>): PullRequestFacts => ({
    files: [
      { path: "/src/cart/total.ts", changeType: "edit" },
      { path: "/src/cart/total.test.ts", changeType: "edit" },
    ],
    linkedWorkItems: 1,
    description: "Rounds totals to two decimals before tax.",
    votes: [],
    checks: [{ name: "Build", status: "approved (required)" }],
    activeComments: 0,
    ...change,
  });
  const low = assessPullRequest(facts({}));
  check(
    "risk: small, tested, linked is low",
    low.level === "low" && low.reasons.length === 0 && low.summary.tests === 1 && low.summary.areas[0] === "src/cart",
    low,
  );
  const medium = assessPullRequest(facts({ files: [{ path: "/src/cart/total.ts", changeType: "edit" }], linkedWorkItems: 0 }));
  check(
    "risk: untested and unlinked is medium",
    medium.level === "medium" && medium.reasons.join() === "noTests,noWorkItem",
    medium.reasons,
  );
  const high = assessPullRequest(
    facts({
      files: [
        { path: "/src/auth/AuthService.cs", changeType: "edit" },
        { path: "/db/migrations/0042_cards.sql", changeType: "add" },
        { path: "/azure-pipelines.yml", changeType: "edit" },
      ],
      description: "",
      mergeStatus: "conflicts",
      votes: [10, -10],
      checks: [{ name: "Build", status: "rejected (required)" }],
      activeComments: 2,
    }),
  );
  check(
    "risk: auth, migrations, conflicts, rejection is high",
    high.level === "high" &&
      [
        "security",
        "database",
        "infrastructure",
        "noTests",
        "noDescription",
        "checksFailing",
        "rejected",
        "conflicts",
        "openComments",
      ].every((reason) => high.reasons.includes(reason as any)),
    high.reasons,
  );
  const docs = assessPullRequest(
    facts({
      files: [
        { path: "/docs/authors.md", changeType: "edit" },
        { path: "/README.md", changeType: "edit" },
      ],
    }),
  );
  check(
    "risk: 'authors' and docs aren't security or untested code",
    !docs.reasons.includes("security") && !docs.reasons.includes("noTests"),
    docs.reasons,
  );
  const big = assessPullRequest(
    facts({
      files: Array.from({ length: 35 }, (_, index) => ({ path: `/src/a/f${index}.ts`, changeType: index < 7 ? "delete" : "edit" })),
    }),
  );
  check(
    "risk: many files and deletes",
    big.reasons.includes("manyFiles") && big.reasons.includes("deletes") && big.summary.deleted === 7,
    big.reasons,
  );
  check(
    "risk: lock files count as dependencies",
    assessPullRequest(facts({ files: [{ path: "/package-lock.json", changeType: "edit" }] })).reasons.includes("dependencies"),
  );

  // The tool and the shared session, against a fake Azure DevOps
  const fieldList = [
    ["System.Id", "ID"],
    ["System.Title", "Title"],
    ["System.WorkItemType", "Work Item Type"],
    ["System.State", "State"],
    ["System.Description", "Description"],
    ["System.ChangedDate", "Changed Date"],
    ["System.AssignedTo", "Assigned To"],
    ["Microsoft.VSTS.Common.AcceptanceCriteria", "Acceptance Criteria"],
    ["Microsoft.VSTS.Scheduling.StoryPoints", "Story Points"],
  ].map(([referenceName, name]) => ({ referenceName, name }));
  const items: Record<number, Record<string, unknown>> = {
    1: {
      "System.Title": "Store card token for checkout",
      "System.Description": "",
      "System.WorkItemType": "User Story",
      "System.State": "New",
    },
    2: {
      "System.Title": "Show order history page",
      "System.Description": "<p>Customers see their last 50 orders with status and totals.</p>",
      "Microsoft.VSTS.Common.AcceptanceCriteria": "<p>Given a customer with orders, they see them newest first.</p>",
      "System.WorkItemType": "User Story",
      "System.State": "New",
      "Microsoft.VSTS.Scheduling.StoryPoints": 3,
    },
    3: {
      "System.Title": "Fix",
      "System.Description": "<p>Something about the payment page is broken.</p>",
      "System.WorkItemType": "Bug",
      "System.State": "New",
    },
    10: { "System.Title": "Store card token for refunds", "Microsoft.VSTS.Scheduling.StoryPoints": 5 },
    11: { "System.Title": "Export invoices as PDF", "Microsoft.VSTS.Scheduling.StoryPoints": 8 },
  };
  let referenceQuery = "";
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
    if (url.includes("/_apis/wit/fields")) return json({ value: fieldList });
    if (url.includes("/_apis/wit/workitemtypes")) {
      const states = [
        { name: "New", category: "Proposed" },
        { name: "Active", category: "InProgress" },
        { name: "Closed", category: "Completed" },
      ];
      return json({
        value: [
          { name: "User Story", states },
          { name: "Bug", states },
          { name: "Task", states },
        ],
      });
    }
    if (url.includes("/_apis/wit/wiql")) {
      referenceQuery = JSON.parse(String(init.body)).query;
      return json({ workItems: [{ id: 10 }, { id: 11 }] });
    }
    const batch = /\/_apis\/wit\/workitems\?ids=([\d,]+)/.exec(decodeURIComponent(url));
    if (batch) {
      return json({
        value: batch[1]
          .split(",")
          .map(Number)
          .filter((id) => items[id])
          .map((id) => ({ id, rev: 1, url: "", fields: { "System.Id": id, ...items[id] } })),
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
    fields: {},
  };
  as("u1", "Ayşe");
  const result = JSON.parse(await executeTool(ctx, "start_planning_poker", { title: "Sprint 15 estimation", ids: [1, 2, 3, 99] }));
  if (result.error) console.log("tool error:", result.error);
  check(
    "tool: a session with the found items",
    typeof result.sessionId === "string" && result.items.length === 3 && result.deck === "fibonacci" && result.field === "Story Points",
    result,
  );
  check(
    "tool: reference query uses the estimate field and done states",
    referenceQuery.includes("[Microsoft.VSTS.Scheduling.StoryPoints] > 0") &&
      referenceQuery.includes("'Closed'") &&
      referenceQuery.includes("'User Story'"),
    referenceQuery,
  );
  const readiness = Object.fromEntries(result.items.map((item: any) => [item.id, item.readiness]));
  check(
    "tool: readiness per item",
    readiness[1].join() === "noDescription,noAcceptanceCriteria" && readiness[2].length === 0 && readiness[3].includes("vagueTitle"),
    readiness,
  );
  check(
    "tool: similar finished stories as reference",
    result.items[0].references.length === 1 && result.items[0].references[0].id === 10 && result.items[0].references[0].value === "5",
    result.items[0].references,
  );
  const sharedKeys = [...store.keys()];
  check(
    "the session is shared, the private key is personal",
    sharedKeys.some((name) => name === `shared|strideai-poker-p1|${result.sessionId}`) &&
      sharedKeys.some((name) => name === `user:u1|strideai-poker-keys|${result.sessionId}`),
    sharedKeys,
  );
  check(
    "no private key in shared data",
    !JSON.stringify([...store.entries()].filter(([name]) => name.startsWith("shared|"))).includes('"d":'),
  );

  const id = result.sessionId as string;
  let session = (await loadPoker("p1")).sessions.find((item) => item.id === id) as PokerSession;
  check("item 2 shows its current estimate", session.items[1].current === "3");
  const target = { itemKey: session.items[0].key, round: 1 };
  await castVote("p1", id, target, { id: "u1", name: "Ayşe" }, { value: "5" });
  as("u2", "Can");
  await castVote("p1", id, target, { id: "u2", name: "Can" }, { value: "13", note: "Token vault is new to us" });
  as("u3", "Deniz");
  await castVote("p1", id, target, { id: "u3", name: "Deniz" }, { value: "3" });
  await castVote("p1", id, target, { id: "u3", name: "Deniz" }, { value: "5", note: "changed my mind" });
  const votes = (await loadPoker("p1")).votes.filter((item) => item.sessionId === id);
  check(
    "one sealed vote per person; voting again replaces it",
    votes.length === 3 && !JSON.stringify(votes).includes("Token vault") && !JSON.stringify(votes).includes("changed my mind"),
    votes.length,
  );
  as("u2", "Can");
  check("only the facilitator can reveal", await throws(() => revealVotes("p1", id), /Only the person who started/));
  as("u1", "Ayşe");
  session = await revealVotes("p1", id);
  const revealed = session.items[0].revealed!;
  const byName = Object.fromEntries(revealed.votes.map((item) => [item.name, item]));
  check(
    "reveal opens every vote",
    revealed.round === 1 &&
      revealed.votes.length === 3 &&
      byName.Can.value === "13" &&
      byName.Can.note === "Token vault is new to us" &&
      byName.Deniz.value === "5" &&
      byName.Deniz.note === "changed my mind",
    revealed,
  );
  as("u4", "Elif");
  check(
    "no votes after the reveal",
    await throws(() => castVote("p1", id, target, { id: "u4", name: "Elif" }, { value: "8" }), /moved on/),
  );
  as("u1", "Ayşe");
  await changeSession("p1", id, (latest) => ({
    ...latest,
    items: latest.items.map((entry, index) => (index === 0 ? { ...entry, round: 2, revealed: undefined } : entry)),
  }));
  check("old rounds are refused", await throws(() => castVote("p1", id, target, { id: "u1", name: "Ayşe" }, { value: "8" }), /moved on/));
  await castVote("p1", id, { ...target, round: 2 }, { id: "u1", name: "Ayşe" }, { value: "8" });
  const round2 = await revealVotes("p1", id);
  check(
    "a new round reveals only its own votes",
    round2.items[0].revealed!.round === 2 &&
      round2.items[0].revealed!.votes.length === 1 &&
      round2.items[0].revealed!.votes[0].value === "8",
  );
  await Promise.all([
    changeSession("p1", id, (latest) => ({
      ...latest,
      items: latest.items.map((entry, index) => (index === 0 ? { ...entry, agreed: "8" } : entry)),
    })),
    changeSession("p1", id, (latest) => ({ ...latest, current: 1 })),
  ]);
  session = (await loadPoker("p1")).sessions.find((item) => item.id === id) as PokerSession;
  check("two changes at once are both kept", session.items[0].agreed === "8" && session.current === 1, {
    agreed: session.items[0].agreed,
    current: session.current,
  });
  await closeSession("p1", id);
  const after = await loadPoker("p1");
  check(
    "closing ends the session and removes votes and the key",
    after.sessions.find((item) => item.id === id)?.closed === true &&
      !after.votes.some((item) => item.sessionId === id) &&
      ![...store.keys()].some((name) => name.includes(`strideai-poker-keys|${id}`)),
  );

  const ended = after.sessions.find((item) => item.id === id) as PokerSession;
  const now = Date.parse(ended.createdAt) + 60_000;
  const open: PokerSession = { ...ended, id: "open1", closed: false, items: [{ ...ended.items[0], agreed: undefined }] };
  const agreed: PokerSession = { ...ended, id: "agreed1", closed: false, items: ended.items.map((item) => ({ ...item, agreed: "5" })) };
  const old: PokerSession = { ...open, id: "old1", createdAt: new Date(now - 8 * 86_400_000).toISOString() };
  const invites = (options: { dismissed?: string[]; open?: string }) =>
    inviteSessions([ended, open, agreed, old], { now, ...options }).map((item) => item.id);
  check("invites leave out ended, fully agreed and week-old sessions", invites({}).join() === "open1", invites({}));
  check("an invite this person opened stays until the session ends", invites({ open: "agreed1" }).sort().join() === "agreed1,open1");
  const newer = [1, 2, 3].map((n) => ({ ...open, id: `new${n}`, createdAt: new Date(now - n * 1000).toISOString() }));
  const withNewer = inviteSessions([agreed, old, ...newer], { now, open: "agreed1" }).map((item) => item.id);
  check("an opened invite keeps its place among newer ones", withNewer.includes("agreed1") && withNewer.length === 3, withNewer);
  const oldOpened = inviteSessions([old], { now, open: "old1" }).map((item) => item.id);
  check("an opened invite stays past the week", oldOpened.join() === "old1", oldOpened);
  const realStorage = (globalThis as any).localStorage;
  (globalThis as any).localStorage = undefined;
  check("closing a second invite without storage keeps the first closed", dismissInvite("p3", "b", ["a"]).join() === "a,b");
  (globalThis as any).localStorage = realStorage;
  check("a closed invite stays closed", invites({ dismissed: dismissInvite("p1", "open1") }).length === 0);
  check("closed invites are kept per project", dismissedInvites("p1").includes("open1") && !dismissedInvites("p2").length);

  const confidenceVote = JSON.parse(
    await executeTool(ctx, "start_planning_poker", { title: "PI 3", kind: "confidence", topic: "PI 3 plan" }),
  );
  check(
    "tool: a confidence vote",
    confidenceVote.kind === "confidence" && confidenceVote.deck === "confidence" && confidenceVote.items[0].title === "PI 3 plan",
    confidenceVote,
  );
  const tooMany = JSON.parse(
    await executeTool(ctx, "start_planning_poker", { title: "Big", ids: Array.from({ length: 21 }, (_, index) => index + 1) }),
  );
  const none = JSON.parse(await executeTool(ctx, "start_planning_poker", { title: "Empty", ids: [] }));
  const badField = JSON.parse(await executeTool(ctx, "start_planning_poker", { title: "X", ids: [1], field: "Banana" }));
  const missing = JSON.parse(await executeTool(ctx, "start_planning_poker", { title: "X", ids: [404] }));
  check(
    "tool: limits and bad input",
    /up to 20/.test(tooMany.error) &&
      /work items to estimate/.test(none.error) &&
      /Banana/.test(badField.error) &&
      /None of these/.test(missing.error),
    [tooMany, none, badField, missing],
  );
  const shirts2 = JSON.parse(await executeTool(ctx, "start_planning_poker", { title: "Sizes", ids: [1], deck: "tshirt" }));
  check("tool: t-shirt sizes skip numeric references", shirts2.deck === "tshirt" && shirts2.items[0].references.length === 0);

  // Azure DevOps Server over plain http: the browser has no WebCrypto.
  const webCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { value: { getRandomValues: (array: Uint8Array) => array }, configurable: true });
  const insecure = JSON.parse(await executeTool(ctx, "start_planning_poker", { title: "Sprint 16", ids: [1] }));
  const sealing = await sealVote({}, { value: "5" }).then(
    () => "sealed",
    (error) => String(error),
  );
  if (webCrypto) Object.defineProperty(globalThis, "crypto", webCrypto);
  check("http: starting a session explains that HTTPS is needed", /https:\/\//.test(insecure.error), insecure);
  check("http: voting explains it too, instead of a TypeError", /https:\/\//.test(sealing) && !/TypeError/.test(sealing), sealing);

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
