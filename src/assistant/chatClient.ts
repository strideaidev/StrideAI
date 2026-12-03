import type { SuspiciousPassage } from "../features/intake/documentSafety";
import { errorText } from "../lib/errors";

export type Provider = "azure" | "openai" | "anthropic" | "compatible";

export const PROVIDERS: Provider[] = ["azure", "openai", "anthropic", "compatible"];

export type ModelTier = "fast" | "smart";

/** How long a reasoning model thinks before it answers. */
export type ReasoningEffort = "low" | "medium" | "high";

const DEFAULT_ENDPOINTS: Partial<Record<Provider, string>> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
};
const ANTHROPIC_VERSION = "2023-06-01";
const MAX_OUTPUT_TOKENS = 8192;

/** One model on one connection, ready to call. */
export interface ModelTarget {
  provider: Provider;
  endpoint: string;
  /** Azure only; empty uses the v1 API. */
  apiVersion?: string;
  apiKey: string;
  model: string;
}

export function endpointRequired(provider: Provider): boolean {
  return provider === "azure" || provider === "compatible";
}

/** Self-hosted OpenAI-compatible servers often run without a key. */
export function keyRequired(provider: Provider): boolean {
  return provider !== "compatible";
}

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

/** Which model wrote an assistant message. Stored with the conversation, never sent to a model. */
export interface AnswerMeta {
  ref: string;
  model: string;
  tier: ModelTier;
  /** Set when Auto picked the model, with the reason. */
  auto?: "simple" | "complex" | "followUp";
  /** The model name the provider reported, for example the model a router chose. */
  served?: string;
  /** The model that failed before this one answered. */
  fallbackFrom?: string;
  /** The teammate that answered, by name. */
  teammate?: string;
  /** How the answer came about, for the "Why this answer" panel. */
  trace?: AnswerTrace;
  /** True for the kept beginning of an answer that broke off; Retry replaces it. */
  cutOff?: boolean;
}

/** What happened during one turn: where the request went, what was loaded, and what it cost. */
export interface AnswerTrace {
  /** The host the request went to, or "local" for a model on this machine. */
  host: string;
  /** Skills whose tools and guidance were loaded, across the turn's rounds. */
  skills: string[];
  /** Model rounds (a round ends with an answer or with tool calls). */
  rounds: number;
  /** Tokens across the turn, when the provider reported them. */
  tokens?: { input: number; output: number };
  /** Milliseconds from the first request to the final answer. */
  ms: number;
  /** Cached project knowledge (types, teams, sprints, repositories) was in the prompt. */
  knowledge: boolean;
  /** Passages quoted from the team's grounding sources. */
  sources?: number;
  /** Reasoning was shortened for a simple question. */
  effort?: "low";
  /** Images and documents the user attached to the question. */
  attachments?: number;
}

/** The host name a target sends requests to; "local" for localhost. */
export function targetHost(target: ModelTarget): string {
  try {
    const url = new URL(baseUrl(target));
    return url.hostname === "localhost" || url.hostname === "127.0.0.1" ? "local" : url.hostname;
  } catch {
    return "";
  }
}

/** A text document attached to a message. */
export interface ChatDocument {
  name: string;
  text: string;
  chars: number;
  /** Random marker around the text when it is sent, so the document can't fake its own end. */
  fence?: string;
  /** Passages that read like instructions to an AI. */
  flags?: SuspiciousPassage[];
  /** Invisible characters and hidden text that were removed before anyone saw the text. */
  hidden?: number;
  /** Set when only the first pages of a long PDF were read. */
  pages?: { read: number; total: number };
}

export interface ChatImage {
  name: string;
  mime: string;
  /** Base64 data without the data: prefix; dropped when the conversation is stored. */
  data?: string;
}

export type ApiMessage =
  | { role: "system"; content: string }
  | {
      role: "user";
      content: string;
      images?: ChatImage[];
      /** Text documents attached to the message; their text goes to the model with the message. */
      documents?: ChatDocument[];
      author?: { id: string; name: string };
      turn?: string;
      at?: number;
    }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[]; meta?: AnswerMeta }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ToolDefinition {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

/** A tool the model can call, with a JSON schema for its arguments; arguments outside the schema are not allowed. */
export function defineTool(
  name: string,
  description: string,
  properties: Record<string, unknown> = {},
  required: string[] = [],
): ToolDefinition {
  return {
    type: "function",
    function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } },
  };
}

