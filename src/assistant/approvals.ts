// Running a change the person decided on, with every guardrail in one place: the project's settings read again (an
// administrator may have changed them since the page opened), the safety rules and hourly limit, role pack access, the
// snapshot that makes the change undoable, and the usage and activity records. The chat page only shows the result.
import { AdoProject, workItemUrl } from "../platform/ado";
import { approvedAction, executeTool, toolLabel } from "./agent";
import { blockedBy, blockedOutput, loadApprovals, overHourlyLimit, rememberApproval } from "./guardrails";
import { captureUndo, snapshotBefore, UndoRecord } from "./undo";
import { chatSpace, PendingAction } from "./conversations";
import type { AgentContext, ToolArgs } from "./toolkit";
import { LoadedSettings, loadSettings } from "../settings/settingsStore";
import { requireRoleAccess, roleReportRunner } from "../features/rolePacks/access";
import { activityEntry, recordActivity } from "../features/governance/governance";
import { recordAction, UsageDocument } from "../features/usage/usage";

/** Why an approved change didn't run: the tool is off, only managers may run it, or the hourly limit is reached. */
export type Refusal = "off" | "managers" | "rate";

export interface Decision {
  ctx: AgentContext;
  project: AdoProject;
  user: { id: string; name: string };
  /** The settings the page has now. */
  settings: LoadedSettings;
  action: PendingAction;
  approve: boolean;
  /** Arguments the person edited on the card; the model's own otherwise. */
  args?: ToolArgs;
  /** The chat's title, for the activity log. */
  chatTitle: string;
}

export interface DecisionResult {
  /** The tool result the model reads next. */
  output: string;
  /** How to undo the change, when it ran and could be captured. */
  record?: UndoRecord;
  /** The settings that applied: freshly read when they could be, else the page's own. */
  settings: LoadedSettings;
  refused?: Refusal;
  /** The person's usage after the change is counted, when it changed Azure DevOps. */
  usage?: Promise<UsageDocument | undefined>;
}

/** What a decision needs from outside, so tests can run one without Azure DevOps. */
export interface DecisionDeps {
  loadSettings(project: AdoProject): Promise<LoadedSettings>;
  execute: typeof executeTool;
  snapshot: typeof snapshotBefore;
  capture: typeof captureUndo;
  recordAction: typeof recordAction;
  recordActivity: typeof recordActivity;
}

const DEFAULT_DEPS: DecisionDeps = {
  loadSettings,
  execute: executeTool,
  snapshot: snapshotBefore,
  capture: captureUndo,
  recordAction,
  recordActivity,
};

/** Tools whose undo record is kept even when they report an error, because they may have changed some items first. */
const UNDO_EVEN_ON_ERROR = new Set(["review_test_cases", "sign_off_feature"]);

const hasError = (output: string) => {
  try {
    return typeof (JSON.parse(output) as { error?: unknown }).error === "string";
  } catch {
    return false;
  }
};

/** Runs one waiting change after the person decided on it. Shared by a single Approve and by Approve all. */
export async function runDecision(decision: Decision, deps: DecisionDeps = DEFAULT_DEPS): Promise<DecisionResult> {
  const { ctx, project, user, action, approve } = decision;
  const used = decision.args || action.args;
  if (!approve)
    return { output: JSON.stringify({ declined: true, message: "The user declined this action." }), settings: decision.settings };

  const fresh = await deps.loadSettings(project).catch(() => undefined);
  // Settings that couldn't be read come back as defaults, which must never loosen the guardrails.
  const settings = fresh && !fresh.problem ? fresh : decision.settings;
  const safety = settings.shared.safety;
  const space = chatSpace(project.id);
  const blocked = blockedBy(safety, action.name, settings.canManage);
  const refused: Refusal | undefined = blocked || (overHourlyLimit(safety, loadApprovals(space)) ? "rate" : undefined);
  if (refused) return { output: blockedOutput(refused, safety.maxPerHour), settings, refused };

  rememberApproval(space);
  // What the change is about to overwrite, so it can be undone from the chat.
  const before = await deps.snapshot(ctx, action.name, used).catch(() => undefined);
  const output = await deps.execute(
    {
      ...ctx,
      features: settings.shared.features,
      roleReport: roleReportRunner(settings),
      roleAuthorize: async (feature) => {
        if (!fresh || fresh.problem) throw new Error("Cannot verify current project controls. Refresh settings before approving.");
        await requireRoleAccess(settings, feature);
      },
    },
    action.name,
    used,
  );
  const record =
    before && (!hasError(output) || UNDO_EVEN_ON_ERROR.has(action.name))
      ? await deps.capture(project, before).catch(() => undefined)
      : undefined;

  const done = approvedAction(action.name, output);
  const usage = done ? deps.recordAction(project.id, user, done.kind, done.count).catch(() => undefined) : undefined;
  const entry = activityEntry({
    tool: action.name,
    args: used,
    output,
    label: toolLabel(action.name, used),
    done,
    chat: decision.chatTitle,
    at: Date.now(),
    workItemUrl: (id) => workItemUrl(project, id),
  });
  if (entry) void deps.recordActivity(project.id, user, entry).catch(() => undefined);
  return { output, record, settings, usage };
}
