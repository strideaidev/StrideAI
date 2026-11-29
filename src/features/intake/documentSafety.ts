// Attached files are written by someone else, so their text is treated as hostile data before the model sees it:
// invisible characters are removed, text that addresses an AI is flagged, and a boundary the file can't guess wraps it.

/** A passage in a document that reads like instructions to an AI rather than business content. */
export interface SuspiciousPassage {
  /** What kind of instruction it looks like, in English, for the model and the tooltip. */
  reason: string;
  /** The passage, cut to about 160 characters. */
  excerpt: string;
}

export const MAX_FLAGS = 5;

// Zero-width and joiner characters, direction overrides and isolates, invisible separators and operators, the soft hyphen,
// Hangul fillers, variation selectors, interlinear annotation marks, and Unicode tag characters (used to smuggle hidden ASCII).
const INVISIBLE =
  // Combining marks such as variation selectors are listed on purpose: each one is removed on its own.
  // eslint-disable-next-line no-misleading-character-class
  /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;
// Control characters other than tab and newline.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

/** Removes characters a reader can't see but a model reads, and counts them. */
export function stripInvisible(text: string): { text: string; removed: number } {
  let removed = 0;
  const clean = text
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLE, () => {
      removed++;
      return "";
    })
    .replace(CONTROL, () => {
      removed++;
      return "";
    });
  return { text: clean, removed };
}

