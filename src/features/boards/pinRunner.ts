import { executeTool } from "../../assistant/agent";
import { AgentContext } from "../../assistant/toolkit";
import { t } from "../../i18n";

export interface ToolRun {
  content?: string;
  error?: string;
  at: number;
}

/** Runs a read-only tool with the viewer's own permissions, for boards and widgets; no model is involved, so it costs nothing. */
export async function runReadTool(ctx: AgentContext, tool: string, args: Record<string, unknown>): Promise<ToolRun> {
  const content = await executeTool(ctx, tool, args);
  try {
    const parsed = JSON.parse(content) as { error?: unknown };
    if (typeof parsed.error === "string") return { error: parsed.error, at: Date.now() };
  } catch {
    return { error: t("boardsBroken"), at: Date.now() };
  }
  return { content, at: Date.now() };
}
