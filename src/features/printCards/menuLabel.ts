// The name of Print cards in the context menu and on its panel, in every StrideAI language. Kept apart from the panel's
// other words so the menu, which loads on every backlog and board, stays a few kilobytes.
export const PRINT_MENU_LABEL: Record<string, string> = {
  en: "Print cards",
  cs: "Tisk karet",
  de: "Karten drucken",
  es: "Imprimir tarjetas",
  fr: "Imprimer les cartes",
  it: "Stampa schede",
  ja: "カードを印刷",
  ko: "카드 인쇄",
  pl: "Drukuj karty",
  pt: "Imprimir cartões",
  ru: "Печать карточек",
  tr: "Kartları yazdır",
  zh: "列印卡片",
};

/** The label for an Azure DevOps culture such as "pt-BR"; English when StrideAI doesn't have the language. */
export function printMenuLabel(culture: string | undefined): string {
  return PRINT_MENU_LABEL[(culture || "").toLowerCase().split(/[-_]/)[0]] || PRINT_MENU_LABEL.en;
}