export interface Usage {
  input: number;
  output: number;
  /** True when the provider reported no usage and it was estimated from the text length. */
  estimated?: boolean;
}

export interface StreamResult {
  content: string;
  toolCalls: ToolCall[];
  served?: string;
  usage?: Usage;
}

/** A failed model request; retryable when another model may succeed (rate limit, outage, or network). */
export class ModelError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

const RETRYABLE_STATUS = new Set([0, 408, 409, 425, 429, 500, 502, 503, 504, 529]);

/** A model that sends nothing for this long has lost its connection. Thinking models stay quiet for minutes, so it is generous. */
export const streamLimits = { stallMs: 300_000 };

/** Ends a model call that has gone silent, and tells that apart from the person pressing Stop. */
function stallWatch(signal?: AbortSignal) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  // Stop may have been pressed before this call began, as during the wait before a retry.
  if (signal?.aborted) stop();
  signal?.addEventListener("abort", stop);
  let stalled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    signal: controller.signal,
    stalled: () => stalled,
    /** Called whenever the model sends anything; the silence is counted from here. */
    beat: () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        stalled = true;
        controller.abort();
      }, streamLimits.stallMs);
    },
    end: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    },
  };
}

interface ChatCompletionsResponse {
  model?: string;
  choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

interface StreamChunk {
  model?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  choices?: {
    delta?: {
      content?: string | null;
      tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
    };
  }[];
  error?: { message?: string };
}

type AnthropicBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; content: string };

interface AnthropicUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
}

interface AnthropicResponse {
  model?: string;
  content?: { type?: string; text?: string; id?: string; name?: string; input?: unknown }[];
  usage?: AnthropicUsage;
}

interface AnthropicEvent {
  type?: string;
  index?: number;
  message?: { model?: string; usage?: AnthropicUsage };
  usage?: AnthropicUsage;
  content_block?: { type?: string; id?: string; name?: string; text?: string };
  delta?: { type?: string; text?: string; partial_json?: string };
  error?: { message?: string };
}

interface Request {
  url: string;
  init: RequestInit;
}

