import {
  streamChat,
  streamLimits,
  ApiMessage,
  ToolDefinition,
  ModelTarget,
  ModelError,
  listModels,
  canListModels,
} from "../../src/assistant/chatClient";
import { brokenToolArgs, repeatGuard, REPEAT_OUTPUT } from "../../src/assistant/agent";
import { turnError } from "../../src/chat/friendlyError";
import { ErrorBoundary, PageBoundary } from "../../src/chat/errorBoundary";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { classify, fallbackOptions, routeModel } from "../../src/assistant/router";
import {
  activeChoice,
  DEFAULT_SAFETY,
  DEFAULT_HEALTH,
  DEFAULT_TEAMMATES,
  DEFAULT_GROUNDING,
  DEFAULT_FEATURES,
  LoadedSettings,
  loadSettings,
  modelOptions,
  normalizeInsights,
  normalizeLimits,
  savePersonal,
} from "../../src/settings/settingsStore";
import { cost, loadUsage, monthKey, recordUsage, summarizeUsage } from "../../src/features/usage/usage";
import { compactForRequest, Conversation, endsCutOff, unfinished, withoutCutOff } from "../../src/assistant/conversations";
import { modelErrorLine, modelErrorNotice, modelProblem, pause, retryWait } from "../../src/assistant/modelErrors";
import { applyPreset, COMPATIBLE_PRESETS, matchingPreset } from "../../src/settings/presets";
const { documents } = require("../stubs/sdkModels.js");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail, null, 1).slice(0, 1500));
  }
}

type Captured = { url: string; headers: Record<string, string>; body: any; init?: RequestInit };
let captured: Captured[] = [];
let reply: () => Response = () => new Response("{}");

function sse(events: unknown[], chunkSize = 7): Response {
  const text = events.map((event) => (typeof event === "string" ? event : `event: x\ndata: ${JSON.stringify(event)}\n\n`)).join("");
  const bytes = new TextEncoder().encode(text);
  const stream = new ReadableStream({
    start(controller) {
      for (let index = 0; index < bytes.length; index += chunkSize) controller.enqueue(bytes.slice(index, index + chunkSize));
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream" } });
}

let adoProperty: string | undefined;
(globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
  if (url.includes("dev.azure.com")) {
    if (url.includes("/properties"))
      return new Response(JSON.stringify({ value: adoProperty ? [{ name: "StrideAISettings", value: adoProperty }] : [] }), {
        status: 200,
      });
    if (url.includes("permissionevaluationbatch"))
      return new Response(JSON.stringify({ evaluations: [{ value: false }] }), { status: 200 });
    return new Response("{}", { status: 200 });
  }
  if (url.includes("unreachable.example")) throw new TypeError("Failed to fetch");
  captured.push({
    url,
    headers: init.headers as Record<string, string>,
    body: init.body ? JSON.parse(String(init.body)) : undefined,
    init,
  });
  return reply();
};

const tools: ToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "get_work_item",
      description: "Read a work item",
      parameters: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
    },
  },
];
const conversation: ApiMessage[] = [
  { role: "system", content: "You are StrideAI." },
  { role: "user", content: "What is #12?" },
  {
    role: "assistant",
    content: "Let me check.",
    tool_calls: [{ id: "call_1", type: "function", function: { name: "get_work_item", arguments: '{"id":12}' } }],
    meta: { ref: "a/b", model: "B", tier: "fast" },
  },
  { role: "tool", tool_call_id: "call_1", content: '{"id":12,"title":"Login"}' },
  { role: "assistant", content: "It is the login story.", meta: { ref: "a/b", model: "B", tier: "fast" } },
  { role: "user", content: "Thanks" },
];

const openAiStream = () =>
  sse([
    { model: "", choices: [] },
    { model: "gpt-4.1-mini-2025-04-14", choices: [{ delta: { content: "Hel" } }] },
    { model: "gpt-4.1-mini-2025-04-14", choices: [{ delta: { content: "lo" } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: "call_9", function: { name: "get_work_item", arguments: '{"id"' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: ":5}" } }] } }] },
    "data: [DONE]\n\n",
  ]);

async function run(target: ModelTarget, messages = conversation) {
  captured = [];
  const texts: string[] = [];
  const result = await streamChat(target, messages, tools, (text) => texts.push(text));
  return { result, request: captured[0], texts };
}

