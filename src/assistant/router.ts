import { AnswerMeta, ApiMessage } from "./chatClient";
import { AUTO_MODEL, ModelOption } from "../settings/settingsStore";

export type AutoReason = NonNullable<AnswerMeta["auto"]>;

export interface Route {
  option: ModelOption;
  /** Set when Auto chose the model. */
  auto?: AutoReason;
}

// Work that needs the most capable model: reviews, investigations, planning, writing, and changes to many items.
const COMPLEX = [
  /\b(review|analy[sz]|investigat|root cause|why\b|diagnos|debug|fail|error|broken|crash|fix|design|architect|refactor|plan|break\s*(it\s*)?down|decompos|estimat|compar|trade-?off|risk|secur|perform|optimi[sz]|implement|write|draft|generat|test case|acceptance|criteria|summar|health|retro|stand-?up|report|migrat|bulk|every|several|multiple)/i,
  /(incele|analiz|neden|sebep|hata|başarısız|çök|düzelt|tasarla|mimari|refakt|planla|parçala|alt (iş|görev|öğe)|tahmin|karşılaştır|risk|güvenlik|performans|optimiz|geliştir|uygula|yaz|taslak|üret|senaryo|kabul kriter|özet|sağlık|retro|rapor|taşı|toplu|birden fazla|çoklu)/i,
];
// Lookups that a fast model answers well.
const LOOKUP =
  /^(what|who|when|where|which|how many|is|are|does|do|show|list|find|open|get|count|give me|ne\b|kim|ne zaman|nerede|hangi|kaç|göster|listele|bul|aç|getir)/i;
const SMALL_TALK = /^(hi|hello|hey|thanks|thank you|merhaba|selam|teşekkür|sağ ?ol)/i;

function lastIndex(messages: ApiMessage[], role: ApiMessage["role"], before = messages.length): number {
  for (let index = before - 1; index >= 0; index--) if (messages[index].role === role) return index;
  return -1;
}

/** Decides from the latest question whether a fast model is enough. No extra model call is made. */
export function classify(messages: ApiMessage[], focusKind?: "workitem" | "pullrequest"): AutoReason {
  const userIndex = lastIndex(messages, "user");
  const latest = userIndex >= 0 ? messages[userIndex] : undefined;
  const text = latest?.content?.trim() || "";
  if (latest?.role === "user" && latest.images?.some((image) => image.data)) return "complex";
  if (SMALL_TALK.test(text) && text.length < 60) return "simple";

  let score = 0;
  if (text.length > 600) score += 2;
  else if (text.length > 250) score += 1;
  if (/```|\bat [\w.$<>]+\(|exception|traceback|stack trace/i.test(text)) score += 2;
  if (COMPLEX.some((pattern) => pattern.test(text))) score += 2;
  if ((text.match(/\?/g) || []).length >= 2) score += 1;
  if ((text.match(/[#!]\d+/g) || []).length >= 3) score += 1;
  if (focusKind === "pullrequest") score += 1;
  if (LOOKUP.test(text) && text.length < 60) score -= 1;
  if (score >= 2) return "complex";

  // A short reply such as "yes, go ahead" continues the task the previous answer was working on.
  const previous = messages[lastIndex(messages, "assistant", userIndex)];
  if (previous?.role === "assistant" && previous.meta?.tier === "smart" && text.length < 80 && !LOOKUP.test(text)) return "followUp";
  return "simple";
}

/** Picks the model for the next answer: the chosen one, or with Auto the first ready model of the right tier. */
export function routeModel(
  options: ModelOption[],
  choice: string,
  messages: ApiMessage[],
  focusKind?: "workitem" | "pullrequest",
): Route | undefined {
  if (choice !== AUTO_MODEL) {
    const option = options.find((item) => item.ref === choice);
    return option && { option };
  }
  const ready = options.filter((option) => option.ready);
  if (!ready.length) return undefined;
  const auto = classify(messages, focusKind);
  const tier = auto === "simple" ? "fast" : "smart";
  return { option: ready.find((option) => option.tier === tier) || ready[0], auto };
}

/** Other ready models to try when one fails: the same tier first, in the administrator's order. */
export function fallbackOptions(options: ModelOption[], failed: ModelOption): ModelOption[] {
  const others = options.filter((option) => option.ready && option.ref !== failed.ref);
  return [...others.filter((option) => option.tier === failed.tier), ...others.filter((option) => option.tier !== failed.tier)];
}