function baseUrl(target: ModelTarget): string {
  const value = (target.endpoint.trim() || DEFAULT_ENDPOINTS[target.provider] || "").replace(/\/+$/, "");
  if (!value) throw new Error("Set the endpoint of this connection in the StrideAI settings.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("The endpoint of this connection isn't a valid address.");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:"))
    throw new Error("The endpoint of this connection must use https://.");
  return value;
}

function sentImages(message: ApiMessage): ChatImage[] {
  return message.role === "user" ? (message.images || []).filter((image) => image.data) : [];
}

function toOpenAiMessages(messages: ApiMessage[]): unknown[] {
  return messages.map((message) => {
    if (message.role === "tool") return { role: "tool", tool_call_id: message.tool_call_id, content: message.content };
    const images = sentImages(message);
    if (images.length) {
      return {
        role: "user",
        content: [
          { type: "text", text: message.content || "" },
          ...images.map((image) => ({ type: "image_url", image_url: { url: `data:${image.mime};base64,${image.data}` } })),
        ],
      };
    }
    if (message.role !== "assistant") return { role: message.role, content: message.content };
    return message.tool_calls?.length
      ? {
          role: "assistant",
          content: message.content,
          tool_calls: message.tool_calls.map(({ id, type, function: fn }) => ({ id, type, function: fn })),
        }
      : { role: "assistant", content: message.content ?? "" };
  });
}

/** Whether the endpoint understands stream_options; older Azure API versions reject it. */
function reportsStreamUsage(target: ModelTarget): boolean {
  if (target.provider === "openai") return true;
  if (target.provider !== "azure") return false;
  const version = target.apiVersion?.trim();
  return !version || version >= "2024-09-01";
}

/** GPT-5 and o-series models think before answering; GPT-5 chat models don't. */
const REASONING_MODEL = /^(gpt-5(?![\w.]*-chat)|o[1-9](?:-|$))/i;
/** Deployments known to think, from the model name they report, and deployments that refused reasoning_effort. */
const thinks = new Set<string>();
const refusesEffort = new Set<string>();
const modelKey = (target: ModelTarget) => `${target.provider}|${target.endpoint.trim()}|${target.model.trim()}`;

function acceptsEffort(target: ModelTarget): boolean {
  const key = modelKey(target);
  if (target.provider === "anthropic" || refusesEffort.has(key)) return false;
  return thinks.has(key) || REASONING_MODEL.test(target.model.trim());
}

function openAiRequest(target: ModelTarget, messages: ApiMessage[], tools: ToolDefinition[], effort?: ReasoningEffort): Request {
  const endpoint = baseUrl(target);
  const model = target.model.trim();
  const apiVersion = target.provider === "azure" ? target.apiVersion?.trim() : "";
  let url: string;
  if (apiVersion) url = versionedChatCompletionsUrl(endpoint, model, apiVersion);
  else if (endpoint.endsWith("/chat/completions")) url = endpoint;
  else if (target.provider === "azure" && !endpoint.endsWith("/openai/v1"))
    url = `${endpoint.replace(/\/openai$/i, "")}/openai/v1/chat/completions`;
  else url = `${endpoint}/chat/completions`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (target.provider === "azure") headers["api-key"] = target.apiKey;
  else if (target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;
  const body = {
    ...(apiVersion ? {} : { model }),
    messages: toOpenAiMessages(messages),
    ...(tools.length ? { tools } : {}),
    ...(effort && acceptsEffort(target) ? { reasoning_effort: effort } : {}),
    stream: true,
    ...(reportsStreamUsage(target) ? { stream_options: { include_usage: true } } : {}),
  };
  return { url, init: { method: "POST", headers, body: JSON.stringify(body) } };
}

function parseInput(text: string): unknown {
  try {
    const value = JSON.parse(text || "{}") as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

/** Converts to the Messages API: system text apart, tool results as user blocks, and alternating roles. */
function toAnthropicMessages(messages: ApiMessage[]): {
  system: string;
  turns: { role: "user" | "assistant"; content: AnthropicBlock[] }[];
} {
  const system: string[] = [];
  const turns: { role: "user" | "assistant"; content: AnthropicBlock[] }[] = [];
  const add = (role: "user" | "assistant", block: AnthropicBlock) => {
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content.push(block);
    else turns.push({ role, content: [block] });
  };
  for (const message of messages) {
    if (message.role === "system") system.push(message.content);
    else if (message.role === "user") {
      for (const image of sentImages(message))
        add("user", { type: "image", source: { type: "base64", media_type: image.mime, data: image.data || "" } });
      add("user", { type: "text", text: message.content || "…" });
    } else if (message.role === "tool")
      add("user", { type: "tool_result", tool_use_id: message.tool_call_id, content: message.content || "(empty)" });
    else if (message.role === "assistant") {
      if (message.content?.trim()) add("assistant", { type: "text", text: message.content.trimEnd() });
      for (const call of message.tool_calls || []) {
        add("assistant", { type: "tool_use", id: call.id, name: call.function.name, input: parseInput(call.function.arguments) });
      }
    }
  }
  return { system: system.join("\n\n"), turns };
}

function anthropicRequest(target: ModelTarget, messages: ApiMessage[], tools: ToolDefinition[]): Request {
  const endpoint = baseUrl(target);
  const url = endpoint.endsWith("/messages") ? endpoint : endpoint.endsWith("/v1") ? `${endpoint}/messages` : `${endpoint}/v1/messages`;
  const { system, turns } = toAnthropicMessages(messages);
  // The system prompt and tools are the same in every request, so Claude reads them from its cache instead of again.
  const cached = { type: "ephemeral" };
  const body = {
    model: target.model.trim(),
    max_tokens: MAX_OUTPUT_TOKENS,
    ...(system ? { system: [{ type: "text", text: system, cache_control: cached }] } : {}),
    messages: turns,
    ...(tools.length
      ? {
          tools: tools.map((tool, index) => ({
            name: tool.function.name,
            description: tool.function.description,
            input_schema: tool.function.parameters,
            ...(index === tools.length - 1 ? { cache_control: cached } : {}),
          })),
        }
      : {}),
    stream: true,
  };
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-api-key": target.apiKey,
    "anthropic-version": ANTHROPIC_VERSION,
  };
  // Anthropic's own API only answers browser pages that opt in explicitly.
  if (/(^|\.)anthropic\.com$/i.test(new URL(url).hostname)) headers["anthropic-dangerous-direct-browser-access"] = "true";
  return { url, init: { method: "POST", headers, body: JSON.stringify(body) } };
}

async function readError(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    const message = typeof parsed.error === "string" ? parsed.error : parsed.error?.message || parsed.message;
    if (message) return `${message} (${response.status})`;
  } catch {
    // Not JSON; fall through to the raw text.
  }
  return text.trim().slice(0, 300) || `The model request failed (${response.status}).`;
}

/** Calls `onData` with each parsed `data:` payload of a server-sent event stream. */
async function readEvents<T>(response: Response, onData: (data: T) => void, beat: () => void): Promise<void> {
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    beat();
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let parsed: T;
      try {
        parsed = JSON.parse(data) as T;
      } catch {
        continue;
      }
      onData(parsed);
    }
  }
}

