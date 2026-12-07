// Add to dashboard words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { DashboardTextKey } from "./text.en";
import { DASHBOARD_TEXT_TRANSLATIONS } from "./text.translations";

export const DASHBOARD_TEXT: Record<string, Partial<Record<DashboardTextKey, string>>> = { en, ...DASHBOARD_TEXT_TRANSLATIONS };

export function dt(key: DashboardTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = DASHBOARD_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
