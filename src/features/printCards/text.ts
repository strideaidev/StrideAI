// The Print cards words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { PrintTextKey } from "./text.en";
import { PRINT_TEXT_TRANSLATIONS } from "./text.translations";

export const PRINT_TEXT: Record<string, Partial<Record<PrintTextKey, string>>> = { en, ...PRINT_TEXT_TRANSLATIONS };

export function pc(key: PrintTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = PRINT_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
