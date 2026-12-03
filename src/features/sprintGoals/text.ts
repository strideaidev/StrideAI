// The Sprint goals words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { GoalTextKey } from "./text.en";
import { GOAL_TEXT_TRANSLATIONS } from "./text.translations";

export const GOAL_TEXT: Record<string, Partial<Record<GoalTextKey, string>>> = { en, ...GOAL_TEXT_TRANSLATIONS };

export function gt(key: GoalTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = GOAL_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
