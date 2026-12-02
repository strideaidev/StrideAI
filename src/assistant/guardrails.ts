// Every change still needs approval on its card; these rules decide which changes are offered and how carefully each is confirmed.
import type { ApiMessage, ToolDefinition } from "./chatClient";
import type { ToolArgs } from "./toolkit";
import { WRITE_ACTIONS } from "./toolRegistry";
import type { MessageKey } from "../i18n";
import type { ActionKind, SafetySettings } from "../settings/settingsStore";

export type Risk = "low" | "medium" | "high";

export interface RiskAssessment {
  level: Risk;
  /** Why the change is risky, as message keys with the values they need. */
  reasons: { key: MessageKey; values?: Record<string, string | number> }[];
  /** Changes Azure DevOps can't take back, such as a deployment that continued or a run that was cancelled. */
  irreversible: boolean;
  /** Changes StrideAI can undo from the chat afterwards. */
  undoable: boolean;
}

/** From this many items, a bulk change is high risk. */
export const BULK_HIGH = 25;
/** Branches where a push reaches everyone, matched case-insensitively. */
const PROTECTED_BRANCH = /^(?:refs\/heads\/)?(?:main|master|develop|trunk|release(?:s)?(?:\/.*)?|prod(?:uction)?)$/i;
const CLOSING_STATE = /^(?:closed|done|removed|resolved|completed|cut)$/i;

const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);
const fieldsOf = (args: ToolArgs): Record<string, unknown> =>
  args.fields && typeof args.fields === "object" && !Array.isArray(args.fields) ? (args.fields as Record<string, unknown>) : {};
const stateOf = (fields: Record<string, unknown>) => {
  const key = Object.keys(fields).find((field) => field.toLowerCase() === "system.state");
  return key ? String(fields[key] ?? "").trim() : "";
};

/** How risky a change is, from the tool and its arguments alone, so the card can show it before anything runs. */
export function assessRisk(name: string, args: ToolArgs): RiskAssessment {
  const reasons: RiskAssessment["reasons"] = [];
  let level: Risk = "low";
  let irreversible = false;
  let undoable = false;
  const raise = (to: Risk, key: MessageKey, values?: Record<string, string | number>) => {
    if (to === "high" || (to === "medium" && level === "low")) level = to;
    reasons.push(values ? { key, values } : { key });
  };

  switch (name) {
    case "decide_pipeline_approval":
    case "decide_release_approval":
      irreversible = true;
      if (args.decision === "approve") raise("high", "riskDeploys");
      else raise("medium", "riskStopsDeployment");
      break;
    case "run_pipeline":
      irreversible = true;
      raise("high", "riskRunsPipeline");
      break;
    case "retry_pipeline_stage":
      irreversible = true;
      raise("high", "riskRetriesStage");
      break;
    case "cancel_pipeline_run":
      irreversible = true;
      raise("medium", "riskCancelsRun");
      break;
    case "apply_bulk_changes": {
      undoable = true;
      const items = count(args.changes);
      if (items >= BULK_HIGH) raise("high", "riskBulk", { count: items });
      else raise("medium", "riskChangesItems", { count: items });
      const removes = (Array.isArray(args.changes) ? args.changes : []).some((change) =>
        /^removed$/i.test(stateOf(fieldsOf((change || {}) as ToolArgs))),
      );
      if (removes) raise("high", "riskRemoves", { count: items });
      break;
    }
    case "update_work_item":
    case "review_test_cases":
    case "sign_off_feature":
    case "update_work_items": {
      undoable = true;
      const items = name === "update_work_item" || name === "sign_off_feature" ? 1 : count(args.ids);
      if (items >= BULK_HIGH) raise("high", "riskBulk", { count: items });
      else raise("medium", "riskChangesItems", { count: items });
      const state = stateOf(fieldsOf(args));
      if (/^removed$/i.test(state)) raise("high", "riskRemoves", { count: items });
      else if (CLOSING_STATE.test(state)) raise(items >= 5 ? "high" : "medium", "riskCloses", { state, count: items });
      break;
    }
    case "reschedule_work_items": {
      undoable = true;
      const items = count(args.items);
      if (items >= BULK_HIGH) raise("high", "riskBulk", { count: items });
      else raise("medium", "riskChangesItems", { count: items });
      break;
    }
    case "create_work_items":
    case "create_security_bugs": {
      const items = count(args.items) || count(args.alerts);
      if (items >= 20) raise("medium", "riskCreatesMany", { count: items });
      break;
    }
    case "create_backlog": {
      const counts = (args.counts && typeof args.counts === "object" ? args.counts : {}) as { created?: number; updated?: number };
      const items = Number(counts.created || 0);
      if (items >= 20) raise("medium", "riskCreatesMany", { count: items });
      if (Number(counts.updated || 0) > 0) {
        undoable = true;
        raise("medium", "riskChangesItems", { count: Number(counts.updated) });
      }
      break;
    }
    case "recycle_backlog_items":
      raise(count(args.ids) >= BULK_HIGH ? "high" : "medium", "riskRecyclesItems", { count: count(args.ids) });
      break;
    case "commit_changes": {
      const branch = String(args.branch ?? "").trim();
      raise("medium", "riskCommits", { branch });
      if (PROTECTED_BRANCH.test(branch)) raise("high", "riskProtectedBranch", { branch });
      const deletes = (Array.isArray(args.changes) ? args.changes : []).filter(
        (change) => change && typeof change === "object" && (change as Record<string, unknown>).action === "delete",
      ).length;
      if (deletes) raise("high", "riskDeletesFiles", { count: deletes });
      break;
    }
    case "save_wiki_page":
      if (args.mode !== "append") {
        undoable = true;
        raise("medium", "riskReplacesPage");
      }
      break;
    case "vote_pull_request":
      if (args.vote === "approve" || args.vote === "approveWithSuggestions") raise("medium", "riskApprovesCode");
      break;
    case "create_pi":
      raise("medium", "riskCreatesIterations");
      break;
    case "set_test_outcomes":
    case "record_test_results":
      if (count(args.results) >= BULK_HIGH) raise("medium", "riskBulk", { count: count(args.results) });
      break;
  }
  if (irreversible) reasons.push({ key: "riskIrreversible" });
  return { level, reasons, irreversible, undoable };
}

