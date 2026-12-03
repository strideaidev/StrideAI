// get_product_knowledge reads the product knowledge pages (see knowledge.ts): what a product area is and what a team
// delivers, as written from finished work. It only reads; the pages are updated in the background after an
// administrator turns that on in Settings > Knowledge.
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import type { ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";

export const PRODUCT_KNOWLEDGE = "get_product_knowledge";

const TOOLS: ToolDefinition[] = [
  defineTool(
    PRODUCT_KNOWLEDGE,
    "Read what the project knows about a product area or a team: what it is, what it delivers, what was finished recently, and its terms, from the product knowledge pages StrideAI keeps in the wiki from finished work. Call it first for 'what is X', 'what does team X deliver/own/do', or 'what has X shipped'. Without a name it lists the pages there are. Cite the page and the work items it names; when there is no page, answer from search_work_items and search_wiki instead.",
    { name: { type: "string", description: "The product area or team, as the person said it." } },
  ),
];

export const productKnowledgeTools: ToolModule = {
  tools: TOOLS,
  label(name, args) {
    return name === PRODUCT_KNOWLEDGE ? t("toolProductKnowledge", { name: String(args.name || "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== PRODUCT_KNOWLEDGE) return undefined;
    const run = await import(/* webpackChunkName: "product-knowledge" */ "./runKnowledge");
    return run.productKnowledge(ctx, args);
  },
};
