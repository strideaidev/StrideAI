// What the model sees of this feature (tool definitions, labels, which tools change Azure DevOps) loads with the page;
// the code that runs the tools loads the first time one runs.
import { CHART_TOOLS } from "../boards/boards";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import type { ToolModule } from "../../assistant/toolkit";
import { lazyToolModule } from "../../assistant/lazyModule";
export const DOC_TEMPLATES = [
  "status",
  "sprintReview",
  "retrospective",
  "releaseNotes",
  "requirements",
  "traceability",
  "testReport",
  "custom",
] as const;
export const SOURCES = ["sprint", "query", "chart", "tests", "release"] as const;
export const MAX_SECTIONS = 20;
export const MAX_ROWS = 100;

export const DOC_TOOLS: ToolDefinition[] = [
  defineTool(
    "create_document",
    "Create a report or document that the user previews in the chat and then downloads as Word, PDF, or Excel, or saves to the wiki. You write each section's text; tables, key figures, and charts come from a section's source, which StrideAI reads and calculates, so never type numbers or lists of items yourself. Built-in templates and their usual sections: status (Summary, Progress, Risks and issues, Next steps), sprintReview (Sprint goal, Completed, Not completed, Demo, Next sprint), retrospective (What went well, What to improve, Actions), releaseNotes (Highlights, New features, Fixes, Known issues), requirements (Overview, Requirements, Acceptance criteria), traceability (Requirements and their tests), testReport (Summary, Results, Failures, Next steps), and custom.",
    {
      title: { type: "string" },
      subtitle: { type: "string", description: "For example the team, sprint, or period." },
      template: { type: "string", enum: [...DOC_TEMPLATES] },
      wordTemplate: {
        type: "string",
        description:
          "Name of a Word template the administrators uploaded, when the user asks for it. The user can also pick one before downloading.",
      },
      sections: {
        type: "array",
        description: `Up to ${MAX_SECTIONS} sections in order.`,
        items: {
          type: "object",
          properties: {
            heading: { type: "string" },
            text: { type: "string", description: "Your text: paragraphs, '- ' bullets, and **bold**. No tables." },
            source: {
              type: "object",
              description:
                "Data for this section. sprint: key figures and people (show summary), or the sprint's completed or open items. query: a WIQL query as a table (a links query lists each link). chart: a timeline, burnup, cumulative flow, metric tiles, or flow metrics chart with the same arguments as that tool. tests: a test suite's results. release: the work items and pull requests of a release.",
              properties: {
                kind: { type: "string", enum: [...SOURCES] },
                team: { type: "string" },
                sprint: { type: "string", description: "current (default), previous, or a sprint name." },
                show: { type: "string", enum: ["summary", "completed", "open", "workItems", "pullRequests"] },
                wiql: { type: "string" },
                columns: { type: "array", items: { type: "string" }, description: "Extra field reference names for a query table." },
                tool: { type: "string", enum: CHART_TOOLS },
                args: { type: "object", description: "The chart tool's arguments." },
                planId: { type: "integer" },
                suiteId: { type: "integer" },
                fromRun: { type: "integer" },
                toRun: { type: "integer" },
                since: { type: "string" },
                until: { type: "string" },
                repository: { type: "string" },
                targetBranch: { type: "string" },
              },
              required: ["kind"],
            },
          },
        },
      },
    },
    ["title", "sections"],
  ),
];

export function docToolLabel(name: string): string | undefined {
  return name === "create_document" ? t("toolDocument") : undefined;
}

export const docTools: ToolModule = lazyToolModule(
  { tools: DOC_TOOLS, label: docToolLabel },
  async () => (await import(/* webpackChunkName: "doc-tools" */ "./toolsDocs")).docTools,
);
