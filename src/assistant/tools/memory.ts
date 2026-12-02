import { invalidateProcessCache } from "../../platform/ado";
import { deleteNote, invalidate, saveNote } from "../../platform/cache";
import { AgentContext, optionalString, requireString, ToolArgs, ToolModule } from "../toolkit";
import { buildProjectKnowledge } from "../prompt";

import { DEFINITIONS } from "./definitions/memory";

export const memoryTools: ToolModule = { ...DEFINITIONS, run: runMemoryTool };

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
