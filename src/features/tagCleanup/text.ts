// The Tags page words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { TagsTextKey } from "./text.en";
import { TAGS_TEXT_TRANSLATIONS } from "./text.translations";

export const TAGS_TEXT: Record<string, Partial<Record<TagsTextKey, string>>> = { en, ...TAGS_TEXT_TRANSLATIONS };

export function tg(key: TagsTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = TAGS_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
