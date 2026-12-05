import { ToolDefinition } from "./chatClient";
import { ALL_TOOLS, toolModule, WRITE_ACTIONS } from "./toolRegistry";
import { AgentContext, ToolArgs } from "./toolkit";
import { t } from "../i18n";
import { ActionKind } from "../settings/settingsStore";
import { LOAD_SKILLS, loadSkills } from "./skills";
import { ROLE_TOOL_FEATURES } from "../features/rolePacks/tools";
import { roleFeature } from "../features/rolePacks/catalog";
import { featureOn } from "../features/switchboard/features";
import { toolSwitchedOff } from "../features/switchboard/toolSwitch";
import { isRoleReport } from "../features/rolePacks/report";

/** Tools that change Azure DevOps; they run only after the user approves them on a card. */
export const WRITE_TOOLS: ReadonlySet<string> = new Set(Object.keys(WRITE_ACTIONS));

/** What an approved tool call changed in Azure DevOps, for Insights; undefined when nothing changed. */
export function approvedAction(name: string, output: string): { kind: ActionKind; count: number } | undefined {
  const kind = WRITE_ACTIONS[name];
  if (!kind) return undefined;
  let result: { error?: unknown; created?: unknown[]; updatedCount?: number; moved?: number };
  try {
    result = JSON.parse(output) as typeof result;
  } catch {
    return undefined;
  }
  if (name === "create_work_items" || name === "create_security_bugs" || name === "create_backlog")
    return Array.isArray(result.created) && result.created.length ? { kind, count: result.created.length } : undefined;
  if (name === "recycle_backlog_items" && typeof result.moved === "number") return result.moved ? { kind, count: result.moved } : undefined;
  if (name === "update_work_items" || name === "reschedule_work_items")
    return result.updatedCount ? { kind, count: result.updatedCount } : undefined;
  return result.error ? undefined : { kind, count: 1 };
}

const MAX_TOOL_OUTPUT = 24000;

export const TOOLS: ToolDefinition[] = [...ALL_TOOLS];

export function parseToolArgs(raw: string): ToolArgs {
  try {
    const parsed = JSON.parse(raw || "{}") as unknown;
    return parsed && typeof parsed === "object" ? (parsed as ToolArgs) : {};
  } catch {
    return {};
  }
}

/** True when the model's arguments aren't a JSON object, as when the answer was cut short. Such a call must not run. */
export function brokenToolArgs(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw || "{}") as unknown;
    return !parsed || typeof parsed !== "object";
  } catch {
    return true;
  }
}

/** What the model hears about a call with broken arguments, so it sends the call again instead of running on nothing. */
export const BROKEN_ARGS_OUTPUT = JSON.stringify({
  error:
    "The arguments of this call were not valid JSON, so nothing ran. Send the call again with complete arguments. If they were long, split the work into smaller calls.",
});

function failed(output: string): boolean {
  try {
    return !!(JSON.parse(output) as { error?: unknown } | null)?.error;
  } catch {
    return false;
  }
}

/** What the model hears when it asks a third time for a call that failed twice with the same arguments. */
export const REPEAT_OUTPUT = JSON.stringify({
  error:
    "This call already failed twice with the same arguments, so it was not run again. Change the arguments, use another tool, or tell the person in plain words what could not be done.",
});

/**
 * Runs a tool for one answer, but not a call that has already failed twice with the same arguments: the model hears
 * that instead, so it tries another way rather than spending its steps on the same failure.
 */
export function repeatGuard(run: (name: string, args: ToolArgs) => Promise<string>): (name: string, args: ToolArgs) => Promise<string> {
  const failures = new Map<string, number>();
  return async (name, args) => {
    const key = `${name}|${JSON.stringify(args)}`;
    if ((failures.get(key) || 0) >= 2) return REPEAT_OUTPUT;
    const output = await run(name, args);
    if (failed(output)) failures.set(key, (failures.get(key) || 0) + 1);
    return output;
  };
}

export function toolLabel(name: string, args: ToolArgs): string {
  switch (name) {
    case LOAD_SKILLS:
      return t("toolLoadSkills");
    default:
      return toolModule(name)?.label(name, args) ?? name;
  }
}

