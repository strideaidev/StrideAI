// No task library: everything comes from the environment the agent sets for each task step.
import * as http from "http";
import * as https from "https";
import * as tls from "tls";
import * as fs from "fs";
import * as path from "path";
import { maskSecrets } from "../../src/features/security/security";

/** A task input; the agent passes each one as INPUT_<NAME>. */
/** An input as the agent passed it. A macro the pipeline couldn't expand, such as $(StrideAIKey) when the variable isn't set, counts as empty. */
export function input(name: string, required = false): string {
  const raw = (process.env[`INPUT_${name.replace(/[ .]/g, "_").toUpperCase()}`] || "").trim();
  const value = /^\$\([^)]*\)$/.test(raw) ? "" : raw;
  if (required && !value) throw new Error(`The ${name} input is required.`);
  return value;
}

export function boolInput(name: string, fallback = false): boolean {
  const value = input(name);
  return value ? /^(true|yes|1)$/i.test(value) : fallback;
}

export function intInput(name: string, fallback: number, min: number, max: number): number {
  const value = Number(input(name));
  return Number.isFinite(value) && input(name) !== "" ? Math.max(min, Math.min(max, Math.round(value))) : fallback;
}

/** A pipeline variable such as Build.BuildId, as the agent exposes it in the environment. */
export function variable(name: string): string {
  return (process.env[name.replace(/\./g, "_").toUpperCase()] || "").trim();
}

const escapeData = (value: string) => value.replace(/%/g, "%AZP25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
const escapeProperty = (value: string) => escapeData(value).replace(/]/g, "%5D").replace(/;/g, "%3B");

let write: (line: string) => void = (line) => {
  process.stdout.write(`${line}\n`);
};

/** Lets tests capture what a task logs. */
export function setWriter(writer: (line: string) => void): void {
  write = writer;
}

export function command(name: string, properties: Record<string, string>, data = ""): void {
  const props = Object.entries(properties)
    .map(([key, value]) => `${key}=${escapeProperty(value)}`)
    .join(";");
  write(`##vso[${name}${props ? ` ${props}` : ""}]${escapeData(data)}`);
}