async function testClient() {
  reply = openAiStream;
  let out = await run({
    provider: "azure",
    endpoint: "https://res.openai.azure.com/",
    apiVersion: "2025-04-01-preview",
    apiKey: "k1",
    model: "gpt-4.1",
  });
  check(
    "azure versioned url",
    out.request.url === "https://res.openai.azure.com/openai/deployments/gpt-4.1/chat/completions?api-version=2025-04-01-preview",
    out.request.url,
  );
  check("azure api-key header", out.request.headers["api-key"] === "k1" && !out.request.headers.Authorization);
  check(
    "azure versioned body has no model and no tool_choice",
    !("model" in out.request.body) &&
      !("tool_choice" in out.request.body) &&
      out.request.body.stream === true &&
      out.request.body.tools.length === 1,
  );
  check("meta is not sent to the model", !JSON.stringify(out.request.body.messages).includes('"meta"'), out.request.body.messages);
  check("openai stream text", out.result.content === "Hello" && out.texts[out.texts.length - 1] === "Hello", out.result);
  check("openai stream served model", out.result.served === "gpt-4.1-mini-2025-04-14", out.result.served);
  check(
    "openai stream tool call",
    out.result.toolCalls.length === 1 &&
      out.result.toolCalls[0].id === "call_9" &&
      out.result.toolCalls[0].function.arguments === '{"id":5}',
    out.result.toolCalls,
  );

  out = await run({ provider: "azure", endpoint: "https://res.services.ai.azure.com", apiKey: "k1", model: "model-router" });
  check("azure v1 url", out.request.url === "https://res.services.ai.azure.com/openai/v1/chat/completions", out.request.url);
  check("azure v1 body has model", out.request.body.model === "model-router");

  out = await run({ provider: "openai", endpoint: "", apiKey: "sk-1", model: "gpt-4.1-mini" });
  check("openai default url", out.request.url === "https://api.openai.com/v1/chat/completions", out.request.url);
  check("openai bearer", out.request.headers.Authorization === "Bearer sk-1" && !out.request.headers["api-key"]);

  out = await run({ provider: "compatible", endpoint: "http://localhost:11434/v1", apiKey: "", model: "llama3.1" });
  check("compatible url", out.request.url === "http://localhost:11434/v1/chat/completions", out.request.url);
  check("compatible without key has no auth header", !out.request.headers.Authorization);

  reply = () =>
    sse([
      { type: "message_start", message: { model: "claude-sonnet-4-5-20250929" } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Checking " } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "now." } },
      { type: "content_block_stop", index: 0 },
      { type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "toolu_01", name: "get_work_item", input: {} } },
      { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: '{"id": ' } },
      { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: "7}" } },
      { type: "content_block_stop", index: 1 },
      { type: "content_block_start", index: 2, content_block: { type: "tool_use", id: "toolu_02", name: "list_teams", input: {} } },
      { type: "content_block_stop", index: 2 },
      { type: "message_delta", delta: { stop_reason: "tool_use" } },
      { type: "message_stop" },
    ]);
  out = await run({ provider: "anthropic", endpoint: "", apiKey: "ak", model: "claude-sonnet-4-5" });
  const body = out.request.body;
  check("anthropic default url", out.request.url === "https://api.anthropic.com/v1/messages", out.request.url);
  check(
    "anthropic headers",
    out.request.headers["x-api-key"] === "ak" &&
      out.request.headers["anthropic-version"] === "2023-06-01" &&
      out.request.headers["anthropic-dangerous-direct-browser-access"] === "true",
    out.request.headers,
  );
  check(
    "anthropic system separate and cached",
    body.system.length === 1 &&
      body.system[0].text === "You are StrideAI." &&
      body.system[0].cache_control.type === "ephemeral" &&
      body.messages[0].role === "user",
    body,
  );
  check(
    "anthropic max_tokens and tools, the last tool cached",
    body.max_tokens === 8192 &&
      body.tools[0].name === "get_work_item" &&
      body.tools[0].input_schema.required[0] === "id" &&
      body.tools[body.tools.length - 1].cache_control.type === "ephemeral",
    body.tools,
  );
  const roles = body.messages.map((message: any) => message.role).join(",");
  check("anthropic alternating roles", roles === "user,assistant,user,assistant,user", roles);
  check(
    "anthropic tool_use block",
    JSON.stringify(body.messages[1].content) ===
      JSON.stringify([
        { type: "text", text: "Let me check." },
        { type: "tool_use", id: "call_1", name: "get_work_item", input: { id: 12 } },
      ]),
    body.messages[1],
  );
  check(
    "anthropic tool_result block",
    body.messages[2].content[0].type === "tool_result" && body.messages[2].content[0].tool_use_id === "call_1",
    body.messages[2],
  );
  check("anthropic stream text", out.result.content === "Checking now.", out.result.content);
  check("anthropic served model", out.result.served === "claude-sonnet-4-5-20250929");
  check(
    "anthropic tool calls",
    out.result.toolCalls.length === 2 &&
      out.result.toolCalls[0].id === "toolu_01" &&
      JSON.parse(out.result.toolCalls[0].function.arguments).id === 7 &&
      out.result.toolCalls[1].function.arguments === "{}",
    out.result.toolCalls,
  );

  // A follow-up turn: tool results then the user's next message merge into one user turn, results first.
  out = await run(
    { provider: "anthropic", endpoint: "https://res.services.ai.azure.com/anthropic", apiKey: "ak", model: "claude-haiku-4-5" },
    [
      { role: "user", content: "Read #7" },
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "toolu_01", type: "function", function: { name: "get_work_item", arguments: '{"id":7}' } }],
      },
      { role: "tool", tool_call_id: "toolu_01", content: "{}" },
      { role: "user", content: "And #8?" },
    ],
  );
  check("foundry claude url", out.request.url === "https://res.services.ai.azure.com/anthropic/v1/messages", out.request.url);
  check("foundry claude has no browser opt-in header", !out.request.headers["anthropic-dangerous-direct-browser-access"]);
  const last = out.request.body.messages[2];
  check(
    "merged user turn keeps tool_result first",
    out.request.body.messages.length === 3 && last.content[0].type === "tool_result" && last.content[1].type === "text",
    out.request.body.messages,
  );

  reply = () => sse([{ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }]);
  let message = "";
  try {
    await run({ provider: "anthropic", endpoint: "", apiKey: "ak", model: "claude" });
  } catch (error) {
    message = (error as Error).message;
  }
  check("anthropic stream error", message === "Overloaded", message);

  reply = () =>
    new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }), { status: 401 });
  try {
    await run({ provider: "anthropic", endpoint: "", apiKey: "bad", model: "claude" });
  } catch (error) {
    message = (error as Error).message;
  }
  check("http error message with status", message === "invalid x-api-key (401)", message);

  try {
    await run({ provider: "openai", endpoint: "https://unreachable.example/v1", apiKey: "k", model: "m" });
  } catch (error) {
    message = (error as Error).message;
  }
  check("network error explains CORS", message.startsWith("Could not reach unreachable.example"), message);

  try {
    await run({ provider: "anthropic", endpoint: "", apiKey: "", model: "claude" });
  } catch (error) {
    message = (error as Error).message;
  }
  check("missing key", message === "Add an API key for this connection first.", message);

  reply = () =>
    new Response(
      JSON.stringify({
        model: "claude-x",
        content: [
          { type: "text", text: "OK" },
          { type: "tool_use", id: "toolu_9", name: "t", input: { a: 1 } },
        ],
      }),
      { headers: { "content-type": "application/json" } },
    );
  out = await run({ provider: "anthropic", endpoint: "", apiKey: "ak", model: "claude" });
  check(
    "anthropic non-streamed fallback",
    out.result.content === "OK" && out.result.toolCalls[0].function.arguments === '{"a":1}' && out.result.served === "claude-x",
    out.result,
  );
}