function withIds(calls: ToolCall[]): ToolCall[] {
  return calls
    .filter((call) => call && call.function.name)
    .map((call, index) => ({ ...call, id: call.id || `call_${Date.now()}_${index}` }));
}

async function readOpenAiStream(response: Response, onText: (text: string) => void, beat: () => void): Promise<StreamResult> {
  const calls: ToolCall[] = [];
  let content = "";
  let served: string | undefined;
  let usage: Usage | undefined;
  await readEvents<StreamChunk>(
    response,
    (chunk) => {
      if (chunk.error?.message) throw new ModelError(chunk.error.message, 529, !content);
      if (chunk.model) served = chunk.model;
      if (chunk.usage) usage = { input: chunk.usage.prompt_tokens || 0, output: chunk.usage.completion_tokens || 0 };
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) return;
      if (delta.content) {
        content += delta.content;
        onText(content);
      }
      for (const part of delta.tool_calls || []) {
        const call = calls[part.index] || (calls[part.index] = { id: "", type: "function", function: { name: "", arguments: "" } });
        if (part.id) call.id = part.id;
        if (part.function?.name) call.function.name += part.function.name;
        if (part.function?.arguments) call.function.arguments += part.function.arguments;
      }
    },
    beat,
  );
  return { content, toolCalls: withIds(calls), served, usage };
}

function anthropicInput(usage?: AnthropicUsage): number {
  return (usage?.input_tokens || 0) + (usage?.cache_creation_input_tokens || 0) + (usage?.cache_read_input_tokens || 0);
}

async function readAnthropicStream(response: Response, onText: (text: string) => void, beat: () => void): Promise<StreamResult> {
  const calls: ToolCall[] = [];
  let content = "";
  let served: string | undefined;
  let input = 0;
  let output = 0;
  await readEvents<AnthropicEvent>(
    response,
    (event) => {
      const index = event.index ?? 0;
      if (event.type === "error") throw new ModelError(event.error?.message || "The model stopped with an error.", 529, !content);
      if (event.type === "message_start") {
        served = event.message?.model || served;
        input = anthropicInput(event.message?.usage);
        output = event.message?.usage?.output_tokens || 0;
      }
      if (event.type === "message_delta" && event.usage?.output_tokens) output = event.usage.output_tokens;
      if (event.type === "content_block_start" && event.content_block?.type === "tool_use") {
        calls[index] = {
          id: event.content_block.id || "",
          type: "function",
          function: { name: event.content_block.name || "", arguments: "" },
        };
      }
      if (event.type === "content_block_start" && event.content_block?.type === "text" && event.content_block.text) {
        content += event.content_block.text;
        onText(content);
      }
      if (event.type === "content_block_delta" && event.delta?.type === "text_delta" && event.delta.text) {
        content += event.delta.text;
        onText(content);
      }
      if (event.type === "content_block_delta" && event.delta?.type === "input_json_delta" && calls[index]) {
        calls[index].function.arguments += event.delta.partial_json || "";
      }
    },
    beat,
  );
  return {
    content,
    toolCalls: withIds(
      calls.map((call) => call && { ...call, function: { ...call.function, arguments: call.function.arguments || "{}" } }),
    ),
    served,
    usage: input || output ? { input, output } : undefined,
  };
}

