// Turns an error from Azure DevOps or a tool into a plain sentence for the page. The original text stays available as a
// detail, so nothing is hidden from someone who wants to report it.
import { t, type MessageKey } from "../i18n";
import { errorText } from "../lib/errors";

export interface FriendlyError {
  /** A translated sentence to show, when the error is one of the known kinds. */
  key?: MessageKey;
  /** The error in readable words: the original without the request prefix or a tool name in front. */
  text: string;
  /** The original error, for a "Details" line; empty when it says nothing more than text. */
  detail: string;
}

const PREFIX = /^Azure DevOps request failed \((\d{3})\): /;
/** A tool name in front, such as "get_burnup: ", from a report that ran another tool. */
const TOOL_PREFIX = /^[a-z][a-z0-9]*_[a-z0-9_]{1,60}: /;

export function friendlyError(error: unknown): FriendlyError {
  const original = errorText(error).trim();
  const untagged = original.replace(TOOL_PREFIX, "");
  const status = Number(PREFIX.exec(untagged)?.[1] || 0);
  const text = untagged.replace(PREFIX, "").trim() || original;
  const detail = text === original ? "" : original;
  let key: MessageKey | undefined;
  // Only errors that came from Azure DevOps get a general sentence; StrideAI's own messages are already written for people.
  // TF51005/TF51006 and friends mean the query text itself is wrong, which is StrideAI's mistake, not the person's.
  if (status === 400 && /\bTF510\d\d\b|query statement/i.test(text)) key = "errorQuery";
  else if (status === 401 || status === 403) key = "errorAccess";
  else if (status === 404) key = "errorNotFound";
  else if (status === 429 || status >= 500 || /^Could not reach Azure DevOps/.test(text)) key = "errorBusy";
  return { key, text, detail: key ? original : detail };
}

/**
 * What the chat shows when an answer fails for a reason other than the model. StrideAI's own messages and Azure DevOps
 * errors are already plain; anything else is a fault in the page, so its text goes under Details.
 */
export function turnError(error: unknown): string | { text: string; detail: string } {
  if (!(error instanceof Error) || error.name !== "Error") return { text: t("errorTurn"), detail: errorText(error) };
  const friendly = friendlyError(error);
  return friendly.key ? { text: t(friendly.key), detail: friendly.detail } : friendly.text;
}

/** The plain sentence alone, for a short inline message where Details would not fit. */
export function friendlyText(error: unknown): string {
  const friendly = friendlyError(error);
  return friendly.key ? t(friendly.key) : friendly.text;
}
