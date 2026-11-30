// What the role workspace asks for before it runs an analysis, read from each tool's own definition, so a required input is
// asked for and checked on the page instead of coming back from the tool as a raw error.
import type { ToolDefinition } from "../../assistant/chatClient";
import type { MessageKey } from "../../i18n";
import { TOOLS as quality } from "../quality/definitions";
import { DEFINITIONS as delivery } from "../delivery/definitions";
import { TOOLS as portfolio } from "../portfolio/definitions";

export type InputNeed = "required" | "optional";

/** The workspace fields an analysis uses: work item IDs (several, or exactly one), a pipeline, and a PI. */
export interface RoleFields {
  ids?: InputNeed;
  oneId?: boolean;
  pipeline?: InputNeed;
  pi?: InputNeed;
}

/** What the person typed in the workspace. */
export interface RoleForm {
  ids: string;
  pipeline: string;
  pi: string;
}

const DEFINITIONS: readonly ToolDefinition[] = [...quality, ...delivery, ...portfolio];
/** Parameters that take several work item IDs, and those that take exactly one. */
const LIST_PARAMS = ["ids", "featureIds", "workItemIds"];
const ONE_PARAMS = ["storyId", "id", "featureId"];
const PIPELINE_PARAMS = ["pipeline", "stewardPipeline"];
export const MAX_IDS = 200;

function schema(tool: string): { properties: Record<string, unknown>; required: string[] } | undefined {
  const parameters = DEFINITIONS.find((definition) => definition.function.name === tool)?.function.parameters;
  if (!parameters) return undefined;
  return {
    properties: (parameters.properties as Record<string, unknown>) || {},
    required: Array.isArray(parameters.required) ? (parameters.required as string[]) : [],
  };
}

/** The fields an analysis takes, and which of them it can't run without. */
export function roleFields(tool: string): RoleFields {
  const found = schema(tool);
  if (!found) return {};
  const need = (names: string[]): InputNeed | undefined => {
    const present = names.filter((name) => name in found.properties);
    if (!present.length) return undefined;
    return present.some((name) => found.required.includes(name)) ? "required" : "optional";
  };
  const list = need(LIST_PARAMS);
  const one = need(ONE_PARAMS);
  return {
    ...(list || one ? { ids: list === "required" || one === "required" ? "required" : "optional" } : {}),
    ...(one && !list ? { oneId: true } : {}),
    ...(need(PIPELINE_PARAMS) ? { pipeline: need(PIPELINE_PARAMS) } : {}),
    ...(need(["pi"]) ? { pi: need(["pi"]) } : {}),
  };
}

/** Required parameters the workspace has no field for; a test keeps this empty for every read-only role tool. */
export function unmappedRequired(tool: string): string[] {
  const found = schema(tool);
  if (!found) return [];
  const known = new Set([...LIST_PARAMS, ...ONE_PARAMS, ...PIPELINE_PARAMS, "pi"]);
  return found.required.filter((name) => !known.has(name));
}

/** Work item IDs typed as numbers separated by spaces, commas or semicolons, with or without #; undefined when any is bad. */
export function parseIds(text: string): number[] | undefined {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  const ids = parts.map((part) => Number(part.replace(/^#/, "")));
  if (ids.some((id) => !Number.isSafeInteger(id) || id < 1) || ids.length > MAX_IDS) return undefined;
  return [...new Set(ids)];
}

/** The arguments for an analysis from what was typed, or the message to show when something it needs is missing. */
export function roleArgs(
  tool: string,
  form: RoleForm,
  extra: Record<string, unknown> = {},
): { args: Record<string, unknown> } | { problem: MessageKey } {
  const found = schema(tool);
  if (!found) return { args: { ...extra } };
  const has = (name: string) => name in found.properties;
  const supplied = (name: string) => extra[name] !== undefined && extra[name] !== null && extra[name] !== "";
  const args: Record<string, unknown> = {};
  const ids = parseIds(form.ids);
  if (!ids) return { problem: "rolesBadIds" };
  const pipeline = form.pipeline.trim();
  const pi = form.pi.trim();

  const listParam = LIST_PARAMS.find(has);
  const oneParam = ONE_PARAMS.find(has);
  if (listParam && ids.length && !supplied(listParam)) args[listParam] = ids;
  else if (oneParam && ids.length && !supplied(oneParam)) {
    if (ids.length !== 1) return { problem: "rolesNeedOneId" };
    args[oneParam] = ids[0];
  }
  const pipelineParam = PIPELINE_PARAMS.find(has);
  if (pipelineParam && pipeline) args[pipelineParam] = pipeline;
  if (has("pi") && pi) args.pi = pi;
  Object.assign(args, extra);

  for (const name of found.required) {
    if (args[name] !== undefined || supplied(name)) continue;
    if (LIST_PARAMS.includes(name)) return { problem: "rolesNeedIds" };
    if (ONE_PARAMS.includes(name)) return { problem: "rolesNeedOneId" };
    if (PIPELINE_PARAMS.includes(name)) return { problem: "rolesNeedPipeline" };
    if (name === "pi") return { problem: "rolesNeedPi" };
  }
  return { args };
}