function testRouter() {
  const ask = (text: string, history: ApiMessage[] = [], focus?: "workitem" | "pullrequest") =>
    classify([...history, { role: "user", content: text }], focus);
  const cases: [string, string, "simple" | "complex" | "followUp", "workitem" | "pullrequest" | undefined][] = [
    ["hi", "Hello!", "simple", undefined],
    ["what is #123?", "", "simple", undefined],
    ["list my open bugs", "", "simple", undefined],
    ["Show my pending approvals and explain any failed pipeline runs from today.", "", "complex", undefined],
    ["Review this pull request and list the findings by severity.", "", "complex", "pullrequest"],
    ["Break this work item down into child tasks with estimates.", "", "complex", "workitem"],
    ["Prepare today's stand-up for my team", "", "complex", undefined],
    ["How is the current sprint going? Show progress, risks, and who is over capacity.", "", "complex", undefined],
    ["Explain work item #45", "", "simple", undefined],
    ["#12 kimde?", "", "simple", undefined],
    ["Bu iş öğesi için test senaryoları yaz", "", "complex", "workitem"],
    ["Sprint durumunu özetle", "", "complex", undefined],
    ["who is the author?", "", "simple", "pullrequest"],
    ["Why does the build fail with NullReferenceException at Orders.Service.Save()?", "", "complex", undefined],
  ];
  for (const [text, , expected, focus] of cases) {
    const result = ask(text, [], focus);
    check(`classify "${text}" → ${expected}`, result === expected, result);
  }
  const afterSmart: ApiMessage[] = [
    { role: "user", content: "Break #4 into tasks" },
    { role: "assistant", content: "Here is the plan…", meta: { ref: "c/smart", model: "Big", tier: "smart", auto: "complex" } },
  ];
  check("short follow-up after advanced work stays advanced", ask("yes, go ahead", afterSmart) === "followUp");
  check("lookup after advanced work goes fast", ask("show #5", afterSmart) === "simple");
  check(
    "follow-up after fast work stays fast",
    ask("yes", [afterSmart[0], { role: "assistant", content: "x", meta: { ref: "c/fast", model: "Small", tier: "fast" } }]) === "simple",
  );

  const settings: LoadedSettings = {
    shared: {
      connections: [
        {
          id: "az",
          name: "Azure",
          provider: "azure",
          endpoint: "https://r.openai.azure.com",
          apiVersion: "",
          sharedKey: "shared",
          models: [
            { id: "gpt-4.1", label: "GPT-4.1", tier: "smart" },
            { id: "gpt-4.1-mini", label: "", tier: "fast" },
          ],
        },
        {
          id: "cl",
          name: "Claude",
          provider: "anthropic",
          endpoint: "",
          apiVersion: "",
          sharedKey: "",
          models: [{ id: "claude-sonnet-4-5", label: "Sonnet", tier: "smart" }],
        },
      ],
      defaultModel: "auto",
      allowModelChoice: true,
      defaultSystemPrompt: "",
      workItemTypePrompts: {},
      brief: "",
      contentLanguage: "",
      currency: "$",
      teamPrompts: [],
      limits: normalizeLimits(undefined),
      extraLimits: {},
      insights: normalizeInsights(undefined),
      fields: {},
      safety: DEFAULT_SAFETY,
      teammates: DEFAULT_TEAMMATES,
      grounding: DEFAULT_GROUNDING,
      features: DEFAULT_FEATURES,
      health: DEFAULT_HEALTH,
    },
    personalKeys: {},
    preferredModel: "",
    uiLanguage: "",
    role: "",
    canManage: true,
  };
  const options = modelOptions(settings);
  check("options include all models", options.map((option) => option.ref).join(",") === "az/gpt-4.1,az/gpt-4.1-mini,cl/claude-sonnet-4-5");
  check("label falls back to id", options[1].label === "gpt-4.1-mini");
  check("claude without key is not ready", !options[2].ready && options[0].ready);
  const simple = routeModel(options, "auto", [{ role: "user", content: "what is #4?" }]);
  check("auto routes simple to fast", simple?.option.ref === "az/gpt-4.1-mini" && simple.auto === "simple", simple?.option.ref);
  const complex = routeModel(options, "auto", [{ role: "user", content: "review PR !5" }]);
  check(
    "auto routes complex to first ready advanced",
    complex?.option.ref === "az/gpt-4.1" && complex.auto === "complex",
    complex?.option.ref,
  );
  const pinned = routeModel(options, "cl/claude-sonnet-4-5", [{ role: "user", content: "hi" }]);
  check(
    "chosen model is used even for simple questions",
    pinned?.option.ref === "cl/claude-sonnet-4-5" && !pinned.auto && !pinned.option.ready,
  );
  check(
    "user choice honored when allowed",
    activeChoice({ ...settings, preferredModel: "cl/claude-sonnet-4-5" }, options) === "cl/claude-sonnet-4-5",
  );
  check(
    "user choice ignored when not allowed",
    activeChoice(
      { ...settings, preferredModel: "cl/claude-sonnet-4-5", shared: { ...settings.shared, allowModelChoice: false } },
      options,
    ) === "auto",
  );
  check("unapproved choice falls back to default", activeChoice({ ...settings, preferredModel: "gone/model" }, options) === "auto");
  check(
    "invalid default falls back to auto",
    activeChoice({ ...settings, shared: { ...settings.shared, defaultModel: "gone/x" } }, options) === "auto",
  );
  const withKey = modelOptions({ ...settings, personalKeys: { cl: "mine" } });
  check("personal key makes claude ready", withKey[2].ready && withKey[2].target.apiKey === "mine");
  const fallbacks = fallbackOptions(withKey, withKey[0]);
  check(
    "fallback tries the same tier first, then others",
    fallbacks.map((option) => option.ref).join(",") === "cl/claude-sonnet-4-5,az/gpt-4.1-mini",
    fallbacks.map((option) => option.ref),
  );
  check(
    "fallback skips models that are not ready",
    fallbackOptions(options, options[0])
      .map((option) => option.ref)
      .join(",") === "az/gpt-4.1-mini",
  );
  const screenshot: ApiMessage[] = [{ role: "user", content: "hi", images: [{ name: "s", mime: "image/jpeg", data: "AAAA" }] }];
  check("a screenshot makes the question complex", classify(screenshot) === "complex");
}

