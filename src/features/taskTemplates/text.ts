// The Task templates words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { TemplateTextKey } from "./text.en";
import { TEMPLATE_TEXT_TRANSLATIONS } from "./text.translations";

export const TEMPLATE_TEXT: Record<string, Partial<Record<TemplateTextKey, string>>> = { en, ...TEMPLATE_TEXT_TRANSLATIONS };

export function tt(key: TemplateTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = TEMPLATE_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
