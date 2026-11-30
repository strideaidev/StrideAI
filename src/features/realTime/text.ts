// The card's words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { TimeTextKey } from "./text.en";
import { TIME_TEXT_TRANSLATIONS } from "./text.translations";

export const TIME_TEXT: Record<string, Partial<Record<TimeTextKey, string>>> = { en, ...TIME_TEXT_TRANSLATIONS };

export function tt(key: TimeTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = TIME_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