function testCompaction() {
  const messages: ApiMessage[] = [
    { role: "user", content: "look", images: [{ name: "first", mime: "image/jpeg", data: "AAAA" }] },
    { role: "assistant", content: "ok" },
    { role: "user", content: "and this", images: [{ name: "second", mime: "image/jpeg", data: "BBBB" }] },
  ];
  const compact = compactForRequest(messages);
  const first = compact[0] as Extract<ApiMessage, { role: "user" }>;
  const last = compact[2] as Extract<ApiMessage, { role: "user" }>;
  check(
    "older screenshots are replaced by their names",
    !first.images && first.content.includes("[Screenshots shared earlier: first]"),
    first,
  );
  check("latest screenshots are sent", last.images?.[0].data === "BBBB" && last.content === "and this");
  const stored: ApiMessage[] = [{ role: "user", content: "look", images: [{ name: "gone", mime: "image/jpeg" }] }];
  const restored = compactForRequest(stored)[0] as Extract<ApiMessage, { role: "user" }>;
  check("screenshots without data are named, not sent", !restored.images && restored.content.includes("gone"));
}

async function testErrors() {
  const target: ModelTarget = { provider: "openai", endpoint: "", apiVersion: "", apiKey: "k", model: "gpt-4.1" };
  const attempt = async (status: number) => {
    reply = () => new Response(JSON.stringify({ error: { message: `status ${status}` } }), { status });
    try {
      await streamChat(target, [{ role: "user", content: "hi" }], [], () => undefined);
      return undefined;
    } catch (error) {
      return error;
    }
  };
  const limited = await attempt(429);
  check("429 is a retryable model error", limited instanceof ModelError && limited.retryable && limited.status === 429, String(limited));
  const overloaded = await attempt(529);
  check("529 is retryable", overloaded instanceof ModelError && overloaded.retryable);
  const denied = await attempt(401);
  check("401 is not retryable", denied instanceof ModelError && !denied.retryable);
  const offline = await streamChat(
    { ...target, provider: "compatible", endpoint: "https://unreachable.example/v1" },
    [{ role: "user", content: "hi" }],
    [],
    () => undefined,
  ).catch((error) => error);
  check("network failure is retryable", offline instanceof ModelError && offline.retryable && offline.status === 0, String(offline));

  // What people see instead of the provider's raw error.
  const problems: [number, string, string][] = [
    [401, "invalid x-api-key (401)", "key"],
    [403, "permission denied", "access"],
    [403, "Your credit balance is too low", "quota"],
    [404, "model not found", "notFound"],
    [429, "Rate limit reached", "rateLimit"],
    [429, "You exceeded your current quota", "quota"],
    [400, "This model's maximum context length is 128000 tokens", "tooLong"],
    [400, "Invalid value for temperature", "request"],
    [413, "Request too large", "tooLong"],
    [504, "Gateway timeout", "timeout"],
    [529, "Overloaded", "busy"],
    [0, "Could not reach api.example", "unreachable"],
  ];
  for (const [status, message, expected] of problems)
    check(`${status} "${message}" reads as ${expected}`, modelProblem(new ModelError(message, status, false)) === expected);
  check("errors that didn't come from the model keep their own text", modelProblem(new Error("x")) === undefined);
  const rejected = new ModelError("invalid x-api-key (401)", 401, false);
  const base = { connection: "Anthropic", model: "Claude Sonnet", ownKey: false, canManage: false };
  const member = modelErrorNotice(rejected, base);
  check(
    "a member is told the key was rejected and to ask an administrator, with no settings button",
    !!member &&
      /rejected the API key/.test(member.text) &&
      /administrator/.test(member.fix || "") &&
      !member.open &&
      !/x-api-key/.test(member.text),
    member,
  );
  check("the provider's words stay in the details, once", member?.detail === "401 · invalid x-api-key", member?.detail);
  const admin = modelErrorNotice(rejected, { ...base, canManage: true });
  check(
    "an administrator gets a button to Settings → Models",
    admin?.open === "models" && /Settings → Models/.test(admin.fix || ""),
    admin,
  );
  const own = modelErrorNotice(rejected, { ...base, ownKey: true });
  check("someone using their own key is sent to their preferences", own?.open === "preferences" && /your own key/.test(own.fix || ""), own);
  const busy = modelErrorNotice(new ModelError("Overloaded", 529, true), { ...base, canManage: true });
  check("a busy model says to try again, without a settings fix", !!busy && /Try again/.test(busy.text) && !busy.fix && !busy.open, busy);
  const missing = modelErrorNotice(new ModelError("model not found", 404, false), { ...base, ownKey: true });
  check(
    "a wrong model name goes to the administrator even with an own key",
    missing?.open === undefined && /administrator/.test(missing?.fix || ""),
    missing,
  );
  check(
    "connection tests show the plain message and the provider's words",
    modelErrorLine(rejected, "Anthropic", "Claude Sonnet") ===
      "Anthropic rejected the API key, so the model couldn't answer. (401 · invalid x-api-key)",
  );
  await testRecovery(target);
}

