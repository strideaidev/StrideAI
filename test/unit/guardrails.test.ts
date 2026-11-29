// Guardrails: risk of each change, the project's policy, the hourly limit, what a proposal is based on, and undo.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiMessage } from "../../src/assistant/chatClient";
import {
  allowedTools,
  assessRisk,
  blockedBy,
  blockedOutput,
  overHourlyLimit,
  readsBefore,
  recentApprovals,
} from "../../src/assistant/guardrails";
import { applyUndo, captureUndo, changedFields, snapshotBefore } from "../../src/assistant/undo";
import { TOOLS } from "../../src/assistant/agent";
import { ApprovalCard } from "../../src/chat/approvalCard";
import { AgentContext } from "../../src/assistant/toolkit";
import { DEFAULT_SAFETY, normalizeSafety, SafetySettings } from "../../src/settings/settingsStore";

(globalThis as any).document = { documentElement: { lang: "en" } };

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

const keys = (name: string, args: Record<string, unknown>) => assessRisk(name, args).reasons.map((reason) => reason.key);

// ---------- Risk ----------

const deploy = assessRisk("decide_release_approval", { approvalId: 1, decision: "approve" });
check("risk: approving a deployment is high and irreversible", deploy.level === "high" && deploy.irreversible, deploy);
check("risk: rejecting a deployment is medium", assessRisk("decide_pipeline_approval", { decision: "reject" }).level === "medium");
check("risk: running a pipeline is high", assessRisk("run_pipeline", { pipeline: "Deploy" }).level === "high");
check("risk: a comment is low", assessRisk("add_work_item_comment", { id: 1, text: "hi" }).level === "low");

const few = assessRisk("update_work_items", { ids: [1, 2, 3], fields: { "System.Tags": "x" } });
check("risk: a small update is medium and can be undone", few.level === "medium" && few.undoable && !few.irreversible, few);
const bulk = assessRisk("update_work_items", { ids: Array.from({ length: 30 }, (_, i) => i + 1), fields: { "System.Tags": "x" } });
check(
  "risk: 25 or more items is a high-risk bulk change",
  bulk.level === "high" && keys("update_work_items", { ids: Array(30).fill(1) }).includes("riskBulk"),
);
check("risk: setting Removed is high", assessRisk("update_work_item", { id: 1, fields: { "System.State": "Removed" } }).level === "high");
check(
  "risk: closing many items is high, closing one is medium",
  assessRisk("update_work_items", { ids: [1, 2, 3, 4, 5], fields: { "System.State": "Closed" } }).level === "high" &&
    assessRisk("update_work_item", { id: 1, fields: { "system.state": "Done" } }).level === "medium",
);

check("risk: pushing to main is high", assessRisk("commit_changes", { branch: "main", changes: [] }).level === "high");
check("risk: pushing to release/1.2 is high", assessRisk("commit_changes", { branch: "release/1.2", changes: [] }).level === "high");
check(
  "risk: pushing to a feature branch is medium",
  assessRisk("commit_changes", { branch: "feature/login", changes: [] }).level === "medium",
);
check(
  "risk: deleting files is high",
  assessRisk("commit_changes", { branch: "feature/x", changes: [{ path: "/a", action: "delete" }] }).level === "high",
);
check("risk: appending to a wiki page is low", assessRisk("save_wiki_page", { path: "/A", content: "x", mode: "append" }).level === "low");
const replace = assessRisk("save_wiki_page", { path: "/A", content: "x" });
check("risk: replacing a wiki page is medium and can be undone", replace.level === "medium" && replace.undoable);
check("risk: irreversible changes say so", keys("cancel_pipeline_run", { id: 1 }).includes("riskIrreversible"));

// ---------- Policy ----------

const policy: SafetySettings = normalizeSafety({
  modes: { pipelines: "off", code: "managers", bogus: "off", comments: "weird" },
  maxPerHour: 3,
});
check(
  "policy: unknown kinds and modes are dropped",
  JSON.stringify(policy.modes) === JSON.stringify({ code: "managers", pipelines: "off" }),
  policy,
);
check("policy: defaults keep confirmation on and 30 per hour", DEFAULT_SAFETY.confirmHighRisk && normalizeSafety({}).maxPerHour === 30);
check(
  "policy: the hourly limit is kept between 0 and 500",
  normalizeSafety({ maxPerHour: 9999 }).maxPerHour === 500 && normalizeSafety({ maxPerHour: -4 }).maxPerHour === 0,
);
check("policy: a turned-off kind is blocked for everyone", blockedBy(policy, "run_pipeline", true) === "off");
check("policy: a managers-only kind is blocked for members", blockedBy(policy, "commit_changes", false) === "managers");
check("policy: managers may approve it", blockedBy(policy, "commit_changes", true) === undefined);
check("policy: reading is never blocked", blockedBy(policy, "list_pipeline_runs", false) === undefined);
const offered = allowedTools(TOOLS, policy, false).map((tool) => tool.function.name);
check(
  "policy: blocked tools aren't offered to the model",
  !offered.includes("run_pipeline") &&
    !offered.includes("commit_changes") &&
    offered.includes("update_work_item") &&
    offered.includes("list_pipeline_runs"),
);
check(
  "policy: the model hears why",
  JSON.parse(blockedOutput("off")).blocked === "off" && /administrators/.test(JSON.parse(blockedOutput("off")).error),
);

