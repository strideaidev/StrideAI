// The licence page's words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { LicenceTextKey } from "./text.en";
import { LICENCE_TEXT_TRANSLATIONS } from "./text.translations";

export const LICENCE_TEXT: Record<string, Partial<Record<LicenceTextKey, string>>> = { en, ...LICENCE_TEXT_TRANSLATIONS };

export function lt(key: LicenceTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = LICENCE_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
