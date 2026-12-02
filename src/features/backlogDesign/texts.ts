// The designer's own texts. They load with the designer, not with the chat, so the chat's first download stays small:
// English is built into the designer's chunk and every other language is fetched the first time it is needed.
import * as React from "react";
import { getLanguage, Language } from "../../i18n";
import en from "./ui/en";

export type UiKey = keyof typeof en;
type UiTexts = typeof en;

const LOADED: Partial<Record<Language, UiTexts>> = { en };
const LOADERS: Record<Exclude<Language, "en">, () => Promise<UiTexts>> = {
  cs: () => import(/* webpackChunkName: "backlog-ui-cs" */ "./ui/cs").then((module) => module.default),
  de: () => import(/* webpackChunkName: "backlog-ui-de" */ "./ui/de").then((module) => module.default),
  es: () => import(/* webpackChunkName: "backlog-ui-es" */ "./ui/es").then((module) => module.default),
  fr: () => import(/* webpackChunkName: "backlog-ui-fr" */ "./ui/fr").then((module) => module.default),
  it: () => import(/* webpackChunkName: "backlog-ui-it" */ "./ui/it").then((module) => module.default),
  ja: () => import(/* webpackChunkName: "backlog-ui-ja" */ "./ui/ja").then((module) => module.default),
  ko: () => import(/* webpackChunkName: "backlog-ui-ko" */ "./ui/ko").then((module) => module.default),
  pl: () => import(/* webpackChunkName: "backlog-ui-pl" */ "./ui/pl").then((module) => module.default),
  pt: () => import(/* webpackChunkName: "backlog-ui-pt" */ "./ui/pt").then((module) => module.default),
  ru: () => import(/* webpackChunkName: "backlog-ui-ru" */ "./ui/ru").then((module) => module.default),
  tr: () => import(/* webpackChunkName: "backlog-ui-tr" */ "./ui/tr").then((module) => module.default),
  zh: () => import(/* webpackChunkName: "backlog-ui-zh" */ "./ui/zh").then((module) => module.default),
};

/** A designer text in the person's language (English until that language has loaded), with {placeholders} filled. */
export function tb(key: UiKey, vars?: Record<string, string | number>): string {
  const template = LOADED[getLanguage()]?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}

/** Loads the designer's texts in the person's language and re-renders once they are there. */
export function useBacklogTexts(): void {
  const language = getLanguage();
  const [, setLoaded] = React.useState(0);
  React.useEffect(() => {
    if (LOADED[language] || language === "en") return;
    let live = true;
    LOADERS[language]()
      .then((texts) => {
        LOADED[language] = texts;
        if (live) setLoaded((count) => count + 1);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [language]);
}

/** Every language's designer texts, for the tests. */
export async function allBacklogTexts(): Promise<Record<Language, UiTexts>> {
  const out = { en } as Record<Language, UiTexts>;
  for (const [language, load] of Object.entries(LOADERS)) out[language as Language] = await load();
  return out;
}
