import { getBranchHead, listRepositories, readRepositoryFile, searchCode } from "../../platform/ado";
import { AgentContext, optionalString, requireString, resolveRepository, ToolArgs, ToolModule } from "../toolkit";

import { DEFINITIONS, MAX_FILE_LINES } from "./definitions/code";
import { repositoryTree } from "./shared";

export const codeTools: ToolModule = { ...DEFINITIONS, run: runCodeTool };

async function runCodeTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  switch (name) {
    case "list_repositories": {
      const repos = await listRepositories(project);
      return repos.map((repo) => ({ name: repo.name, defaultBranch: repo.defaultBranch?.replace("refs/heads/", "") }));
    }
    case "search_code": {
      const repo = await resolveRepository(ctx, args.repository);
      const query = requireString(args.query, "query");
      try {
        const hits = await searchCode(project, repo.name, query);
        if (hits.length) return { repository: repo.name, results: hits };
      } catch {
        // Code Search may not be installed; fall back to matching file paths.
      }
      const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
      const files = (await repositoryTree(ctx, repo)).filter((item) => !item.isFolder);
      const matches = files.filter((item) => terms.some((term) => item.path.toLowerCase().includes(term))).slice(0, 40);
      return {
        repository: repo.name,
        note: "Code Search returned nothing or is unavailable, so these results match file paths only.",
        results: matches.map((item) => item.path),
      };
    }
    case "list_files": {
      const repo = await resolveRepository(ctx, args.repository);
      const folder = (optionalString(args.path) || "/").replace(/\/+$/, "") || "";
      const entries = (await repositoryTree(ctx, repo)).filter((item) => item.path !== folder && item.path.startsWith(`${folder}/`));
      const shown = entries.slice(0, 400).map((item) => (item.isFolder ? `${item.path}/` : item.path));
      return {
        repository: repo.name,
        path: folder || "/",
        total: entries.length,
        entries: shown,
        truncated: entries.length > shown.length,
      };
    }
    case "read_file": {
      const repo = await resolveRepository(ctx, args.repository);
      const path = requireString(args.path, "path");
      const head = await getBranchHead(project, repo);
      const file = await readRepositoryFile(project, repo.id, path.startsWith("/") ? path : `/${path}`, head);
      if (file.isBinary) return { error: `${path} is a binary file.` };
      const lines = file.content.split(/\r?\n/);
      const start = Math.max(1, typeof args.startLine === "number" ? Math.floor(args.startLine) : 1);
      const end = Math.min(lines.length, start + MAX_FILE_LINES - 1);
      const numbered = lines
        .slice(start - 1, end)
        .map((line, index) => `${start + index}: ${line}`)
        .join("\n");
      return { repository: repo.name, path, totalLines: lines.length, shownLines: `${start}-${end}`, content: numbered };
    }
    default:
      return undefined;
  }
}
