import type { AdoProject } from "../../platform/ado/core";
import type { ProductPages } from "../grounding/grounding";

/** After the hub opens, so updates never slow down the first answer. */
const START_DELAY = 45_000;

export interface KnowledgeSchedule {
  project: AdoProject;
  products: ProductPages;
  userName: string;
  /** The project's content language code, or "" to keep each page's own language. */
  contentLanguage: string;
  complete: (system: string, user: string) => Promise<string>;
}

/**
 * Updates the product knowledge pages that are due, a while after the StrideAI hub opens. Best effort: what happened is
 * in the run log administrators see in Settings > Knowledge. Returns a function that cancels a run that hasn't started.
 */
export function scheduleKnowledgeUpdates(schedule: KnowledgeSchedule): () => void {
  const timer = window.setTimeout(() => {
    if (document.visibilityState === "hidden") return;
    void import(/* webpackChunkName: "product-knowledge-update" */ "./updater")
      .then((updater) => updater.updateDuePages(updater.contextFor(schedule)))
      .catch(() => undefined);
  }, START_DELAY);
  return () => window.clearTimeout(timer);
}