function fromOpenAiResponse(result: ChatCompletionsResponse): StreamResult {
  const message = result.choices?.[0]?.message;
  return {
    content: message?.content || "",
    toolCalls: message?.tool_calls || [],
    served: result.model,
    usage: result.usage ? { input: result.usage.prompt_tokens || 0, output: result.usage.completion_tokens || 0 } : undefined,
  };
}

function fromAnthropicResponse(result: AnthropicResponse): StreamResult {
  const blocks = result.content || [];
  return {
    content: blocks
      .filter((block) => block.type === "text")
      .map((block) => block.text || "")
      .join(""),
    toolCalls: withIds(
      blocks
        .filter((block) => block.type === "tool_use")
        .map((block) => ({
          id: block.id || "",
          type: "function" as const,
          function: { name: block.name || "", arguments: JSON.stringify(block.input ?? {}) },
        })),
    ),
    served: result.model,
    usage: result.usage ? { input: anthropicInput(result.usage), output: result.usage.output_tokens || 0 } : undefined,
  };
}

/** Roughly four characters per token, plus a fixed cost per image. */
function estimateUsage(messages: ApiMessage[], tools: ToolDefinition[], result: StreamResult): Usage {
  const images = messages.reduce((sum, message) => sum + sentImages(message).length, 0);
  const input =
    Math.round((JSON.stringify(messages.map((message) => ({ ...message, images: undefined }))).length + JSON.stringify(tools).length) / 4) +
    images * 1000;
  const output = Math.round((result.content.length + JSON.stringify(result.toolCalls).length) / 4);
  return { input, output, estimated: true };
}

/**
 * Streams a chat completion from any supported provider; `onText` receives the full text so far.
 * `effort` asks reasoning models to think less; models that don't reason never get it.
 */
export async function streamChat(
  target: ModelTarget,
  messages: ApiMessage[],
  tools: ToolDefinition[],
  onText: (text: string) => void,
  signal?: AbortSignal,
  effort?: ReasoningEffort,
): Promise<StreamResult> {
  if (!target.model.trim()) throw new Error("Choose a model first.");
  if (!target.apiKey && keyRequired(target.provider)) throw new Error("Add an API key for this connection first.");
  const anthropic = target.provider === "anthropic";
  const watch = stallWatch(signal);
  const send = async (): Promise<Response> => {
    const { url, init } = anthropic ? anthropicRequest(target, messages, tools) : openAiRequest(target, messages, tools, effort);
    watch.beat();
    try {
      return await fetch(url, { ...init, signal: watch.signal });
    } catch (error) {
      if (signal?.aborted || watch.stalled()) throw error;
      throw new ModelError(
        `Could not reach ${new URL(url).host}. Check the endpoint and your network, and that the service accepts requests from a browser (CORS).`,
        0,
        true,
      );
    }
  };
  const sentEffort = !anthropic && !!effort && acceptsEffort(target);
  try {
    let response = await send();
    if (!response.ok) {
      const message = await readError(response);
      if (!(sentEffort && response.status === 400 && /reasoning[_ ]effort/i.test(message)))
        throw new ModelError(message, response.status, RETRYABLE_STATUS.has(response.status));
      refusesEffort.add(modelKey(target));
      response = await send();
      if (!response.ok) throw new ModelError(await readError(response), response.status, RETRYABLE_STATUS.has(response.status));
    }
    let result: StreamResult;
    if (!response.body || !(response.headers.get("content-type") || "").includes("text/event-stream")) {
      const json = (await response.json()) as ChatCompletionsResponse & AnthropicResponse;
      result = anthropic ? fromAnthropicResponse(json) : fromOpenAiResponse(json);
      if (result.content) onText(result.content);
    } else {
      result = await (anthropic ? readAnthropicStream(response, onText, watch.beat) : readOpenAiStream(response, onText, watch.beat));
    }
    if (!anthropic && result.served && REASONING_MODEL.test(result.served)) thinks.add(modelKey(target));
    return { ...result, usage: result.usage || estimateUsage(messages, tools, result) };
  } catch (error) {
    // Stop is the person's own choice and a model error already says what happened; anything else broke on the way.
    if (signal?.aborted || error instanceof ModelError) throw error;
    if (watch.stalled()) throw new ModelError("The model stopped responding before it finished.", 408, true);
    throw new ModelError(`The connection dropped while the model was answering (${errorText(error)}).`, 502, true);
  } finally {
    watch.end();
  }
}

