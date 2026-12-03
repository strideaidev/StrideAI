import { t } from "../i18n";
import { ModelError } from "./chatClient";

/** What went wrong with a model call, in terms a person can act on. */
export type ModelProblem =
  "key" | "access" | "notFound" | "quota" | "rateLimit" | "busy" | "timeout" | "unreachable" | "tooLong" | "request";

/** Where the fix lives: the person's own key, or the project's connection that only administrators change. */
export type ModelFixPlace = "preferences" | "models";

export interface ModelErrorNotice {
  /** What happened, in plain words. */
  text: string;
  /** What to do about it, when it isn't simply trying again. */
  fix?: string;
  /** The settings tab that holds the fix, when this person can open it. */
  open?: ModelFixPlace;
  /** The provider's own message and status, for whoever looks into it. */
  detail: string;
}

const TOO_LONG =
  /context[_ ]length|context window|maximum context|too many tokens|prompt is too long|input is too long|max_tokens|request too large/i;
const QUOTA = /insufficient[_ ]quota|quota|billing|credit|balance|exceeded your current/i;

export function modelProblem(error: unknown): ModelProblem | undefined {
  if (!(error instanceof ModelError)) return undefined;
  const { status, message } = error;
  if (status === 0) return "unreachable";
  if (status === 401) return "key";
  if (status === 402) return "quota";
  if (status === 403) return QUOTA.test(message) ? "quota" : "access";
  if (status === 404) return "notFound";
  if (status === 413 || ((status === 400 || status === 422) && TOO_LONG.test(message))) return "tooLong";
  if (status === 429) return QUOTA.test(message) ? "quota" : "rateLimit";
  if (status === 408 || status === 504) return "timeout";
  if (status >= 500) return "busy";
  return "request";
}

/** Problems that pass on their own, so the same model is asked again before anyone is told. */
const PASSING = new Set<ModelProblem>(["rateLimit", "busy", "timeout", "unreachable"]);
const RETRY_WAITS = [2000, 6000, 15000];

/**
 * How long to wait before asking the same model again after `attempt` earlier retries; undefined when asking again would
 * not help or the tries are used up. A key, quota, or request problem is never retried.
 */
export function retryWait(error: unknown, attempt: number): number | undefined {
  const problem = modelProblem(error);
  if (!problem || !PASSING.has(problem)) return undefined;
  // An address that can't be reached is usually a wrong setting, so it gets one more try, not three.
  return problem === "unreachable" && attempt > 0 ? undefined : RETRY_WAITS[attempt];
}

/** Waits, and ends early when the person presses Stop. */
export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

const TEXT = {
  key: "modelErrKey",
  access: "modelErrAccess",
  notFound: "modelErrNotFound",
  quota: "modelErrQuota",
  rateLimit: "modelErrRateLimit",
  busy: "modelErrBusy",
  timeout: "modelErrTimeout",
  unreachable: "modelErrUnreachable",
  tooLong: "modelErrTooLong",
  request: "modelErrRequest",
} as const;

/** Problems fixed in settings rather than by waiting or trying again. */
const SETTINGS_FIX = new Set<ModelProblem>(["key", "access", "notFound", "quota", "unreachable"]);
/** Problems caused by the key itself, which a person with their own key can fix. */
const KEY_FIX = new Set<ModelProblem>(["key", "access", "quota"]);

export interface ModelErrorContext {
  /** The connection's name, as admins named it in Settings → Models. */
  connection: string;
  model: string;
  /** True when the failing call used the person's own key rather than the project's key. */
  ownKey: boolean;
  /** True when this person may change the project's model settings. */
  canManage: boolean;
}

/** Turns a failed model call into a plain message with what to do; undefined for errors that didn't come from the model. */
export function modelErrorNotice(error: unknown, context: ModelErrorContext): ModelErrorNotice | undefined {
  const problem = modelProblem(error);
  if (!problem) return undefined;
  const raw = error as ModelError;
  const vars = { name: context.connection, model: context.model };
  const notice: ModelErrorNotice = {
    text: t(TEXT[problem], vars),
    detail: raw.status ? `${raw.status} · ${raw.message.replace(/\s*\(\d{3}\)$/, "")}` : raw.message,
  };
  if (!SETTINGS_FIX.has(problem)) return notice;
  if (context.ownKey && KEY_FIX.has(problem)) return { ...notice, fix: t("modelFixOwnKey", vars), open: "preferences" };
  if (context.canManage) return { ...notice, fix: t("modelFixAdmin", vars), open: "models" };
  return { ...notice, fix: t("modelFixAskAdmin", vars) };
}

/** One line for administrators' connection tests: the plain message first, then the provider's own words. */
export function modelErrorLine(error: unknown, connection: string, model: string): string | undefined {
  const notice = modelErrorNotice(error, { connection, model, ownKey: false, canManage: true });
  return notice && `${notice.text} (${notice.detail})`;
}