const now = Date.parse("2026-11-09T12:00:00Z");
const times = [now - 2 * 3600_000, now - 50 * 60_000, now - 10 * 60_000, now - 60_000];
check("hourly: only the last hour counts", recentApprovals(times, now).length === 3);
check("hourly: at the limit, one more is refused", overHourlyLimit(policy, times, now) && !overHourlyLimit(policy, times.slice(0, 3), now));
check("hourly: 0 means no limit", !overHourlyLimit({ ...policy, maxPerHour: 0 }, Array(100).fill(now), now));

// ---------- What a proposal is based on ----------

const call = (id: string, name: string, args: unknown = {}) => ({
  id,
  type: "function" as const,
  function: { name, arguments: JSON.stringify(args) },
});
const messages: ApiMessage[] = [
  { role: "user", content: "Earlier question" },
  { role: "assistant", content: null, tool_calls: [call("old", "get_work_item", { id: 1 })] },
  { role: "tool", tool_call_id: "old", content: "{}" },
  { role: "user", content: "Tidy the sprint" },
  { role: "assistant", content: null, tool_calls: [call("r1", "read_wiki_page", { path: "/Rules" }), call("s", "load_skills")] },
  { role: "tool", tool_call_id: "r1", content: "{}" },
  { role: "assistant", content: null, tool_calls: [call("r2", "get_work_item", { id: 7 }), call("w", "update_work_items", { ids: [7] })] },
];
const reads = readsBefore(messages, "w").map((read) => read.name);
check("based on: only reads since the person's last message", reads.join() === "read_wiki_page,get_work_item", reads);
check("based on: unknown calls have nothing", readsBefore(messages, "nope").length === 0);

// ---------- Approval card ----------

const card = (name: string, args: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    React.createElement(ApprovalCard, {
      action: { toolCallId: "c", name, args },
      index: 0,
      total: 1,
      busy: false,
      images: [],
      fieldNames: new Map(),
      confirmHighRisk: true,
      basedOn: [],
      onDecide: () => undefined,
      ...extra,
    } as any),
  );
const approveButton = (html: string) => [...html.matchAll(/<button[^>]*class="btn btn-(?:primary|danger)"[^>]*>/g)].pop()?.[0] || "";
const high = card("run_pipeline", { pipeline: "Deploy" });
check("card: high risk is shown", high.includes("risk-high") && high.includes("High risk"), high);
check(
  "card: high risk waits for the typed word",
  high.includes("Type confirm to approve") && approveButton(high).includes("disabled"),
  approveButton(high),
);
const lowCard = card("add_work_item_comment", { id: 1, text: "Thanks" });
check(
  "card: low risk can be approved at once",
  lowCard.includes("risk-low") && !approveButton(lowCard).includes("disabled"),
  approveButton(lowCard),
);
const off = card("add_work_item_comment", { id: 1, text: "Thanks" }, { blocked: "off" });
check(
  "card: a blocked change explains and can't be approved",
  off.includes("turned this kind of change off") && approveButton(off).includes("disabled"),
);
const based = card("update_work_items", { ids: [7], fields: {}, summary: "x" }, { basedOn: ["Reading wiki page /Rules"] });
check("card: shows what the proposal is based on", based.includes("Proposed after reading: Reading wiki page /Rules"), based);
check("card: undoable changes say so", based.includes("You can undo this"));
const createItems = (ref: string) => ({ items: [{ ref, type: "Task", title: `Task ${ref}` }] });
const queued = card("create_work_items", createItems("a"), {
  total: 4,
  queue: [
    { toolCallId: "q1", name: "create_work_items", args: createItems("b") },
    { toolCallId: "q2", name: "create_work_items", args: createItems("c") },
    { toolCallId: "q3", name: "add_test_cases_to_suite", args: { planId: 1, suiteId: 2, testCaseIds: [3] } },
  ],
  onDecideAll: () => undefined,
});
check(
  "card: several queued changes offer Approve all and list what is waiting",
  queued.includes("Approve all 4") &&
    queued.includes("Decline all 4") &&
    queued.includes("3 more changes are waiting") &&
    !approveButton(queued).includes("disabled"),
  queued,
);
const single = card("create_work_items", createItems("a"), { total: 1, queue: [], onDecideAll: () => undefined });
check("card: one change has no Approve all", !single.includes("Approve all"));
const queuedHigh = card("create_work_items", createItems("a"), {
  total: 2,
  queue: [{ toolCallId: "q1", name: "run_pipeline", args: { pipeline: "Deploy" } }],
  onDecideAll: () => undefined,
});
check(
  "card: Approve all waits for the typed word when a queued change is high risk, while the single low-risk approve does not",
  queuedHigh.includes("Type confirm to approve") &&
    approveButton(queuedHigh).includes("disabled") &&
    !/<button[^>]*class="btn btn-primary"[^>]*>(?:(?!<\/button>).)*Create/.exec(queuedHigh)?.[0].includes("disabled"),
  queuedHigh,
);
const queuedComment = card("create_work_items", createItems("a"), {
  total: 2,
  queue: [{ toolCallId: "q1", name: "add_work_item_comment", args: { id: 1, text: "Thanks" } }],
  onDecideAll: () => undefined,
});
check("card: comments and wiki pages are never approved in a batch", !queuedComment.includes("Approve all"));