/** One short answer without tools, used to test a model. */
export async function completeChat(target: ModelTarget, messages: ApiMessage[]): Promise<string> {
  const result = await streamChat(target, messages, [], () => undefined);
  const answer = result.content.trim();
  if (!answer) throw new Error("The model returned no answer.");
  return answer;
}

function versionedChatCompletionsUrl(endpoint: string, deployment: string, apiVersion: string): string {
  const base = endpoint.replace(/\/+$/, "").replace(/\/openai$/i, "");
  const url = new URL(`${base}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions`);
  url.searchParams.set("api-version", apiVersion);
  return url.toString();
}

/** Whether a connection can turn text into vectors: every OpenAI-compatible provider; Anthropic has no embeddings API. */
export function supportsEmbeddings(provider: Provider): boolean {
  return provider !== "anthropic";
}

/** Embedding models that accept a `dimensions` parameter and keep their meaning when shortened. */
const SHORTENABLE_EMBEDDING = /text-embedding-3|embed(ding)?-v?[3-9]/i;

function embeddingsUrl(target: ModelTarget): string {
  const endpoint = baseUrl(target);
  const apiVersion = target.provider === "azure" ? target.apiVersion?.trim() : "";
  if (apiVersion) {
    const url = new URL(`${endpoint.replace(/\/openai$/i, "")}/openai/deployments/${encodeURIComponent(target.model.trim())}/embeddings`);
    url.searchParams.set("api-version", apiVersion);
    return url.toString();
  }
  if (endpoint.endsWith("/embeddings")) return endpoint;
  if (target.provider === "azure" && !endpoint.endsWith("/openai/v1")) return `${endpoint.replace(/\/openai$/i, "")}/openai/v1/embeddings`;
  return `${endpoint}/embeddings`;
}

/**
 * Turns texts into vectors with an OpenAI-compatible embeddings endpoint, in the order given.
 * `dimensions` shortens the vectors when the model supports it, so an index stays small; other models return their full size.
 */
