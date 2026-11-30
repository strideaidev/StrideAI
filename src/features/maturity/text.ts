// The maturity words in every StrideAI language; the English ones are the reference and the fallback.
import { getLanguage } from "../../i18n";
import en, { MaturityTextKey } from "./text.en";
import { MATURITY_TEXT_TRANSLATIONS } from "./text.translations";

export const MATURITY_TEXT: Record<string, Partial<Record<MaturityTextKey, string>>> = { en, ...MATURITY_TEXT_TRANSLATIONS };

export function mt(key: MaturityTextKey, vars?: Record<string, string | number>, language: string = getLanguage()): string {
  const template = MATURITY_TEXT[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}