// ---------- Undo ----------

const diff = changedFields(
  { "System.Title": "A", "System.Rev": 3, "System.State": "Active", "System.AssignedTo": { displayName: "Ada", uniqueName: "ada@x.com" } },
  { "System.Title": "B", "System.Rev": 4, "System.State": "Active", "System.Tags": "new" },
);
check(
  "undo: only fields the change set, without managed ones",
  JSON.stringify(Object.keys(diff.restore).sort()) === JSON.stringify(["System.AssignedTo", "System.Tags", "System.Title"]),
  diff,
);
check(
  "undo: people are put back by sign-in name, missing values as empty",
  diff.restore["System.AssignedTo"] === "ada@x.com" && diff.restore["System.Tags"] === "",
);

const items = new Map<number, Record<string, unknown>>([
  [1, { "System.Title": "One", "System.State": "Active", "System.Rev": 1 }],
  [2, { "System.Title": "Two", "System.State": "Active", "System.Rev": 1 }],
]);
const patches: { id: number; body: any[] }[] = [];
(globalThis as any).fetch = async (input: string, init: RequestInit = {}) => {
  const url = new URL(input);
  if (url.pathname.endsWith("/_apis/wit/fields")) return new Response(JSON.stringify({ value: [] }));
  if (url.pathname.endsWith("/_apis/wit/workitems") && !init.method) {
    const ids = (url.searchParams.get("ids") || "").split(",").map(Number);
    return new Response(JSON.stringify({ value: ids.map((id) => ({ id, rev: 1, url: "", fields: { ...items.get(id) } })) }));
  }
  const patch = /\/_apis\/wit\/workitems\/(\d+)$/.exec(url.pathname);
  if (patch && init.method === "PATCH") {
    const id = Number(patch[1]);
    const body = JSON.parse(String(init.body));
    patches.push({ id, body });
    const fields = items.get(id)!;
    for (const operation of body) fields[operation.path.replace("/fields/", "")] = operation.value;
    fields["System.Rev"] = Number(fields["System.Rev"]) + 1;
    return new Response(JSON.stringify({ id, rev: fields["System.Rev"], url: "", fields }));
  }
  return new Response(JSON.stringify({ message: `Unexpected ${init.method || "GET"} ${url.pathname}` }), { status: 404 });
};

(async () => {
  const project = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
  const ctx = { project } as unknown as AgentContext;
  const before = await snapshotBefore(ctx, "update_work_items", { ids: [1, 2, 2], fields: { "System.State": "Closed" } });
  check("undo: a snapshot is taken of every item once", before?.kind === "workItems" && before.ids.join() === "1,2", before);
  // The change itself.
  items.get(1)!["System.State"] = "Closed";
  items.get(2)!["System.State"] = "Closed";
  const record = await captureUndo(project, before!);
  check(
    "undo: the record has what to put back",
    record?.kind === "workItems" && record.items.length === 2 && record.items[0].restore["System.State"] === "Active",
    record,
  );
  check(
    "undo: nothing changed means nothing to undo",
    (await captureUndo(project, (await snapshotBefore(ctx, "update_work_item", { id: 1 }))!)) === undefined,
  );

  // Someone moves item 2 on before the undo: it is left alone.
  items.get(2)!["System.State"] = "Resolved";
  const result = await applyUndo(project, record!);
  check("undo: unchanged items are put back", items.get(1)!["System.State"] === "Active" && result.restored === 1, result);
  check(
    "undo: items someone changed since are left as they are",
    items.get(2)!["System.State"] === "Resolved" && result.skipped === 1,
    result,
  );
  check(
    "undo: only the changed field is written",
    patches.length === 1 && patches[0].body.length === 1 && patches[0].body[0].path === "/fields/System.State",
    patches,
  );

  check(
    "undo: changes that can't be undone have no snapshot",
    (await snapshotBefore(ctx, "run_pipeline", { pipeline: "x" })) === undefined,
  );

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