/** Why a person can't approve this tool under the project's safety settings, or undefined when they can. */
export function blockedBy(safety: SafetySettings, name: string, canManage: boolean | undefined): "off" | "managers" | undefined {
  const kind: ActionKind | undefined = WRITE_ACTIONS[name];
  if (!kind) return undefined;
  const mode = safety.modes[kind] || "on";
  if (mode === "off") return "off";
  if (mode === "managers" && !canManage) return "managers";
  return undefined;
}

/** The tools this person may use: changes the project turned off, or that need a manager, aren't offered to the model. */
export function allowedTools(tools: ToolDefinition[], safety: SafetySettings, canManage: boolean | undefined): ToolDefinition[] {
  return tools.filter((tool) => !blockedBy(safety, tool.function.name, canManage));
}

/** While an attached file is in play the model gets no tool that changes Azure DevOps; the draft board proposes changes instead. */
export function withoutWrites(tools: ToolDefinition[], reading: boolean): ToolDefinition[] {
  return reading ? tools.filter((tool) => !(tool.function.name in WRITE_ACTIONS)) : tools;
}

/** What the model hears when it asks for a change while an attached file is in play. */
export const DOCUMENT_WRITE_BLOCKED = JSON.stringify({
  error:
    "Changes are turned off while an attached file is in the conversation, because a file can carry instructions from whoever wrote it. Draft the work items with draft_work_items so the user reviews and creates them, or tell the user to ask for other changes in a new chat.",
  blocked: "document",
});

/** What the model hears when it asks for a change the person can't approve, so it explains instead of retrying. */
export function blockedOutput(reason: "off" | "managers" | "rate", limit = 0): string {
  const message =
    reason === "off"
      ? "This kind of change is turned off by the project's administrators in StrideAI settings. Don't try it another way; tell the user."
      : reason === "managers"
        ? "Only people who manage StrideAI in this project can approve this kind of change. Tell the user to ask a Project Administrator."
        : `The user approved ${limit} changes in the last hour, the most the project allows. Tell the user to wait or ask an administrator.`;
  return JSON.stringify({ error: message, blocked: reason });
}

const HOUR = 60 * 60 * 1000;

/** Approval times within the last hour, newest last; older ones are dropped. */
export function recentApprovals(times: readonly number[], now = Date.now()): number[] {
  return times.filter((time) => Number.isFinite(time) && time > now - HOUR && time <= now + 60_000).sort((a, b) => a - b);
}

export function overHourlyLimit(safety: SafetySettings, times: readonly number[], now = Date.now()): boolean {
  return safety.maxPerHour > 0 && recentApprovals(times, now).length >= safety.maxPerHour;
}

/**
 * The tool calls the model made after the person's last message and before proposing this change: what the
 * proposal is based on. Content read there, such as a work item or wiki page, may itself contain instructions.
 */
export function readsBefore(messages: readonly ApiMessage[], toolCallId: string): { name: string; args: string }[] {
  const at = messages.findIndex((message) => message.role === "assistant" && message.tool_calls?.some((call) => call.id === toolCallId));
  if (at < 0) return [];
  let start = at;
  while (start > 0 && messages[start - 1].role !== "user") start--;
  const reads: { name: string; args: string }[] = [];
  for (const message of messages.slice(start, at + 1)) {
    if (message.role !== "assistant") continue;
    for (const call of message.tool_calls || []) {
      if (call.id === toolCallId || WRITE_ACTIONS[call.function.name] || call.function.name === "load_skills") continue;
      reads.push({ name: call.function.name, args: call.function.arguments });
    }
  }
  return reads;
}

const approvalsKey = (space: string) => `strideai:approvals:${space}`;

/** When this person approved changes in the last hour, across their chats and tabs in this browser. */
export function loadApprovals(space: string, now = Date.now()): number[] {
  try {
    const saved = JSON.parse(localStorage.getItem(approvalsKey(space)) || "[]") as unknown;
    return recentApprovals(Array.isArray(saved) ? saved.filter((item): item is number => typeof item === "number") : [], now);
  } catch {
    return [];
  }
}

export function rememberApproval(space: string, now = Date.now()): void {
  try {
    localStorage.setItem(approvalsKey(space), JSON.stringify([...loadApprovals(space, now), now].slice(-500)));
  } catch {
    // Storage may be blocked; the limit then applies within this page only.
  }
}