/**
 * Starts downloading the core tools' code while the model is still writing its answer, so the first tool call does not
 * wait for it. Best effort: if this download fails, the tool call downloads again and reports the problem itself.
 */
export function warmCoreTools(): void {
  void import(/* webpackChunkName: "core-tools" */ "./tools/workItems").catch(() => undefined);
}

export async function executeTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<string> {
  try {
    const feature = ROLE_TOOL_FEATURES[name];
    if (feature) {
      if (!featureOn(ctx.features, feature) || !featureOn(ctx.features, roleFeature(feature)?.skill))
        throw new Error(`Role feature '${feature}' is disabled in this project.`);
      if (WRITE_TOOLS.has(name)) await ctx.roleAuthorize?.(feature);
    }
    const off = toolSwitchedOff(ctx.features, name);
    if (off) throw new Error(off);
    return fitOutput(await runTool(ctx, name, args));
  } catch (error) {
    return JSON.stringify({ error: error instanceof Error ? error.message : String(error) });
  }
}

/** Keeps a tool result under the size limit as valid JSON by shortening its longest lists, so cards still render. */
export function fitOutput(result: unknown, limit = MAX_TOOL_OUTPUT): string {
  let text = JSON.stringify(result) ?? "null";
  if (text.length <= limit) return text;
  if (isRoleReport(result)) {
    const copy = {
      ...result,
      truncated: true,
      tables: result.tables.map((table) => ({ ...table, rows: [...table.rows] })),
      series: result.series?.map((series) => ({ ...series, points: [...series.points] })),
      matrix: result.matrix ? { ...result.matrix, rows: [...result.matrix.rows] } : undefined,
    };
    while (text.length > limit) {
      const collections = [
        ...copy.tables.map((table) => table.rows),
        ...(copy.series?.map((series) => series.points) ?? []),
        ...(copy.matrix ? [copy.matrix.rows] : []),
      ];
      const longest = collections.filter((rows) => rows.length > 1).sort((a, b) => JSON.stringify(b).length - JSON.stringify(a).length)[0];
      if (!longest) return JSON.stringify({ error: "The result was too large. Ask a narrower question." });
      longest.splice(Math.ceil(longest.length / 2));
      text = JSON.stringify(copy);
    }
    return text;
  }
  if (!result || typeof result !== "object" || Array.isArray(result))
    return JSON.stringify({ error: "The result was too large. Ask a narrower question." });
  const copy = JSON.parse(text) as Record<string, unknown>;
  for (let round = 0; round < 20 && text.length > limit; round++) {
    let longest: { owner: Record<string, unknown>; key: string; size: number } | undefined;
    const visit = (node: unknown, depth: number) => {
      if (!node || typeof node !== "object" || depth > 4) return;
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        if (Array.isArray(value) && value.length > 1) {
          const size = JSON.stringify(value).length;
          if (!longest || size > longest.size) longest = { owner: node as Record<string, unknown>, key, size };
        }
        visit(value, depth + 1);
      }
    };
    visit(copy, 0);
    if (!longest) break;
    const list = longest.owner[longest.key] as unknown[];
    const keep = Math.max(1, Math.min(list.length - 1, Math.floor(list.length * Math.min(0.8, (limit / text.length) * 0.95))));
    longest.owner[longest.key] = list.slice(0, keep);
    copy.shortened = "Some lists were shortened to fit. Ask a narrower question to see everything.";
    text = JSON.stringify(copy);
  }
  return text.length > limit ? JSON.stringify({ error: "The result was too large. Ask a narrower question." }) : text;
}

/** How a tool runs another tool: it may read through one, never change Azure DevOps through one, since changes need a card. */
export function readOnlyRunTool(ctx: AgentContext): (tool: string, args: ToolArgs) => Promise<string> {
  return (tool, args) =>
    WRITE_TOOLS.has(tool)
      ? Promise.resolve(JSON.stringify({ error: `${tool} changes Azure DevOps and needs the user's approval on a card.` }))
      : executeTool(ctx, tool, args);
}

async function runTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  switch (name) {
    case LOAD_SKILLS:
      return loadSkills(args.skills);
    default: {
      const owner = toolModule(name);
      if (!owner) throw new Error(`Unknown tool: ${name}`);
      return owner.run({ ...ctx, runTool: readOnlyRunTool(ctx) }, name, args);
    }
  }
}
