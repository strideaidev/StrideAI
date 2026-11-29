// Keeps secrets out of model requests: built-in detectors plus the project's own rules, applied to every message.
import type { ApiMessage } from "./chatClient";
import { secretScanRules } from "../features/security/security";

export interface SecretRule {
  id: string;
  label: string;
  pattern: RegExp;
  /** Group that holds the secret; the whole match when absent. */
  group?: number;
  check?: (match: RegExpExecArray) => boolean;
}

/** A rule a Project Administrator adds for the organization's own token formats. */
export interface CustomSecretRule {
  id: string;
  name: string;
  /** A JavaScript regular expression, without slashes. */
  pattern: string;
  caseSensitive?: boolean;
}

const EXTRA_RULES: SecretRule[] = [
  {
    id: "azureDevOpsPat",
    label: "Azure DevOps personal access token",
    // Classic tokens are 52 base32 characters; newer ones are 84 characters with AZDO at position 77.
    pattern: /\b(?:[a-z2-7]{52}|[A-Za-z0-9]{76}AZDO[A-Za-z0-9]{4})\b/,
  },
  { id: "bearerToken", label: "Bearer token", pattern: /\bBearer\s+([A-Za-z0-9._~+/-]{20,}=*)/, group: 1 },
  { id: "basicAuth", label: "Basic authentication", pattern: /\bBasic\s+([A-Za-z0-9+/]{16,}={0,2})(?![A-Za-z0-9+/=])/, group: 1 },
  { id: "urlPassword", label: "Password in a URL", pattern: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:([^\s/@]{3,})@/i, group: 1 },
  {
    id: "entraSecret",
    label: "Microsoft Entra client secret",
    pattern: /\b[A-Za-z0-9_~.-]{3}\dQ~[A-Za-z0-9_~.-]{31,34}(?![A-Za-z0-9_~.-])/,
  },
];

export const BUILT_IN_RULES: SecretRule[] = [...secretScanRules(), ...EXTRA_RULES];

export const MAX_CUSTOM_RULES = 30;
const MAX_PATTERN = 300;
/** Text longer than this is cut before scanning, so a slow custom rule can't freeze the page. */
const MAX_SCAN = 200_000;

/** Why a custom pattern can't be used, or undefined when it can. */
export function patternProblem(pattern: string, caseSensitive = false): string | undefined {
  if (!pattern.trim()) return "Enter a pattern.";
  if (pattern.length > MAX_PATTERN) return `Keep the pattern under ${MAX_PATTERN} characters.`;
  // Nested quantifiers such as (a+)+ can take exponential time on some text.
  if (/\([^()]*[+*}][^()]*\)\s*[+*{]/.test(pattern)) return "Avoid a repeated group that itself repeats, such as (a+)+.";
  let regex: RegExp;
  try {
    regex = new RegExp(pattern, caseSensitive ? "g" : "gi");
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  if (regex.test("")) return "The pattern matches empty text, so it would hide everything.";
  return undefined;
}

/** The project's rules that can run, as secret rules; invalid ones are skipped. */
export function customRules(rules: CustomSecretRule[]): SecretRule[] {
  return rules.flatMap((rule) =>
    patternProblem(rule.pattern, rule.caseSensitive)
      ? []
      : [
          {
            id: `custom:${rule.id}`,
            label: rule.name || "Custom secret",
            pattern: new RegExp(rule.pattern, rule.caseSensitive ? "" : "i"),
          },
        ],
  );
}

const placeholder = (rule: SecretRule) => `[hidden: ${rule.label}]`;

export interface Redaction {
  text: string;
  /** Secrets hidden, by rule id. */
  counts: Record<string, number>;
}

/** The text with every secret replaced by a placeholder that names its kind but keeps none of it. */
export function redactText(text: string, rules: SecretRule[]): Redaction {
  const counts: Record<string, number> = {};
  let out = text.length > MAX_SCAN ? text.slice(0, MAX_SCAN) : text;
  for (const rule of rules) {
    const flags = rule.pattern.flags.includes("g") ? rule.pattern.flags : `${rule.pattern.flags}g`;
    const global = new RegExp(rule.pattern.source, flags);
    out = out.replace(global, (...parts: unknown[]) => {
      const whole = String(parts[0]);
      const groups = parts.slice(0, -2).map((part) => (typeof part === "string" ? part : ""));
      const match = Object.assign(groups, { index: parts[parts.length - 2] as number, input: out }) as unknown as RegExpExecArray;
      if (rule.check && !rule.check(match)) return whole;
      const secret = rule.group ? groups[rule.group] : whole;
      if (!secret) return whole;
      counts[rule.id] = (counts[rule.id] || 0) + 1;
      return whole.replace(secret, placeholder(rule));
    });
  }
  return { text: out, counts };
}

/** The kinds of secrets in a text and how many of each, for warning before it's sent. */
export function findSecrets(text: string, rules: SecretRule[]): { id: string; label: string; count: number }[] {
  const { counts } = redactText(text, rules);
  return rules.filter((rule) => counts[rule.id]).map((rule) => ({ id: rule.id, label: rule.label, count: counts[rule.id] }));
}

/** The request as the model receives it: secrets in every message's text are replaced. */
export function redactMessages<T extends ApiMessage>(messages: T[], rules: SecretRule[]): T[] {
  if (!rules.length) return messages;
  return messages.map((message) =>
    typeof message.content === "string" && message.content ? { ...message, content: redactText(message.content, rules).text } : message,
  );
}
