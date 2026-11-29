import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { cleanDiscovery, countByStatus, MAX_QUESTIONS, STATUSES, wikiContent } from "./discovery";

export const EXPLORE_TOPIC = "explore_topic";

const TOOLS: ToolDefinition[] = [
  defineTool(
    EXPLORE_TOPIC,
    `Discovery: shows what the team knows, assumes, and still has to find out about a topic, feature, or problem, as a list of questions with answers. First read what exists (search_work_items, search_wiki, read_wiki_page, get_work_item, search_code) and mark each answer 'known' with its source, 'assumed' when you inferred it, or 'open' with an empty answer. Cover users, scope, data, integrations, security and compliance, operations, and success measures. Up to ${MAX_QUESTIONS} questions grouped by area. The card lets the user pick questions to turn into work items or save the list to the wiki; don't repeat the list in text.`,
    {
      topic: { type: "string" },
      summary: { type: "string", description: "Two or three sentences: what the topic is and the biggest gap." },
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            area: { type: "string", description: "Users, Scope, Data, Integrations, Security, Operations, Success, or your own." },
            question: { type: "string" },
            answer: { type: "string", description: "Empty for open questions." },
            status: { type: "string", enum: [...STATUSES] },
            source: { type: "string", description: "Work item #, wiki page, document, or 'assumption'." },
            url: { type: "string" },
          },
          required: ["question", "status"],
        },
      },
    },
    ["topic", "summary", "questions"],
  ),
];

export const discoveryTools: ToolModule = {
  tools: TOOLS,
  label(name, args) {
    return name === EXPLORE_TOPIC ? t("toolExploreTopic", { topic: String(args.topic || "") }) : undefined;
  },
  async run(_ctx, name, args) {
    if (name !== EXPLORE_TOPIC) return undefined;
    const { discovery, issues } = cleanDiscovery(args);
    if (!discovery) return { error: issues.join(" ") };
    return {
      ...discovery,
      counts: countByStatus(discovery.questions),
      issues,
      wiki: {
        path: `/Discovery/${discovery.topic
          .replace(/[\\/#?:*<>|"]/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 80)}`,
        content: wikiContent(discovery),
      },
      next: "The list is shown as a card with the known, assumed, and open questions. In text, name the two or three gaps that matter most and offer to draft work items for them.",
    };
  },
};
