// The Similar items and parent summary words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { RelatedTextKey } from "./text.en";
import { RELATED_TEXT_TRANSLATIONS } from "./text.translations";

export const RELATED_TEXT: Record<string, Partial<Record<RelatedTextKey, string>>> = { en, ...RELATED_TEXT_TRANSLATIONS };

export function rt(key: RelatedTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = RELATED_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
