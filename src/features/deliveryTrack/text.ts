// The card's words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { CatchTextKey } from "./text.en";
import { CATCH_TEXT_TRANSLATIONS } from "./text.translations";

export const CATCH_TEXT: Record<string, Partial<Record<CatchTextKey, string>>> = { en, ...CATCH_TEXT_TRANSLATIONS };

export function ct(key: CatchTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = CATCH_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
