import * as SDK from "azure-devops-extension-sdk";
import { en, MessageKey, Messages } from "./locales/en";

export type { MessageKey, Messages };

export type Language = "en" | "cs" | "de" | "es" | "fr" | "it" | "ja" | "ko" | "pl" | "pt" | "ru" | "tr" | "zh";

// The languages Azure DevOps offers for its own interface; each person gets StrideAI in their Azure DevOps language.
export const LANGUAGES: { code: Language; name: string; englishName: string }[] = [
  { code: "en", name: "English", englishName: "English" },
  { code: "cs", name: "Čeština", englishName: "Czech" },
  { code: "de", name: "Deutsch", englishName: "German" },
  { code: "es", name: "Español", englishName: "Spanish" },
  { code: "fr", name: "Français", englishName: "French" },
  { code: "it", name: "Italiano", englishName: "Italian" },
  { code: "pl", name: "Polski", englishName: "Polish" },
  { code: "pt", name: "Português (Brasil)", englishName: "Brazilian Portuguese" },
  { code: "tr", name: "Türkçe", englishName: "Turkish" },
  { code: "ru", name: "Русский", englishName: "Russian" },
  { code: "ja", name: "日本語", englishName: "Japanese" },
  { code: "ko", name: "한국어", englishName: "Korean" },
  { code: "zh", name: "中文（繁體）", englishName: "Traditional Chinese" },
];

const DICTIONARIES: Partial<Record<Language, Messages>> = { en };
// English is the fallback and always built in; each person downloads only their own language.
const LOADERS: Record<Exclude<Language, "en">, () => Promise<Messages>> = {
  cs: () => import(/* webpackChunkName: "lang-cs" */ "./locales/cs").then((module) => module.cs),
  de: () => import(/* webpackChunkName: "lang-de" */ "./locales/de").then((module) => module.de),
  es: () => import(/* webpackChunkName: "lang-es" */ "./locales/es").then((module) => module.es),
  fr: () => import(/* webpackChunkName: "lang-fr" */ "./locales/fr").then((module) => module.fr),
  it: () => import(/* webpackChunkName: "lang-it" */ "./locales/it").then((module) => module.it),
  ja: () => import(/* webpackChunkName: "lang-ja" */ "./locales/ja").then((module) => module.ja),
  ko: () => import(/* webpackChunkName: "lang-ko" */ "./locales/ko").then((module) => module.ko),
  pl: () => import(/* webpackChunkName: "lang-pl" */ "./locales/pl").then((module) => module.pl),
  pt: () => import(/* webpackChunkName: "lang-pt" */ "./locales/pt").then((module) => module.pt),
  ru: () => import(/* webpackChunkName: "lang-ru" */ "./locales/ru").then((module) => module.ru),
  tr: () => import(/* webpackChunkName: "lang-tr" */ "./locales/tr").then((module) => module.tr),
  zh: () => import(/* webpackChunkName: "lang-zh" */ "./locales/zh").then((module) => module.zh),
};
let current: Language = "en";

/** Loads a language's strings; until then, and if loading fails, they show in English. */
export async function loadLanguage(language: Language): Promise<void> {
  if (language === "en" || DICTIONARIES[language]) return;
  DICTIONARIES[language] = await LOADERS[language]();
}

export function setLanguage(language: Language): void {
  current = language;
  document.documentElement.lang = language;
}

export function getLanguage(): Language {
  return current;
}

export function t(key: MessageKey, vars?: Record<string, string | number>, language: Language = current): string {
  const template = DICTIONARIES[language]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}

export function toLanguage(value: string | undefined): Language | undefined {
  const code = (value || "").toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.some((language) => language.code === code) ? (code as Language) : undefined;
}

/** The language of the user's Azure DevOps profile, falling back to the browser. */
export function detectLanguage(): Language {
  let culture: string;
  try {
    culture = SDK.getPageContext().globalization.culture;
  } catch {
    culture = "";
  }
  return toLanguage(culture) || toLanguage(navigator.language) || "en";
}

export function englishName(language: Language): string {
  return LANGUAGES.find((item) => item.code === language)?.englishName || "English";
}

export function nativeName(language: Language): string {
  return LANGUAGES.find((item) => item.code === language)?.name || language;
}
