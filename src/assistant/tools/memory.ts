import { invalidateProcessCache } from "../../platform/ado";
import { deleteNote, invalidate, saveNote } from "../../platform/cache";
import { defineTool, ToolDefinition } from "../chatClient";
import { AgentContext, optionalString, requireString, ToolArgs, ToolModule } from "../toolkit";
import { buildProjectKnowledge } from "../prompt";
import { t } from "../../i18n";

const MEMORY_TOOLS: ToolDefinition[] = [
  defineTool(
    "remember",
    "Save a short note for future conversations in this project, such as a team convention, which repository holds which product area, how the team uses a custom field, or a user preference. Saved on this browser; no approval needed.",
    {
      note: { type: "string", description: "One or two sentences, in English" },
      topic: { type: "string", description: "Short label, for example Repositories, Conventions, Preferences" },
      replaces: { type: "string", description: "ID of an existing note that this note updates" },
    },
    ["note"],
  ),
  defineTool(
    "forget",
    "Delete a saved note that is wrong or out of date, or when the user asks.",
    {
      id: { type: "string", description: "Note ID" },
    },
    ["id"],
  ),
  defineTool(
    "refresh_project_data",
    "Reload cached project data (work item types, states, fields, teams, sprints, repositories) from Azure DevOps. Use when the project knowledge looks out of date or the user says something changed.",
    {
      scope: { type: "string", enum: ["all", "process", "teams", "repositories"], description: "What to reload. Defaults to all." },
    },
  ),
];

export const memoryTools: ToolModule = { tools: MEMORY_TOOLS, label: memoryToolLabel, run: runMemoryTool };

function memoryToolLabel(name: string): string | undefined {
  switch (name) {
    case "remember":
      return t("toolRemember");
    case "forget":
      return t("toolForget");
    case "refresh_project_data":
      return t("toolRefresh");
    default:
      return undefined;
  }
}

async function runMemoryTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  switch (name) {
    case "remember": {
      const text = requireString(args.note, "note").slice(0, 500);
      const note = saveNote(project.id, text, optionalString(args.topic)?.slice(0, 40), optionalString(args.replaces));
      return { ok: true, id: note.id, saved: note.text, topic: note.topic };
    }
    case "forget": {
      const id = requireString(args.id, "id");
      return deleteNote(project.id, id) ? { ok: true, deleted: id } : { error: `No saved note has ID '${id}'.` };
    }
    case "refresh_project_data": {
      const scope = optionalString(args.scope) || "all";
      if (scope === "all") await invalidate(`${project.id}|`);
      if (scope === "process") await invalidateProcessCache(project);
      if (scope === "teams") await invalidate(`${project.id}|team`);
      if (scope === "repositories") await invalidate(`${project.id}|repo`);
      const knowledge = await buildProjectKnowledge(project);
      return { ok: true, scope, knowledge };
    }
    default:
      return undefined;
  }
}
