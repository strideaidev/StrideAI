import {
  AUTO_MODEL,
  Connection,
  modelRef,
  normalizeBrief,
  normalizeFields,
  normalizeInsights,
  normalizeSafety,
  normalizeLimits,
  normalizeTeamPrompts,
  normalizeTeammates,
  PROVIDER_NAMES,
  SharedSettings,
} from "./settingsStore";
import { normalizeHealth } from "../features/health/lenses";
import { normalizeGrounding } from "../features/grounding/grounding";
import { normalizeFeatures } from "../features/switchboard/features";

/** The parts of the shared settings that are saved one at a time. */
export type SharedSection =
  "models" | "usage" | "insights" | "prompts" | "instructions" | "fields" | "safety" | "teammates" | "health" | "grounding" | "features";

// A connection shares one project key when it has one; connections added here start out shared.
export const sharingOf = (value: SharedSettings) =>
  Object.fromEntries(value.connections.map((connection) => [connection.id, !!connection.sharedKey]));

/** Settings cleaned up the way they are saved. */
export function cleanShared(shared: SharedSettings, sharing: Record<string, boolean>): SharedSettings {
  const connections = shared.connections.map((connection) => ({
    ...connection,
    name: connection.name.trim() || PROVIDER_NAMES[connection.provider],
    endpoint: connection.endpoint.trim().replace(/\/+$/, ""),
    apiVersion: connection.provider === "azure" ? connection.apiVersion.trim() : "",
    sharedKey: sharing[connection.id] ? connection.sharedKey.trim() : "",
    models: connection.models.map((model) => ({ ...model, id: model.id.trim(), label: model.label.trim() })).filter((model) => model.id),
  }));
  const refs = new Set(connections.flatMap((connection) => connection.models.map((model) => modelRef(connection.id, model.id))));
  return {
    ...shared,
    connections,
    defaultModel: refs.has(shared.defaultModel) ? shared.defaultModel : AUTO_MODEL,
    defaultSystemPrompt: shared.defaultSystemPrompt.trim(),
    brief: normalizeBrief(shared.brief.trim()),
    limits: normalizeLimits(shared.limits),
    currency: shared.currency.trim() || "$",
    teamPrompts: normalizeTeamPrompts(shared.teamPrompts),
    insights: normalizeInsights(shared.insights),
    fields: normalizeFields(shared.fields),
    safety: normalizeSafety(shared.safety),
    teammates: normalizeTeammates(shared.teammates),
    health: normalizeHealth(shared.health),
    grounding: normalizeGrounding(shared.grounding),
    features: normalizeFeatures(shared.features),
  };
}

/** The connections with each model's prices taken from the same model in `prices`. */
function withPrices(connections: Connection[], prices: Connection[]): Connection[] {
  return connections.map((connection) => {
    const source = prices.find((item) => item.id === connection.id);
    return {
      ...connection,
      models: connection.models.map((model) => {
        const priced = source?.models.find((item) => item.id === model.id);
        return { ...model, inputPrice: priced?.inputPrice, outputPrice: priced?.outputPrice };
      }),
    };
  });
}

/** `base` with one tab's part taken from `from`. Model prices belong to Usage, the rest of each connection to Models. */
export function withSection(section: SharedSection, base: SharedSettings, from: SharedSettings): SharedSettings {
  switch (section) {
    case "models":
      return {
        ...base,
        connections: withPrices(from.connections, base.connections),
        defaultModel: from.defaultModel,
        allowModelChoice: from.allowModelChoice,
      };
    case "usage":
      return { ...base, connections: withPrices(base.connections, from.connections), currency: from.currency, limits: from.limits };
    case "prompts":
      return { ...base, teamPrompts: from.teamPrompts };
    case "instructions":
      return {
        ...base,
        contentLanguage: from.contentLanguage,
        defaultSystemPrompt: from.defaultSystemPrompt,
        workItemTypePrompts: from.workItemTypePrompts,
        brief: from.brief,
      };
    case "insights":
      return { ...base, insights: from.insights };
    case "fields":
      return { ...base, fields: from.fields };
    case "safety":
      return { ...base, safety: from.safety };
    case "teammates":
      return { ...base, teammates: from.teammates };
    case "health":
      return { ...base, health: from.health };
    case "grounding":
      return { ...base, grounding: from.grounding };
    case "features":
      return { ...base, features: from.features };
  }
}

/** Personal keys as saved: trimmed, and only for connections that exist. */
export function cleanKeys(keys: Record<string, string>, shared: SharedSettings): Record<string, string> {
  return Object.fromEntries(
    Object.entries(keys)
      .map(([id, key]) => [id, key.trim()])
      .filter(([id, key]) => key && shared.connections.some((connection) => connection.id === id)),
  );
}

/** Compares settings by value, whatever the order of their keys. */
export function sameSettings(a: unknown, b: unknown): boolean {
  const stable = (value: unknown) =>
    JSON.stringify(value, (_key, item: unknown) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)))
        : item,
    );
  return stable(a) === stable(b);
}
