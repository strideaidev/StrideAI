// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../wiki.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolArgs, ToolModule } from "../../toolkit";
import { t } from "../../../i18n";

export const TOOLS: ToolDefinition[] = [
  defineTool(
    "search_wiki",
    "Searches the content of every page in the project wiki and returns the best passages with their page links. The search is semantic when the project has an embedding model, so describe what you need in plain words; add alternative phrasings to widen it. Read the pages that matter with read_wiki_page before answering, and link them.",
    {
      query: { type: "string", description: "What to look for, in plain words." },
      alternatives: {
        type: "array",
        items: { type: "string" },
        description: "Up to three other ways to say it: synonyms, related terms, or the likely page title.",
      },
      top: { type: "integer", minimum: 1, maximum: 15, description: "Passages to return; default 8." },
      wiki: { type: "string", description: "Wiki name. Defaults to the project wiki." },
    },
    ["query"],
  ),
  defineTool("list_wiki_pages", "List the pages of a wiki, optionally under a path.", {
    wiki: { type: "string", description: "Wiki name. Defaults to the project wiki." },
    path: { type: "string", description: "Page path such as /Team/Onboarding. Defaults to the whole wiki." },
  }),
  defineTool(
    "read_wiki_page",
    "Read the Markdown content of a wiki page.",
    {
      path: { type: "string", description: "Page path such as /Team/Onboarding." },
      wiki: { type: "string", description: "Wiki name. Defaults to the project wiki." },
    },
    ["path"],
  ),
  defineTool(
    "save_wiki_page",
    "Create or update a wiki page with Markdown content, for example release notes, a sprint summary, or meeting notes. Missing parent pages are created. The user must approve it.",
    {
      path: { type: "string", description: "Page path such as /Release notes/2026-11-07." },
      content: { type: "string", description: "Markdown content." },
      mode: { type: "string", enum: ["replace", "append"], description: "replace (default) or append to the end of an existing page." },
      wiki: { type: "string", description: "Wiki name. Defaults to the project wiki, which is created if the project has none." },
    },
    ["path", "content"],
  ),
];

export function label(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "search_wiki":
      return t("toolSearchWiki", { query: str("query") });
    case "list_wiki_pages":
      return t("toolListWiki");
    case "read_wiki_page":
      return t("toolReadWiki", { path: str("path") });
    case "save_wiki_page":
      return t("toolSaveWiki", { path: str("path") });
    default:
      return undefined;
  }
}

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: TOOLS,
  writeTools: {
    save_wiki_page: "wikiPages",
  },
  label: label,
};

export const wikiTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../wiki")).wikiTools,
);
