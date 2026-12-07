// Notify me words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { AlertTextKey } from "./text.en";
import { ALERT_TEXT_TRANSLATIONS } from "./text.translations";

export const ALERT_TEXT: Record<string, Partial<Record<AlertTextKey, string>>> = { en, ...ALERT_TEXT_TRANSLATIONS };

export function at(key: AlertTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = ALERT_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
