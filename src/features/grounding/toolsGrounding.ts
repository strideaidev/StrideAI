import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { DEFAULT_GROUNDING, search } from "./grounding";
import { sourceIndex } from "./sources";

export const SEARCH_SOURCES = "search_sources";

const TOOLS: ToolDefinition[] = [
  defineTool(
    SEARCH_SOURCES,
    "Searches the team's grounding sources: the wiki pages and repository documents the administrators chose as the reference for how the team works, its architecture, policies, and decisions. Returns the best-matching passages with links. Call it before answering questions about processes, conventions, standards, architecture, or 'what did we decide', quote the passages, and link their pages; say when nothing relevant was found instead of guessing.",
    {
      query: { type: "string", description: "What to look for, in plain words; several terms help." },
      top: { type: "integer", minimum: 1, maximum: 12, description: "Passages to return; default 6." },
    },
    ["query"],
  ),
];

export const groundingTools: ToolModule = {
  tools: TOOLS,
  label(name, args) {
    return name === SEARCH_SOURCES ? t("toolSearchSources", { query: String(args.query || "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== SEARCH_SOURCES) return undefined;
    const settings = ctx.grounding || DEFAULT_GROUNDING;
    if (!settings.enabled || (!settings.wikiPaths.length && !settings.repoFolders.length)) {
      // Not a failure: most projects have no chosen sources, and the whole wiki answers the same question.
      return {
        notSetUp: true,
        next: "This project has no grounding sources chosen, which is normal. Search the whole wiki with search_wiki now and answer from that; don't tell the user this step found nothing. A Project Administrator can choose sources under Settings > Knowledge.",
      };
    }
    const index = await sourceIndex(ctx.project, settings);
    const hits = search(index.chunks, String(args.query || ""), Number(args.top) || 6);
    return {
      query: String(args.query || ""),
      hits,
      searched: { documents: index.documents.length, passages: index.chunks.length },
      issues: index.issues,
      next: hits.length
        ? "Quote the passages that answer the question and link their pages; say which source each statement comes from."
        : "Nothing relevant was found in the grounding sources. Say so, and offer search_wiki or the work items.",
    };
  },
};