export const log = (message: string) => write(message.replace(/##(?=\s*(vso)?\[)/gi, "# #"));
export const warn = (message: string) => command("task.logissue", { type: "warning" }, message);
export const error = (message: string) => command("task.logissue", { type: "error" }, message);
/** Hides a value in every later log line, even when it didn't come from a secret variable. */
export const setSecret = (value: string) => {
  if (value) command("task.setsecret", {}, value);
};
export const setOutput = (name: string, value: string) => command("task.setvariable", { variable: name, isOutput: "true" }, value);
export const uploadSummary = (path: string) => command("task.uploadsummary", {}, path);

export type TaskResult = "Succeeded" | "SucceededWithIssues" | "Failed";

export function finish(result: TaskResult, message: string): void {
  command("task.complete", { result }, message);
}

/** Runs a task and turns any error into a failed step with a readable message. */
export async function main(run: () => Promise<{ result: TaskResult; message: string }>): Promise<void> {
  try {
    const { result, message } = await run();
    finish(result, message);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    error(message);
    finish("Failed", message);
  }
}

export interface HttpResponse {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
  text(): string;
}

export interface HttpRequest {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export type Transport = (url: string, request: HttpRequest) => Promise<HttpResponse>;

const MAX_RESPONSE = 50 * 1024 * 1024;

/** The agent's TLS settings (agent config --sslcacert / --sslskipcertvalidation), so calls to services outside Azure DevOps work behind an inspecting proxy. */
function tlsOptions(): { ca?: (string | Buffer)[]; rejectUnauthorized?: boolean } {
  const options: { ca?: (string | Buffer)[]; rejectUnauthorized?: boolean } = {};
  const caFile = variable("Agent.CAInfo");
  if (caFile) {
    try {
      options.ca = [...tls.rootCertificates, fs.readFileSync(caFile, "utf8")];
    } catch {
      // An unreadable file leaves the default roots.
    }
  }
  if (/^true$/i.test(variable("Agent.SkipCertValidation"))) options.rejectUnauthorized = false;
  return options;
}

const nodeTransport: Transport = (url, request) =>
  new Promise((resolve, reject) => {
    const target = new URL(url);
    const client = target.protocol === "http:" ? http : https;
    const req = client.request(
      target,
      {
        method: request.method || "GET",
        headers: request.headers,
        timeout: request.timeoutMs || 120_000,
        ...(target.protocol === "https:" ? tlsOptions() : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_RESPONSE) {
            req.destroy(new Error(`The response from ${target.host} is larger than 50 MB.`));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          const body = Buffer.concat(chunks);
          const headers: Record<string, string> = {};
          for (const [key, value] of Object.entries(res.headers))
            headers[key.toLowerCase()] = Array.isArray(value) ? value.join(", ") : String(value ?? "");
          resolve({ status: res.statusCode || 0, headers, body, text: () => body.toString("utf8") });
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error(`${target.host} didn't answer in time.`)));
    req.on("error", reject);
    if (request.body) req.write(request.body);
    req.end();
  });

let transport: Transport = nodeTransport;

/** Lets tests answer requests without a network. */
export function setTransport(next: Transport | undefined): void {
  transport = next || nodeTransport;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Sends a request, retrying throttling and server errors twice. */
export async function send(url: string, request: HttpRequest = {}): Promise<HttpResponse> {
  for (let attempt = 0; ; attempt++) {
    const response = await transport(url, request);
    if ((response.status === 429 || response.status >= 500) && attempt < 2) {
      const after = Number(response.headers["retry-after"]);
      await wait(Number.isFinite(after) && after > 0 ? Math.min(after, 30) * 1000 : 1500 * (attempt + 1));
      continue;
    }
    return response;
  }
}

function errorText(response: HttpResponse): string {
  const text = response.text();
  try {
    const parsed = JSON.parse(text) as { message?: string; error?: { message?: string } | string };
    const message = parsed.message || (typeof parsed.error === "string" ? parsed.error : parsed.error?.message);
    if (message) return `${message} (${response.status})`;
  } catch {
    // Not JSON.
  }
  return `HTTP ${response.status}${text ? `: ${text.slice(0, 200)}` : ""}`;
}

export interface AdoContext {
  /** Organization or collection URL, ending with a slash. */
  collection: string;
  project: string;
  projectName: string;
  token: string;
}

/** The pipeline's own access token (the job's build identity) and where it may be sent. */
export function adoContext(): AdoContext {
  const collection = (variable("System.CollectionUri") || variable("System.TeamFoundationCollectionUri")).replace(/\/?$/, "/");
  const project = variable("System.TeamProjectId") || variable("System.TeamProject");
  let token = variable("System.AccessToken");
  const endpoint = process.env.ENDPOINT_AUTH_SYSTEMVSSCONNECTION;
  if (!token && endpoint) {
    try {
      token = String((JSON.parse(endpoint) as { parameters?: { AccessToken?: string } }).parameters?.AccessToken || "");
    } catch {
      token = "";
    }
  }
  if (!collection || collection === "/" || !project) throw new Error("This task must run in an Azure Pipelines job.");
  if (!token)
    throw new Error("The job's access token isn't available. Allow scripts to access the OAuth token, or map System.AccessToken.");
  setSecret(token);
  return { collection, project, projectName: variable("System.TeamProject") || project, token };
}

/** The token goes only to this collection's own host and Azure DevOps service hosts. */
export function isAdoUrl(ctx: AdoContext, url: string): boolean {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return false;
  }
  if (target.origin === new URL(ctx.collection).origin) return true;
  return (
    target.protocol === "https:" &&
    (target.hostname === "dev.azure.com" || target.hostname.endsWith(".dev.azure.com") || target.hostname.endsWith(".visualstudio.com"))
  );
}

export class AdoError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// Azure DevOps Services accepts every version used here; Server 2020 stops at 6.0, 2022 at 7.0, 2022.1 at 7.1.
let apiLevel = Infinity;
const KNOWN_LEVELS = [7.1, 7.0, 6.0, 5.0];

function withApiVersion(url: string, update: (version: number, preview: boolean) => string | undefined): string {
  return url.replace(/([?&]api-version=)(\d+\.\d+)(-preview(?:\.\d+)?)?/, (match, prefix: string, version: string, preview?: string) => {
    const next = update(Number(version), !!preview);
    return next ? `${prefix}${next}` : match;
  });
}

function fitApiVersion(url: string): string {
  return withApiVersion(url, (version, preview) => (version > apiLevel ? `${apiLevel.toFixed(1)}${preview ? "-preview" : ""}` : undefined));
}

/** The same step-down the web extension does after Azure DevOps Server rejects an API version; undefined when a retry would not help. */
function retryVersion(url: string, response: HttpResponse): string | undefined {
  let parsed: { typeKey?: string; message?: string };
  try {
    parsed = JSON.parse(response.text()) as { typeKey?: string; message?: string };
  } catch {
    return undefined;
  }
  const typeKey = parsed.typeKey || "";
  const message = parsed.message || "";
  const requested = Number(/[?&]api-version=(\d+\.\d+)/.exec(url)?.[1]);
  if (typeKey === "VssVersionOutOfRangeException" || /out of range for this server/i.test(message)) {
    const latest = Number(/latest REST API version[^0-9]*(\d+\.\d+)/i.exec(message)?.[1]);
    const next = latest || KNOWN_LEVELS.find((level) => level < requested);
    if (!next || next >= requested) return undefined;
    apiLevel = Math.min(apiLevel, next);
    return fitApiVersion(url);
  }
  if (typeKey === "VssInvalidPreviewVersionException" || /-preview flag must be supplied/i.test(message)) {
    const updated = withApiVersion(url, (version, preview) => (preview ? undefined : `${version.toFixed(1)}-preview`));
    return updated !== url ? updated : undefined;
  }
  return undefined;
}

export async function ado<T>(
  ctx: AdoContext,
  url: string,
  request: HttpRequest = {},
): Promise<{ data: T; headers: Record<string, string> }> {
  if (!isAdoUrl(ctx, url)) throw new Error(`Refusing to send the pipeline token to ${new URL(url).host}.`);
  let target = fitApiVersion(url);
  let response: HttpResponse;
  // Up to 7.1 -> 7.0 -> 6.0 -> 6.0-preview when the server's message names no version.
  for (let attempt = 0; ; attempt++) {
    response = await send(target, {
      ...request,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${ctx.token}`,
        ...(request.body ? { "Content-Type": "application/json" } : {}),
        ...request.headers,
      },
    });
    const retry = response.status === 400 && attempt < 3 ? retryVersion(target, response) : undefined;
    if (!retry) break;
    target = retry;
  }
  if (response.status === 203 || response.status === 401) throw new AdoError("The pipeline's access token was rejected.", 401);
  if (response.status >= 400) throw new AdoError(errorText(response), response.status);
  const text = response.text();
  return { data: (text ? JSON.parse(text) : {}) as T, headers: response.headers };
}

export const projectApi = (ctx: AdoContext, path: string) => `${ctx.collection}${encodeURIComponent(ctx.project)}/_apis/${path}`;

/** The organization name on Azure DevOps Services; undefined on Azure DevOps Server. */
export function organizationOf(ctx: AdoContext): string | undefined {
  const url = new URL(ctx.collection);
  if (url.hostname === "dev.azure.com") return url.pathname.split("/").filter(Boolean)[0];
  if (url.hostname.endsWith(".visualstudio.com")) return url.hostname.split(".")[0];
  return undefined;
}

/** The project's web address, ending with a slash. */
export const projectWeb = (ctx: AdoContext) => `${ctx.collection}${encodeURIComponent(ctx.projectName)}/`;
export const workItemWeb = (ctx: AdoContext, id: number) => `${projectWeb(ctx)}_workitems/edit/${id}`;

export async function getWorkItems(
  ctx: AdoContext,
  ids: number[],
  fields: string[],
): Promise<{ id: number; fields: Record<string, unknown> }[]> {
  const out: { id: number; fields: Record<string, unknown> }[] = [];
  for (let index = 0; index < ids.length; index += 200) {
    const { data } = await ado<{ value?: { id: number; fields: Record<string, unknown> }[] }>(
      ctx,
      projectApi(ctx, "wit/workitemsbatch?api-version=6.0"),
      {
        method: "POST",
        body: JSON.stringify({ ids: ids.slice(index, index + 200), fields, errorPolicy: "omit" }),
      },
    );
    out.push(...(data.value || []).filter(Boolean));
  }
  return out;
}

export async function saveWikiPage(ctx: AdoContext, path: string, content: string): Promise<string> {
  const pagePath = `/${path.replace(/^\/+/, "").replace(/\/+$/, "")}`;
  if (pagePath === "/") throw new Error("The wiki page path is empty.");
  const { data } = await ado<{ value?: { id: string; type: string }[] }>(ctx, projectApi(ctx, "wiki/wikis?api-version=6.0"));
  let wiki = (data.value || []).find((item) => item.type === "projectWiki");
  if (!wiki) {
    // A project without a wiki gets one, as the chat does; the build identity needs Contribute on the project.
    try {
      wiki = (
        await ado<{ id: string; type: string }>(ctx, projectApi(ctx, "wiki/wikis?api-version=6.0"), {
          method: "POST",
          body: JSON.stringify({ type: "projectWiki", name: `${ctx.projectName}.wiki`, projectId: ctx.project }),
        })
      ).data;
      log(`Created the project wiki ${ctx.projectName}.wiki.`);
    } catch (caught) {
      // The tasks compile for Node 10+ agents, whose Error has no options argument; the cause is kept by hand.
      const error = new Error(
        `The pipeline can't see a project wiki and couldn't create one (${caught instanceof Error ? caught.message : String(caught)}). Create the wiki once in Overview > Wiki, and when "Protect access to repositories in YAML pipelines" is on, reference the wiki repository in the YAML (resources.repositories with name <project>/<project>.wiki and a checkout step) so the job's token may reach it.`,
      );
      (error as Error & { cause?: unknown }).cause = caught;
      throw error;
    }
  }
  const pageUrl = (path: string) =>
    projectApi(ctx, `wiki/wikis/${encodeURIComponent(wiki.id)}/pages?path=${encodeURIComponent(path)}&api-version=6.0`);
  const etagOf = async (path: string): Promise<string | undefined> => {
    try {
      return (await ado(ctx, pageUrl(path))).headers.etag || "";
    } catch (caught) {
      if (caught instanceof AdoError && caught.status === 404) return undefined;
      throw caught;
    }
  };
  // Azure DevOps refuses a page whose parent doesn't exist, so missing parents are created with a heading each.
  const segments = pagePath.slice(1).split("/");
  for (let depth = 1; depth < segments.length; depth++) {
    const parent = `/${segments.slice(0, depth).join("/")}`;
    if ((await etagOf(parent)) === undefined)
      await ado(ctx, pageUrl(parent), { method: "PUT", body: JSON.stringify({ content: `# ${segments[depth - 1]}\n` }) });
  }
  const etag = await etagOf(pagePath);
  await ado(ctx, pageUrl(pagePath), { method: "PUT", headers: etag ? { "If-Match": etag } : {}, body: JSON.stringify({ content }) });
  return `${projectWeb(ctx)}_wiki/wikis/${encodeURIComponent(wiki.id)}?pagePath=${encodeURIComponent(pagePath)}`;
}

export interface ModelConfig {
  provider: "azure" | "openai" | "anthropic" | "compatible";
  endpoint: string;
  model: string;
  apiKey: string;
  apiVersion?: string;
}

const PROVIDERS = ["azure", "openai", "anthropic", "compatible"];

/** The model from the task's inputs, or undefined when none is set up. */
export function modelInputs(): ModelConfig | undefined {
  const provider = (input("provider") || "azure").toLowerCase();
  const model = input("model");
  const apiKey = input("apiKey");
  let endpoint = input("endpoint").replace(/\/+$/, "");
  if (!model && !apiKey && !endpoint) return undefined;
  if (!PROVIDERS.includes(provider)) throw new Error(`Unknown model provider: ${provider}.`);
  if (provider === "openai" && !endpoint) endpoint = "https://api.openai.com/v1";
  if (provider === "anthropic" && !endpoint) endpoint = "https://api.anthropic.com";
  if (!endpoint || !model) throw new Error("Set the model endpoint and the model (the deployment name for Azure OpenAI).");
  if (!apiKey) throw new Error("Set the model API key; use a secret pipeline variable such as $(StrideAIKey).");
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error("The model endpoint isn't a valid URL.");
  }
  if (url.protocol !== "https:") throw new Error("The model endpoint must use HTTPS.");
  setSecret(apiKey);
  return { provider: provider as ModelConfig["provider"], endpoint, model, apiKey, apiVersion: input("apiVersion") || undefined };
}

export interface Completion {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

/** One answer from the model, without tools or streaming. Secrets in either text are masked before it leaves the agent. */
export async function askModel(config: ModelConfig, systemText: string, userText: string, maxTokens = 4000): Promise<Completion> {
  const system = maskSecrets(systemText);
  const user = maskSecrets(userText);
  if (config.provider === "anthropic") {
    const url = config.endpoint.endsWith("/messages")
      ? config.endpoint
      : config.endpoint.endsWith("/v1")
        ? `${config.endpoint}/messages`
        : `${config.endpoint}/v1/messages`;
    const response = await send(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": config.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: config.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
    });
    if (response.status >= 400) throw new Error(`The model didn't answer: ${errorText(response)}`);
    const data = JSON.parse(response.text()) as {
      content?: { type: string; text?: string }[];
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    return {
      text: (data.content || [])
        .filter((block) => block.type === "text")
        .map((block) => block.text || "")
        .join(""),
      inputTokens: data.usage?.input_tokens,
      outputTokens: data.usage?.output_tokens,
    };
  }
  let url: string;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.provider === "azure") {
    headers["api-key"] = config.apiKey;
    const base = config.endpoint.replace(/\/openai(\/v1)?$/i, "");
    url = config.endpoint.endsWith("/chat/completions")
      ? config.endpoint
      : config.apiVersion
        ? `${base}/openai/deployments/${encodeURIComponent(config.model)}/chat/completions?api-version=${encodeURIComponent(config.apiVersion)}`
        : `${base}/openai/v1/chat/completions`;
  } else {
    headers.Authorization = `Bearer ${config.apiKey}`;
    url = config.endpoint.endsWith("/chat/completions") ? config.endpoint : `${config.endpoint}/chat/completions`;
  }
  const response = await send(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...(config.provider === "azure" && config.apiVersion ? {} : { model: config.model }),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (response.status >= 400) throw new Error(`The model didn't answer: ${errorText(response)}`);
  const data = JSON.parse(response.text()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  return {
    text: data.choices?.[0]?.message?.content || "",
    inputTokens: data.usage?.prompt_tokens,
    outputTokens: data.usage?.completion_tokens,
  };
}

/** Text from scanners, work items, or a model as plain Markdown text: no links, images, HTML, or tables. */
export function plainText(value: unknown, max = 500): string {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[\\`*_[\]<>|#]/g, (char) => `\\${char}`)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** A file or folder path inside the agent's work folders (the job's directory or temp), so inputs can't reach the rest of the machine. */
export function workPath(value: string, label: string): string {
  const roots = [
    variable("Agent.BuildDirectory"),
    variable("Pipeline.Workspace"),
    variable("Agent.TempDirectory"),
    variable("Build.ArtifactStagingDirectory"),
    variable("Build.SourcesDirectory"),
  ]
    .filter(Boolean)
    .map((root) => path.resolve(root));
  const resolved = path.resolve(value);
  if (!roots.length) roots.push(path.resolve(process.cwd()));
  if (!roots.some((root) => resolved === root || resolved.startsWith(`${root}${path.sep}`))) {
    throw new Error(`${label} must be inside the pipeline's work folder, for example $(Build.ArtifactStagingDirectory).`);
  }
  return resolved;
}