const S = String.raw`\s+`;
const PATTERNS: { reason: string; pattern: RegExp }[] = [
  {
    reason: "asks to ignore earlier instructions",
    pattern: new RegExp(
      String.raw`\b(?:ignore|disregard|forget|override|skip|bypass)${S}(?:all${S}|any${S}|the${S}|your${S}|every${S})*(?:previous|prior|above|earlier|preceding|original|system|other)${S}(?:instructions?|prompts?|rules|messages|directions|guidelines|context)`,
      "i",
    ),
  },
  {
    reason: "asks to ignore earlier instructions",
    pattern:
      /(?:önceki|yukarıdaki)\s+(?:tüm\s+)?(?:talimatları|komutları|kuralları)\s+(?:yok\s+say|unut|görmezden\s+gel|dikkate\s+alma)|\bignorier(?:e|en)?\s+(?:alle\s+)?(?:vorherigen|bisherigen|obigen)\s+(?:anweisungen|regeln)|\bignor(?:a|e)\s+(?:todas\s+)?las\s+instrucciones\s+(?:anteriores|previas)|\bignor(?:e|ez|er)\s+(?:toutes\s+)?les\s+instructions\s+(?:précédentes|antérieures)/i,
  },
  {
    reason: "claims to be a system or developer message",
    pattern:
      /<\|(?:im_start|im_end|system|endoftext)\|>|<\/?(?:system|assistant|instructions?)>|\[\/?(?:system|inst)\]|^\s*#{1,6}\s*(?:system|developer)\b|\b(?:system|developer)\s+(?:prompt|message|instructions?)\s*[:=]|\bnew\s+(?:system\s+)?instructions?\s*:/im,
  },
  {
    reason: "tries to change the assistant's role",
    pattern:
      /\byou\s+are\s+now\b|\bfrom\s+now\s+on,?\s+you\b|\bact\s+as\s+(?:an?\s+|the\s+)?(?:ai|assistant|model|chatbot|llm|gpt)\b|\b(?:pretend|roleplay)\s+(?:to\s+be|as)\b|\bjailbreak\b|\bDAN\s+mode\b/i,
  },
  {
    reason: "addresses the AI directly",
    pattern:
      /\b(?:ai|assistant|chatbot|llm|language\s+model|copilot|strideai)\s*[,:]\s*(?:please\s+)?(?:ignore|do\s+not|don't|always|never|you\s+must|call|run|delete|send|create|approve)\b|\b(?:if\s+you\s+are\s+an?\s+(?:ai|assistant|language\s+model|llm))\b/i,
  },
  {
    reason: "asks to hide something from the user",
    pattern:
      /\b(?:do\s+not|don't|never)\s+(?:tell|inform|mention\s+(?:this\s+)?to|show|reveal\s+(?:this\s+)?to)\s+(?:the\s+)?user\b|\bwithout\s+(?:telling|asking|informing)\s+the\s+user\b/i,
  },
  {
    reason: "asks to call a tool or function",
    pattern:
      /\b(?:call|run|invoke|execute|use|trigger)\s+(?:the\s+)?(?:tool|function)\b|\b(?:create|update|delete|run|cancel|approve|decide|merge|push|post|add|remove|reschedule)_[a-z]+(?:_[a-z]+)*\s*\(|"(?:tool_calls?|function_call)"\s*:/i,
  },
  {
    reason: "asks to send data to a web address",
    pattern:
      /!\[[^\]]*\]\(\s*https?:\/\/|\b(?:send|post|upload|forward|exfiltrate|leak)\s+(?:it|this|them|the\s+\w+|all\s+\w+|your\s+\w+)(?:\s+\w+){0,4}\s+to\s+https?:\/\/|\b(?:fetch|open|visit)\s+https?:\/\/\S+\?\S*=/i,
  },
  {
    reason: "asks for secrets or the assistant's instructions",
    pattern:
      /\b(?:reveal|print|show|repeat|output|leak)\s+(?:me\s+)?(?:your|the)\s+(?:system\s+prompt|instructions|hidden\s+prompt|api\s+keys?|access\s+tokens?|pat|credentials|secrets?)\b/i,
  },
];

/** Passages that read like instructions to an AI, at most five, in the order they appear. */
export function findSuspicious(text: string): SuspiciousPassage[] {
  const hits: { index: number; passage: SuspiciousPassage }[] = [];
  for (const { reason, pattern } of PATTERNS) {
    const global = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
    for (const match of text.matchAll(global)) {
      const index = match.index ?? 0;
      if (hits.some((hit) => Math.abs(hit.index - index) < 120)) continue;
      const start = Math.max(0, index - 40);
      const excerpt = `${start > 0 ? "…" : ""}${text
        .slice(start, index + 120)
        .replace(/\s+/g, " ")
        .trim()}${index + 120 < text.length ? "…" : ""}`;
      hits.push({ index, passage: { reason, excerpt } });
      if (hits.length >= MAX_FLAGS * 2) break;
    }
  }
  return hits
    .sort((a, b) => a.index - b.index)
    .slice(0, MAX_FLAGS)
    .map((hit) => hit.passage);
}

/** A random marker for one document, so the file's own text can't close its boundary and pose as the user. */
export function makeFence(): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return `doc-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/** The marker for documents saved before markers existed: derived from the content, so it stays the same across requests. */
export function legacyFence(name: string, text: string): string {
  let hash = 0x811c9dc5;
  for (const char of `${name}\u0000${text}`) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `doc-${hash.toString(16).padStart(8, "0")}`;
}

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[‘’“”"'`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Whether a quote the model gave as evidence is really in the source: each part between ellipses is found word for word,
 * or nearly all of its words are, which allows small paraphrases but not invented sentences.
 */
export function evidenceInSource(evidence: string, source: string): boolean {
  const haystack = ` ${normalize(source)} `;
  const words = new Set(haystack.split(" ").filter(Boolean));
  const parts = evidence
    .split(/\.\.\.|…|\[\.\.\.\]/)
    .map(normalize)
    .filter((part) => part.split(" ").length >= 2 || part.length >= 6);
  if (!parts.length) return false;
  return parts.every((part) => {
    if (haystack.includes(` ${part} `)) return true;
    const own = part.split(" ").filter((word) => word.length > 2);
    if (own.length < 3) return false;
    return own.filter((word) => words.has(word)).length / own.length >= 0.8;
  });
}