export async function embedTexts(target: ModelTarget, texts: string[], dimensions?: number): Promise<number[][]> {
  if (!supportsEmbeddings(target.provider)) throw new ModelError("This connection's provider has no embeddings API.", 400, false);
  if (!target.apiKey && keyRequired(target.provider)) throw new ModelError("Add an API key for this connection first.", 401, false);
  if (!texts.length) return [];
  const apiVersion = target.provider === "azure" ? target.apiVersion?.trim() : "";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (target.provider === "azure") headers["api-key"] = target.apiKey;
  else if (target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;
  const body = {
    ...(apiVersion ? {} : { model: target.model.trim() }),
    input: texts,
    ...(dimensions && SHORTENABLE_EMBEDDING.test(target.model) ? { dimensions } : {}),
  };
  let response: Response;
  try {
    response = await fetch(embeddingsUrl(target), { method: "POST", headers, body: JSON.stringify(body) });
  } catch (error) {
    throw new ModelError(`Could not reach the embeddings endpoint (${error instanceof Error ? error.message : String(error)}).`, 0, true);
  }
  if (!response.ok) throw new ModelError(await readError(response), response.status, RETRYABLE_STATUS.has(response.status));
  const parsed = (await response.json()) as { data?: { index?: number; embedding?: number[] }[] };
  const vectors: number[][] = new Array(texts.length);
  (parsed.data || []).forEach((item, position) => {
    if (Array.isArray(item.embedding)) vectors[item.index ?? position] = item.embedding;
  });
  if (vectors.some((vector) => !vector)) throw new ModelError("The embeddings endpoint returned fewer vectors than texts.", 502, true);
  return vectors;
}

/** A model a provider offers to this key, for the model picker in Settings. */
export interface CatalogModel {
  id: string;
  /** The provider's display name, when it has one. */
  name?: string;
}

/** Whether the provider can list the models a key may use. Azure OpenAI keys can't list deployments. */
export function canListModels(provider: Provider): boolean {
  return provider !== "azure";
}

// Model families that can't hold a tool-calling chat: embeddings, rerankers, speech, images and moderation.
const NOT_CHAT = /(embed|rerank|tts|whisper|dall-e|gpt-image|audio|realtime|transcribe|moderation|guard)/i;
// OpenAI models that are completions-only or Responses-only, so the chat completions API can't call them.
const OPENAI_NOT_CHAT = /(instruct|codex|search|computer-use|deep-research|davinci|babbage|-pro(?:-|$)|image)/i;

/** Only the chat models from a provider's list: OpenAI's own ids, models that report tool support, or anything not obviously something else. */
export function chatModelsOnly(provider: Provider, raw: unknown): CatalogModel[] {
  const data = Array.isArray((raw as { data?: unknown })?.data)
    ? ((raw as { data: unknown[] }).data as Record<string, unknown>[])
    : Array.isArray((raw as { models?: unknown })?.models)
      ? ((raw as { models: unknown[] }).models as Record<string, unknown>[])
      : [];
  const seen = new Set<string>();
  const models: CatalogModel[] = [];
  for (const item of data) {
    const id = typeof item?.id === "string" ? item.id.trim() : "";
    if (!id || seen.has(id) || NOT_CHAT.test(id)) continue;
    if (provider === "openai" && (!/^(gpt-|o\d|chatgpt-)/i.test(id) || OPENAI_NOT_CHAT.test(id))) continue;
    if (provider === "anthropic" && !/^claude/i.test(id)) continue;
    // OpenRouter and some gateways say which parameters a model takes; keep only the ones that take tools.
    const params = item.supported_parameters;
    if (Array.isArray(params) && !params.includes("tools")) continue;
    seen.add(id);
    const name = typeof item.display_name === "string" ? item.display_name : typeof item.name === "string" ? item.name : undefined;
    models.push(name && name !== id ? { id, name } : { id });
  }
  return models.sort((a, b) => a.id.localeCompare(b.id)).slice(0, 300);
}

/** The list request for a connection; it goes to the connection's own endpoint, the only place its key is ever sent. */
export function listModelsRequest(target: Omit<ModelTarget, "model">): Request {
  if (!canListModels(target.provider)) throw new Error("Azure OpenAI keys can't list deployments. Type the deployment name.");
  const endpoint = baseUrl({ ...target, model: "" });
  const headers: Record<string, string> = {};
  let url: string;
  if (target.provider === "anthropic") {
    const root = endpoint.replace(/\/messages$/, "").replace(/\/v1$/, "");
    url = `${root}/v1/models?limit=1000`;
    headers["x-api-key"] = target.apiKey;
    headers["anthropic-version"] = ANTHROPIC_VERSION;
    if (/(^|\.)anthropic\.com$/i.test(new URL(url).hostname)) headers["anthropic-dangerous-direct-browser-access"] = "true";
  } else {
    url = `${endpoint.replace(/\/chat\/completions$/, "")}/models`;
    if (target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;
  }
  // A redirect could carry the key to another host, so none is followed.
  return { url, init: { method: "GET", headers, redirect: "error", credentials: "omit" } };
}

/** The chat models this key may use, sorted by id. */
export async function listModels(target: Omit<ModelTarget, "model">, signal?: AbortSignal): Promise<CatalogModel[]> {
  if (!target.apiKey && keyRequired(target.provider)) throw new ModelError("Add an API key for this connection first.", 401, false);
  const { url, init } = listModelsRequest(target);
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ModelError(
      `Could not reach ${new URL(url).host}. Check the endpoint and your network, and that the service accepts requests from a browser (CORS).`,
      0,
      true,
    );
  }
  if (!response.ok) {
    if (response.status === 404 || response.status === 405)
      throw new ModelError("This endpoint has no model list. Type the model name.", response.status, false);
    throw new ModelError(await readError(response), response.status, false);
  }
  return chatModelsOnly(target.provider, await response.json().catch(() => ({})));
}
