// The Checklists words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { ChecklistTextKey } from "./text.en";
import { CHECKLIST_TEXT_TRANSLATIONS } from "./text.translations";

export const CHECKLIST_TEXT: Record<string, Partial<Record<ChecklistTextKey, string>>> = { en, ...CHECKLIST_TEXT_TRANSLATIONS };

export function ct(key: ChecklistTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = CHECKLIST_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
