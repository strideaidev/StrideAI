// One-click actions: each button runs a fixed pipeline (code reads the data, one model call answers in JSON, code checks
// the answer) instead of a chat. These helpers make that one call and read its JSON without trusting it.
import type { AgentContext } from "../../assistant/toolkit";
import { LANGUAGES, t } from "../../i18n";

/** The model's answer could not be used as it is; the call is asked once more. */
export class AnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnswerError";
  }
}

/** The first JSON object in a model's answer, also inside a code fence or after a sentence; undefined when there is none. */
export function parseJsonObject(text: string): Record<string, unknown> | undefined {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * One model call that must answer with a JSON object `read` accepts. An answer that isn't JSON, or that `read` rejects
 * with an AnswerError, is asked once more; any other error (the model is down, the key is wrong) stops right away.
 */
export async function askJson<T>(
  ctx: Pick<AgentContext, "complete">,
  system: string,
  user: string,
  read: (value: Record<string, unknown>) => T,
): Promise<{ value: T; calls: number }> {
  if (!ctx.complete) throw new Error("This action needs the AI model; run it from StrideAI.");
  let last = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const answer = await ctx.complete(system, user);
    const json = parseJsonObject(answer);
    if (!json) {
      last = "The model's answer was not a JSON object.";
      continue;
    }
    try {
      return { value: read(json), calls: attempt };
    } catch (error) {
      if (!(error instanceof AnswerError)) throw error;
      last = error.message;
    }
  }
  throw new Error(`${last} Try again, or pick a model that follows JSON instructions.`);
}

/** The language results are written in: the project's content language, otherwise the person's. */
export function contentLanguageName(ctx: Pick<AgentContext, "contentLanguage" | "uiLanguage">): string {
  const code = ctx.contentLanguage || ctx.uiLanguage;
  return LANGUAGES.find((language) => language.code === code)?.englishName || "English";
}

export const text = (value: unknown, max = 600): string => (typeof value === "string" ? value.trim().slice(0, max) : "");
export const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

/** The line that closes a one-click turn: the tool's own short summary, or what went wrong, from its JSON output. */
export function oneClickLine(output: string): string {
  let data: Record<string, unknown> | undefined;
  try {
    data = record(JSON.parse(output));
  } catch {
    data = undefined;
  }
  if (data && typeof data.error === "string") return t("oneClickFailed", { error: data.error });
  return data && typeof data.brief === "string" && data.brief.trim() ? data.brief.trim() : t("oneClickDone");
}
