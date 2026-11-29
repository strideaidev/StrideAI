import type { ToolDefinition } from "../../assistant/chatClient";
import type { Teammate } from "./spec";

/** The tools a teammate may use: its own list when it has one, intersected with what the person may use. */
export function teammateTools(tools: ToolDefinition[], teammate: Teammate | undefined): ToolDefinition[] {
  if (!teammate?.tools) return tools;
  const allowed = new Set(teammate.tools);
  return tools.filter((tool) => allowed.has(tool.function.name));
}
