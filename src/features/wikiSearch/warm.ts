import type { ModelTarget } from "../../assistant/chatClient";
import type { AdoProject } from "../../platform/ado";
import { wikiVectors } from "./semantic";
import { wikiIndex } from "./wikiIndex";

const WARM_DELAY = 4000;

/**
 * Builds the wiki index, and its vectors when an embedding model is set, a few seconds after the hub opens, so the first
 * wiki question answers from the browser at once. Best effort: problems surface when someone actually searches.
 * Returns a function that cancels the warm-up when the page moves on.
 */
export function warmWikiSearch(project: AdoProject, embedding?: ModelTarget): () => void {
  let cancelled = false;
  const timer = window.setTimeout(() => {
    void (async () => {
      try {
        const index = await wikiIndex(project);
        if (cancelled || !index || !embedding) return;
        await wikiVectors(project, index, embedding);
      } catch {
        // Nothing to do here; a search reports the problem with its results.
      }
    })();
  }, WARM_DELAY);
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}
