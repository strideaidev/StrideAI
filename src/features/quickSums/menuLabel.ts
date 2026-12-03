// The name of Quick sums in the context menu and on its dialog, in every StrideAI language. Kept apart from the dialog's
// other words so the menu, which loads on every backlog and board, stays a few kilobytes.
export const SUMS_MENU_LABEL: Record<string, string> = {
  en: "Quick sums",
  cs: "Rychlé součty",
  de: "Schnellsummen",
  es: "Sumas rápidas",
  fr: "Sommes rapides",
  it: "Somme rapide",
  ja: "クイック集計",
  ko: "빠른 합계",
  pl: "Szybkie sumy",
  pt: "Somas rápidas",
  ru: "Быстрые суммы",
  tr: "Hızlı toplamlar",
  zh: "快速加總",
};

/** The label for an Azure DevOps culture such as "pt-BR"; English when StrideAI doesn't have the language. */
export function sumsMenuLabel(culture: string | undefined): string {
  return SUMS_MENU_LABEL[(culture || "").toLowerCase().split(/[-_]/)[0]] || SUMS_MENU_LABEL.en;
}
