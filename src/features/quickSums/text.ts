// The Quick sums words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { SumsTextKey } from "./text.en";
import { SUMS_TEXT_TRANSLATIONS } from "./text.translations";

export const SUMS_TEXT: Record<string, Partial<Record<SumsTextKey, string>>> = { en, ...SUMS_TEXT_TRANSLATIONS };

export function st(key: SumsTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = SUMS_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
