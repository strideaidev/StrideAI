import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { ToolModule } from "../../assistant/toolkit";
import { workItemUrl } from "../../platform/ado";
import { t } from "../../i18n";
import { checkDiagram, DIAGRAM_KINDS, wikiPageContent, wikiPathFor } from "./visualize";

export const DRAW_DIAGRAM = "draw_diagram";

const TOOLS: ToolDefinition[] = [
  defineTool(
    DRAW_DIAGRAM,
    "Shows a diagram you drew as Mermaid text: a flowchart of a process or user flow, a sequence diagram of an integration, a state diagram of a work item's lifecycle, an ER or class diagram, a Gantt chart from iterations or dates, a user journey, a mind map, or a timeline. Read the work items, code, or wiki pages first and draw from what they say. The card checks the source, shows it, and lets the user save it to the wiki, where Azure DevOps renders it; don't paste the Mermaid in your answer. Use plain node labels in quotes, no HTML, no click or href.",
    {
      title: { type: "string", description: "Short title, for example 'Order checkout flow' or 'Lifecycle of a Bug'." },
      kind: { type: "string", enum: [...DIAGRAM_KINDS] },
      mermaid: { type: "string", description: "The Mermaid source, starting with the diagram header line." },
      note: { type: "string", description: "One or two sentences on what the diagram shows and what you left out." },
      workItemIds: { type: "array", items: { type: "integer" }, description: "Work items the diagram was drawn from, linked under it." },
    },
    ["title", "kind", "mermaid"],
  ),
];

export const visualizeTools: ToolModule = {
  tools: TOOLS,
  label(name, args) {
    return name === DRAW_DIAGRAM ? t("toolDrawDiagram", { title: String(args.title || "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== DRAW_DIAGRAM) return undefined;
    const title =
      String(args.title || "")
        .trim()
        .slice(0, 120) || "Diagram";
    const check = checkDiagram(args.mermaid, String(args.kind || ""));
    if (!check.source) return { error: check.issues.join(" ") };
    const blocking = check.issues.filter((issue) => !/was cut/.test(issue));
    if (blocking.length)
      return { error: `The diagram can't be shown: ${blocking.join(" ")} Fix the Mermaid and call ${DRAW_DIAGRAM} again.` };
    const ids = (Array.isArray(args.workItemIds) ? args.workItemIds : [])
      .map(Number)
      .filter((id) => Number.isSafeInteger(id) && id > 0)
      .slice(0, 30);
    const links = ids.map((id) => ({ label: `#${id}`, url: workItemUrl(ctx.project, id) }));
    const note = String(args.note || "")
      .trim()
      .slice(0, 600);
    return {
      title,
      kind: check.kind,
      mermaid: check.source,
      lines: check.lines,
      note,
      issues: check.issues,
      workItems: links,
      wiki: { path: wikiPathFor(title, check.kind), content: wikiPageContent(title, check.source, note, links) },
      next: "The user sees the diagram source with Copy and Save to wiki buttons; the wiki renders it. In text, say what the diagram shows and offer changes; don't repeat the Mermaid.",
    };
  },
};
