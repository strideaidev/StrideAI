// The report's words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { ReportTextKey } from "./text.en";
import { REPORT_TEXT_TRANSLATIONS } from "./text.translations";

export const REPORT_TEXT: Record<string, Partial<Record<ReportTextKey, string>>> = { en, ...REPORT_TEXT_TRANSLATIONS };

export function rt(key: ReportTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = REPORT_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