/** A stream of server-sent events that sends `first`, then breaks, or stays open until the request is aborted. */
function brokenStream(first: string, then: "drop" | "silence"): Response {
  const signal = captured[captured.length - 1].init?.signal;
  const stream = new ReadableStream({
    start(controller) {
      if (first) controller.enqueue(new TextEncoder().encode(first));
      if (then === "drop") controller.error(new TypeError("network error"));
      else signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream" } });
}

async function testRecovery(target: ModelTarget) {
  const hi: ApiMessage[] = [{ role: "user", content: "hi" }];
  const ask = (signal?: AbortSignal) => streamChat(target, hi, [], () => undefined, signal).catch((error: unknown) => error);

  reply = () => brokenStream('data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n', "drop");
  const dropped = await ask();
  check(
    "a connection that drops mid-answer is a retryable model error, not raw browser text",
    dropped instanceof ModelError && dropped.retryable && modelProblem(dropped) === "busy",
    String(dropped),
  );
  reply = () => sse([{ error: { message: "upstream exploded" } }]);
  const reported = await ask();
  check(
    "an error inside an OpenAI stream is a retryable model error",
    reported instanceof ModelError && reported.retryable,
    String(reported),
  );
  reply = () => new Response("<html>Bad gateway</html>", { headers: { "content-type": "application/json" } });
  const garbled = await ask();
  check("an answer that isn't JSON is a retryable model error", garbled instanceof ModelError && garbled.retryable, String(garbled));

  streamLimits.stallMs = 30;
  reply = () => brokenStream("", "silence");
  const silent = await ask();
  check("a model that goes silent times out", modelProblem(silent) === "timeout" && (silent as ModelError).retryable, String(silent));
  streamLimits.stallMs = 300_000;
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 20);
  const stopped = await ask(stop.signal);
  check("Stop is not turned into a model error", !(stopped instanceof ModelError) && stop.signal.aborted, String(stopped));
  // Stop pressed during the wait before a retry: the next call must not go out on a signal that can no longer stop it.
  const sentBefore = captured.length;
  reply = openAiStream;
  const late = await ask(stop.signal);
  check(
    "a call that starts after Stop goes out already stopped",
    captured.length > sentBefore && captured.slice(sentBefore).every((call) => call.init?.signal?.aborted),
    String(late),
  );

  const waits = (error: unknown) => [0, 1, 2, 3].map((attempt) => retryWait(error, attempt));
  check(
    "a busy model is asked again three times, waiting longer each time",
    String(waits(new ModelError("Overloaded", 529, true))) === "2000,6000,15000,",
  );
  check("a rate limit is retried", retryWait(new ModelError("Rate limit reached", 429, true), 0) === 2000);
  check("a dropped connection is retried", retryWait(dropped, 0) === 2000);
  check("an address that can't be reached gets one more try", String(waits(new ModelError("Could not reach x", 0, true))) === "2000,,,");
  check("a used-up quota is never retried", retryWait(new ModelError("You exceeded your current quota", 429, true), 0) === undefined);
  check("a rejected key is never retried", retryWait(new ModelError("invalid key", 401, false), 0) === undefined);
  check("a too-long conversation is not simply sent again", retryWait(new ModelError("prompt is too long", 400, false), 0) === undefined);
  check("an error that isn't the model's is not retried", retryWait(new Error("boom"), 0) === undefined);

  const waiting = new AbortController();
  const began = Date.now();
  setTimeout(() => waiting.abort(), 10);
  await pause(5000, waiting.signal);
  check("Stop ends the wait before a retry", Date.now() - began < 1000);

  check("cut-off arguments are broken", brokenToolArgs('{"ids":[1,'));
  check("arguments that aren't an object are broken", brokenToolArgs('"text"') && brokenToolArgs("null"));
  check("complete and empty arguments are fine", !brokenToolArgs('{"ids":[1]}') && !brokenToolArgs(""));

  const long = "x".repeat(3000);
  const history: ApiMessage[] = [1, 2, 3, 4].map((id) => ({ role: "tool" as const, tool_call_id: `c${id}`, content: long }));
  const sizes = (tight: boolean) => compactForRequest(history, tight).map((message) => String(message.content).length);
  check(
    "a normal request keeps recent tool results whole",
    sizes(false).every((size) => size === 3000),
    sizes(false),
  );
  const tight = sizes(true);
  check(
    "a too-long conversation keeps only the last two results whole",
    tight[0] < 500 && tight[1] < 500 && tight[2] === 3000 && tight[3] === 3000,
    tight,
  );

  const meta = { ref: "r", model: "m", tier: "smart" as const };
  const asked: ApiMessage = { role: "user", content: "hi" };
  const chat = (last: ApiMessage): Conversation => ({ id: "c", title: "t", updatedAt: 1, messages: [asked, last] });
  const cut = chat({ role: "assistant", content: "Hel", meta: { ...meta, cutOff: true } });
  check("an answer that broke off is recognised", endsCutOff(cut) && !endsCutOff(chat({ role: "assistant", content: "Hello", meta })));
  check("Retry drops only the broken-off answer", withoutCutOff(cut).messages.length === 1 && withoutCutOff(cut).messages[0] === asked);
  const whole = chat({ role: "assistant", content: "Hello", meta });
  check("a complete answer is never dropped", withoutCutOff(whole) === whole);

  // What gets a Continue button after a reload: a question or tool results with no answer, never a finished chat.
  const call = { id: "c1", type: "function" as const, function: { name: "get_work_item", arguments: "{}" } };
  const result: ApiMessage = { role: "tool", tool_call_id: "c1", content: "{}" };
  check("a question with no answer is unfinished", unfinished({ ...whole, messages: [asked] }));
  check("tool results with no answer are unfinished", unfinished(chat(result)));
  check("a tool call that never ran is unfinished", unfinished(chat({ role: "assistant", content: null, tool_calls: [call], meta })));
  check("an answer that broke off is unfinished", unfinished(cut));
  check("a finished answer is not", !unfinished(whole) && !unfinished({ ...whole, messages: [] }));
  const awaitingApproval = {
    ...chat({ role: "assistant", content: null, tool_calls: [call], meta }),
    pending: [{ toolCallId: "c1", name: "update_work_items", args: {} }],
  };
  check("a chat waiting for approval is not unfinished", !unfinished(awaitingApproval));
  check("a shared chat is left alone", !unfinished({ ...chat(result), shared: {} as Conversation["shared"] }));

  // A call that keeps failing the same way is not run a third time; a different call, or one that works, is untouched.
  let ran = 0;
  let outcome = JSON.stringify({ error: "Azure DevOps request failed (503): busy" });
  const guarded = repeatGuard(async () => {
    ran++;
    return outcome;
  });
  await guarded("search_work_items", { text: "checkout" });
  const second = await guarded("search_work_items", { text: "checkout" });
  const third = await guarded("search_work_items", { text: "checkout" });
  check("a failing call may be tried twice", ran === 2 && second === outcome, { ran, second });
  check("the third identical try is refused without running", third === REPEAT_OUTPUT && ran === 2, { ran, third });
  await guarded("search_work_items", { text: "guest checkout" });
  check("other arguments still run", ran === 3);
  outcome = JSON.stringify({ items: [] });
  const fine = repeatGuard(async () => outcome);
  await fine("list", {});
  await fine("list", {});
  check("a call that works is never refused", (await fine("list", {})) === outcome);

  // A crash shows a plain sentence and a way on; the raw text is only under Details.
  const raw = "Cannot read properties of undefined (reading 'map')";
  const crashed = new PageBoundary({ children: null });
  crashed.state = PageBoundary.getDerivedStateFromError(new TypeError(raw));
  const page = renderToStaticMarkup(crashed.render() as ReactElement);
  const outsideDetails = (html: string) => html.replace(/<details>.*<\/details>/s, "");
  check(
    "a page crash says the chats are saved and offers Reload",
    /Your chats are saved/.test(page) && /<button[^>]*>Reload<\/button>/.test(page),
    page,
  );
  check(
    "a page crash keeps the raw error under Details",
    page.includes("Cannot read properties") && !outsideDetails(page).includes("Cannot read"),
    page,
  );
  const card = new ErrorBoundary({ children: null, label: "card" });
  card.state = ErrorBoundary.getDerivedStateFromError(new TypeError(raw));
  const cardHtml = renderToStaticMarkup(card.render() as ReactElement);
  check(
    "a broken card keeps the raw error under Details",
    cardHtml.includes("Cannot read properties") && !outsideDetails(cardHtml).includes("Cannot read"),
    cardHtml,
  );

  const fault = turnError(new TypeError("Cannot read properties of undefined (reading 'x')"));
  check(
    "a fault in the page reads as a plain sentence with the text under Details",
    typeof fault === "object" && /saved/.test(fault.text) && /Cannot read/.test(fault.detail) && !/Cannot read/.test(fault.text),
    fault,
  );
  check("StrideAI's own messages stay as written", turnError(new Error("Choose a model first.")) === "Choose a model first.");
  const refused = turnError(new Error("Azure DevOps request failed (503): TF400733"));
  check(
    "an Azure DevOps outage reads as a plain sentence",
    typeof refused === "object" && !/TF400733/.test(refused.text) && /503/.test(refused.detail),
    refused,
  );
}

async function testUsage() {
  (globalThis as any).window = globalThis;
  (documents as Map<string, any>).set("Default:p1-u2-" + monthKey(), {
    id: "p1-u2-" + monthKey(),
    projectId: "p1",
    userId: "u2",
    userName: "Bea",
    month: monthKey(),
    models: { "az/gpt-4.1": { label: "GPT-4.1", answers: 3, input: 3000, output: 600 } },
    updatedAt: 1,
  });
  await recordUsage("p1", { id: "u1", name: "Ali" }, "az/gpt-4.1-mini", "Mini", { input: 1000, output: 200 }, true);
  await recordUsage("p1", { id: "u1", name: "Ali" }, "az/gpt-4.1", "GPT-4.1", { input: 5000, output: 1000, estimated: true }, false);
  await new Promise((resolve) => setTimeout(resolve, 3300));
  const own = (documents as Map<string, any>).get("Default:p1-u1-" + monthKey());
  check(
    "usage is written once, batched",
    own && own.models["az/gpt-4.1-mini"].answers === 1 && own.models["az/gpt-4.1"].input === 5000,
    own,
  );
  check(
    "auto savings are tracked on the fast model",
    own.models["az/gpt-4.1-mini"].autoFastAnswers === 1 && own.models["az/gpt-4.1-mini"].autoFastInput === 1000,
  );
  const docs = await loadUsage("p1", monthKey());
  const rows = summarizeUsage(docs);
  const big = rows.find((row) => row.ref === "az/gpt-4.1");
  check(
    "usage sums people per model",
    docs.length === 2 && big?.answers === 4 && big.input === 8000 && big.people === 2 && big.estimated === true,
    rows,
  );
  check("rows sorted by answers", rows[0].ref === "az/gpt-4.1");
  check("cost per million tokens", cost(2_000_000, 500_000, { inputPrice: 2, outputPrice: 8 }) === 8 && cost(1, 1, {}) === undefined);
  check("other projects are excluded", (await loadUsage("p2", monthKey())).length === 0);
}

async function testSettings() {
  const project = { id: "p1", name: "Contoso", collectionUri: "https://dev.azure.com/contoso/" } as any;
  adoProperty = JSON.stringify({
    endpoint: "https://old.openai.azure.com",
    model: "gpt-4o",
    apiVersion: "2024-10-21",
    sharedApiKey: "",
    defaultSystemPrompt: "Be brief.",
  });
  documents.set("User:key-p1", { id: "key-p1", apiKey: "sample-legacy-key" });
  let loaded = await loadSettings(project);
  const connection = loaded.shared.connections[0];
  check(
    "legacy settings become one Azure connection",
    loaded.shared.connections.length === 1 &&
      connection.id === "default" &&
      connection.provider === "azure" &&
      connection.endpoint === "https://old.openai.azure.com" &&
      connection.apiVersion === "2024-10-21",
    loaded.shared,
  );
  check(
    "legacy model becomes an advanced model",
    connection.models.length === 1 && connection.models[0].id === "gpt-4o" && connection.models[0].tier === "smart",
  );
  check(
    "legacy defaults",
    loaded.shared.defaultModel === "auto" && loaded.shared.allowModelChoice === true && loaded.shared.defaultSystemPrompt === "Be brief.",
  );
  check("legacy personal key maps to the legacy connection", loaded.personalKeys.default === "sample-legacy-key", loaded.personalKeys);
  const options = modelOptions(loaded);
  check(
    "migrated model is ready with the personal key",
    options.length === 1 && options[0].ready && options[0].target.apiKey === "sample-legacy-key",
  );

  await savePersonal("p1", { default: " sample-legacy-key ", cl: "  ", other: "x" }, "default/gpt-4o");
  const stored = documents.get("User:key-p1");
  check(
    "personal save trims keys, drops empty ones and the old field",
    JSON.stringify(stored.keys) === JSON.stringify({ default: "sample-legacy-key", other: "x" }) &&
      !("apiKey" in stored) &&
      stored.model === "default/gpt-4o",
    stored,
  );
  loaded = await loadSettings(project);
  check(
    "model choice loads back",
    loaded.preferredModel === "default/gpt-4o" && activeChoice(loaded, modelOptions(loaded)) === "default/gpt-4o",
  );

  adoProperty = JSON.stringify({
    connections: [{ id: "x1", provider: "nope", models: [{ id: "m1", tier: "weird" }, { label: "no id" }] }],
    allowModelChoice: false,
    defaultModel: "x1/m1",
  });
  loaded = await loadSettings(project);
  const normalized = loaded.shared.connections[0];
  check("unknown provider falls back to azure with a name", normalized.provider === "azure" && normalized.name === "Azure OpenAI");
  check(
    "models without id are dropped and tiers normalized",
    normalized.models.length === 1 && normalized.models[0].tier === "smart" && normalized.models[0].label === "",
  );
  check("explicit settings kept", loaded.shared.allowModelChoice === false && loaded.shared.defaultModel === "x1/m1");
  check("member cannot pick when choice is off", activeChoice(loaded, modelOptions(loaded)) === "x1/m1");
}

async function testEffort() {
  const served = (model: string) => () => sse([{ model, choices: [{ delta: { content: "ok" } }] }, "data: [DONE]\n\n"]);
  const refusal = (message: string) => new Response(JSON.stringify({ error: { message } }), { status: 400 });
  const ask = async (target: ModelTarget, effort?: "low") => {
    captured = [];
    await streamChat(target, [{ role: "user", content: "hi" }], tools, () => undefined, undefined, effort);
    return captured.map((call) => call.body.reasoning_effort);
  };
  const azure = (model: string, endpoint = "https://e1.openai.azure.com"): ModelTarget => ({
    provider: "azure",
    endpoint,
    apiVersion: "2025-04-01-preview",
    apiKey: "k",
    model,
  });
  const same = (actual: unknown, expected: unknown) => JSON.stringify(actual) === JSON.stringify(expected);

  reply = served("gpt-5-mini-2025-08-07");
  check("effort: a GPT-5 deployment thinks less for simple questions", same(await ask(azure("gpt-5-mini"), "low"), ["low"]));
  check("effort: complex questions keep the model's own effort", same(await ask(azure("gpt-5-mini")), [undefined]));
  check("effort: o-series too", same(await ask({ provider: "openai", endpoint: "", apiKey: "k", model: "o4-mini" }, "low"), ["low"]));
  reply = openAiStream;
  const plain = [await ask(azure("gpt-4.1"), "low"), await ask(azure("gpt-5-chat"), "low"), await ask(azure("gpt-5.1-chat"), "low")];
  check("effort: never sent to models that don't reason", same(plain, [[undefined], [undefined], [undefined]]), plain);

  reply = served("gpt-5-2025-08-07");
  const named = [await ask(azure("chat-prod"), "low"), await ask(azure("chat-prod"), "low")];
  check("effort: a deployment with any name is learned from the model it reports", same(named, [[undefined], ["low"]]), named);

  // Refuses reasoning_effort whenever it is sent, like a router or an older API version can.
  reply = () =>
    "reasoning_effort" in captured[captured.length - 1].body
      ? refusal("Unsupported parameter: 'reasoning_effort' is not supported with this model. (400)")
      : served("gpt-5-mini-2025-08-07")();
  const strict = azure("o3-mini", "https://e2.openai.azure.com");
  const refused = [await ask(strict, "low"), await ask(strict, "low")];
  check(
    "effort: a model that refuses it is asked again without it, and never gets it again",
    same(refused, [["low", undefined], [undefined]]),
    refused,
  );
  const router = azure("model-router", "https://e3.services.ai.azure.com");
  const learned = [await ask(router, "low"), await ask(router, "low"), await ask(router, "low")];
  check(
    "effort: learned from a router, then dropped when it refuses",
    same(learned, [[undefined], ["low", undefined], [undefined]]),
    learned,
  );

  reply = () => refusal("The request is invalid");
  const other = await ask(azure("gpt-5-mini", "https://e4.openai.azure.com"), "low").catch((error) => error);
  check("effort: other errors are not retried", other instanceof ModelError && captured.length === 1, String(other));
  reply = () => sse([{ type: "message_start", message: { model: "claude-sonnet-4-5" } }, { type: "message_stop" }]);
  check(
    "effort: never sent to Claude",
    same(await ask({ provider: "anthropic", endpoint: "", apiKey: "k", model: "claude-sonnet-4-5" }, "low"), [undefined]),
  );
}

function testPresets() {
  const blank = { id: "c1", name: "", provider: "compatible" as const, endpoint: "", apiVersion: "", sharedKey: "", models: [] };
  const ollama = COMPATIBLE_PRESETS.find((preset) => preset.id === "ollama")!;
  const applied = { ...blank, ...applyPreset(blank, ollama) };
  check(
    "presets: Ollama fills a local http endpoint, a name, and a starter model",
    applied.endpoint === "http://localhost:11434/v1" &&
      applied.name === "Ollama" &&
      applied.models.length === 1 &&
      applied.models[0].id === "llama3.1",
    applied,
  );
  check(
    "presets: the endpoint is recognised afterwards",
    matchingPreset(applied)?.id === "ollama" && matchingPreset({ ...applied, endpoint: "http://localhost:11434/v1/" })?.id === "ollama",
  );
  const named = { ...blank, name: "Team gateway", models: [{ id: "my-model", label: "Mine", tier: "smart" as const }] };
  const kept = {
    ...named,
    ...applyPreset(
      named,
      COMPATIBLE_PRESETS.find((preset) => preset.id === "litellm")!,
    ),
  };
  check(
    "presets: a chosen name and existing models are kept",
    kept.name === "Team gateway" && kept.models[0].id === "my-model" && kept.endpoint === "http://localhost:4000/v1",
  );
  check(
    "presets: local presets are http://localhost, the rest https",
    COMPATIBLE_PRESETS.every((preset) =>
      preset.local ? /^http:\/\/localhost:\d+\/v1$/.test(preset.endpoint) : preset.endpoint.startsWith("https://"),
    ),
  );
}

async function testCatalog() {
  const json =
    (value: unknown, status = 200) =>
    () =>
      new Response(JSON.stringify(value), { status });
  // OpenAI: only chat models that the chat completions API can call, and the key only to api.openai.com.
  captured = [];
  reply = json({
    data: [
      { id: "gpt-4.1" },
      { id: "gpt-4.1-mini" },
      { id: "o4-mini" },
      { id: "text-embedding-3-small" },
      { id: "whisper-1" },
      { id: "gpt-4o-realtime-preview" },
      { id: "gpt-3.5-turbo-instruct" },
      { id: "gpt-5-codex" },
      { id: "o3-pro" },
      { id: "dall-e-3" },
      { id: "gpt-image-1" },
      { id: "omni-moderation-latest" },
      { id: "gpt-4.1" },
    ],
  });
  const openai = await listModels({ provider: "openai", endpoint: "", apiKey: "sk-test" });
  check(
    "catalog: OpenAI lists only chat models",
    JSON.stringify(openai.map((m) => m.id)) === JSON.stringify(["gpt-4.1", "gpt-4.1-mini", "o4-mini"]),
    openai,
  );
  check("catalog: OpenAI asks its own endpoint", captured[0]?.url === "https://api.openai.com/v1/models", captured[0]?.url);
  check("catalog: OpenAI sends the key as a bearer token", captured[0]?.headers.Authorization === "Bearer sk-test");
  check(
    "catalog: no redirect may carry the key elsewhere",
    captured[0]?.init?.redirect === "error" && captured[0]?.init?.credentials === "omit",
  );

  // Anthropic: /v1/models with its headers, display names kept.
  captured = [];
  reply = json({ data: [{ id: "claude-sonnet-4-5", display_name: "Claude Sonnet 4.5" }, { id: "claude-haiku-4-5" }] });
  const claude = await listModels({ provider: "anthropic", endpoint: "https://api.anthropic.com/v1", apiKey: "ak" });
  check("catalog: Anthropic lists its models", claude.length === 2 && claude[1].name === "Claude Sonnet 4.5", claude);
  check("catalog: Anthropic URL", captured[0]?.url === "https://api.anthropic.com/v1/models?limit=1000", captured[0]?.url);
  check(
    "catalog: Anthropic headers",
    captured[0]?.headers["x-api-key"] === "ak" && !!captured[0]?.headers["anthropic-version"] && !captured[0]?.headers.Authorization,
  );
  captured = [];
  await listModels({ provider: "anthropic", endpoint: "https://contoso.services.ai.azure.com/anthropic", apiKey: "ak" });
  check(
    "catalog: Claude in Foundry asks the Foundry resource, without the browser opt-in header",
    captured[0]?.url === "https://contoso.services.ai.azure.com/anthropic/v1/models?limit=1000" &&
      !captured[0]?.headers["anthropic-dangerous-direct-browser-access"],
    captured[0],
  );

  // OpenRouter reports tool support; keep only models that take tools, and other vendors' names (Gemini Pro, Llama Instruct).
  captured = [];
  reply = json({
    data: [
      { id: "google/gemini-2.5-pro", name: "Gemini 2.5 Pro", supported_parameters: ["tools", "temperature"] },
      { id: "meta-llama/llama-3.1-8b-instruct", supported_parameters: ["tools"] },
      { id: "some/no-tools", supported_parameters: ["temperature"] },
    ],
  });
  const router = await listModels({ provider: "compatible", endpoint: "https://openrouter.ai/api/v1", apiKey: "or" });
  check(
    "catalog: OpenRouter keeps tool-calling models only",
    JSON.stringify(router.map((m) => m.id)) === JSON.stringify(["google/gemini-2.5-pro", "meta-llama/llama-3.1-8b-instruct"]),
    router,
  );

  // A local runtime without a key: no Authorization header, embedding models left out.
  captured = [];
  reply = json({ data: [{ id: "llama3.1:latest" }, { id: "qwen2.5-7b-instruct" }, { id: "nomic-embed-text" }] });
  const local = await listModels({ provider: "compatible", endpoint: "http://localhost:11434/v1/", apiKey: "" });
  check(
    "catalog: local runtime lists chat models",
    JSON.stringify(local.map((m) => m.id)) === JSON.stringify(["llama3.1:latest", "qwen2.5-7b-instruct"]),
    local,
  );
  check(
    "catalog: local runtime URL and no key",
    captured[0]?.url === "http://localhost:11434/v1/models" && !captured[0]?.headers.Authorization,
    captured[0],
  );

  // Errors are readable and never retried; Azure can't list deployments; plain http is refused for remote hosts.
  reply = json({}, 404);
  const missing = await listModels({ provider: "compatible", endpoint: "https://gateway.example/v1", apiKey: "k" }).catch((error) => error);
  check(
    "catalog: no list endpoint says to type the name",
    missing instanceof ModelError && /Type the model name/.test(missing.message),
    missing?.message,
  );
  reply = json({ error: { message: "Incorrect API key provided" } }, 401);
  const denied = await listModels({ provider: "openai", endpoint: "", apiKey: "bad" }).catch((error) => error);
  check(
    "catalog: a wrong key shows the provider's message",
    denied instanceof ModelError && /Incorrect API key/.test(denied.message),
    denied?.message,
  );
  const offline = await listModels({ provider: "openai", endpoint: "https://unreachable.example/v1", apiKey: "k" }).catch((error) => error);
  check("catalog: unreachable endpoint mentions CORS", /CORS/.test(String(offline?.message)), offline?.message);
  const noKey = await listModels({ provider: "openai", endpoint: "", apiKey: "" }).catch((error) => error);
  check("catalog: a key is required before asking", /API key/.test(String(noKey?.message)));
  check("catalog: Azure keys can't list deployments", !canListModels("azure") && canListModels("openai") && canListModels("compatible"));
  captured = [];
  const insecure = await listModels({ provider: "compatible", endpoint: "http://models.example/v1", apiKey: "k" }).catch((error) => error);
  check("catalog: the key never goes over plain http to a remote host", /https/.test(String(insecure?.message)) && captured.length === 0);
}

(async () => {
  testPresets();
  await testClient();
  await testEffort();
  testRouter();
  testCompaction();
  await testSettings();
  await testErrors();
  await testUsage();
  await testCatalog();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
