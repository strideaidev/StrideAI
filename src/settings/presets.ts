// Starting points for OpenAI-compatible connections: local runtimes that keep everything on the machine, and gateways.
import type { ModelTier } from "../assistant/chatClient";
import type { MessageKey } from "../i18n";
import type { Connection } from "./settingsStore";

export interface CompatiblePreset {
  id: string;
  name: string;
  endpoint: string;
  /** A model to start with; the person can rename it after pulling or loading another. */
  model: string;
  label: string;
  tier: ModelTier;
  /** Runs on this computer; nothing leaves it. */
  local: boolean;
  note: MessageKey;
}

export const COMPATIBLE_PRESETS: CompatiblePreset[] = [
  {
    id: "ollama",
    name: "Ollama",
    endpoint: "http://localhost:11434/v1",
    model: "llama3.1",
    label: "Llama 3.1 (local)",
    tier: "fast",
    local: true,
    note: "presetOllamaNote",
  },
  {
    id: "lmstudio",
    name: "LM Studio",
    endpoint: "http://localhost:1234/v1",
    model: "qwen2.5-7b-instruct",
    label: "Qwen 2.5 7B (local)",
    tier: "fast",
    local: true,
    note: "presetLmStudioNote",
  },
  {
    id: "vllm",
    name: "vLLM",
    endpoint: "http://localhost:8000/v1",
    model: "meta-llama/Llama-3.1-8B-Instruct",
    label: "Llama 3.1 8B (local)",
    tier: "fast",
    local: true,
    note: "presetLocalNote",
  },
  {
    id: "litellm",
    name: "LiteLLM",
    endpoint: "http://localhost:4000/v1",
    model: "gpt-4.1",
    label: "GPT-4.1 via LiteLLM",
    tier: "smart",
    local: true,
    note: "presetGatewayNote",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    endpoint: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4.1",
    label: "GPT-4.1 via OpenRouter",
    tier: "smart",
    local: false,
    note: "presetGatewayNote",
  },
];

/** The connection with the preset's endpoint and, when it has no models yet, the preset's starter model. */
export function applyPreset(connection: Connection, preset: CompatiblePreset): Partial<Connection> {
  const unnamed = !connection.name.trim() || COMPATIBLE_PRESETS.some((other) => other.name === connection.name.trim());
  const hasModels = connection.models.some((model) => model.id.trim());
  return {
    endpoint: preset.endpoint,
    ...(unnamed ? { name: preset.name } : {}),
    ...(hasModels ? {} : { models: [{ id: preset.model, label: preset.label, tier: preset.tier }] }),
  };
}

/** The preset a connection currently matches by endpoint, if any. */
export function matchingPreset(connection: Connection): CompatiblePreset | undefined {
  const endpoint = connection.endpoint.trim().replace(/\/+$/, "");
  return COMPATIBLE_PRESETS.find((preset) => preset.endpoint === endpoint);
}
