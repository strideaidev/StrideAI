import { getBranchHead, GitRepository, listRepositories, listRepositoryItems, readRepositoryFile, searchCode } from "../../platform/ado";
import { defineTool, ToolDefinition } from "../chatClient";
import { AgentContext, optionalString, requireString, resolveRepository, ToolArgs, ToolModule } from "../toolkit";
import { t } from "../../i18n";

const MAX_FILE_LINES = 400;

const CODE_TOOLS: ToolDefinition[] = [
  defineTool("list_repositories", "List the Git repositories in this project."),
  defineTool(
    "search_code",
    "Search code in a repository. Returns matching file paths.",
    {
      repository: { type: "string", description: "Repository name" },
      query: { type: "string", description: "Keywords, identifiers, or file names" },
    },
    ["repository", "query"],
  ),
  defineTool(
    "list_files",
    "List files and folders in a repository folder (recursive).",
    {
      repository: { type: "string", description: "Repository name" },
      path: { type: "string", description: "Folder path, for example /src. Defaults to the root." },
    },
    ["repository"],
  ),
  defineTool(
    "read_file",
    "Read a file from a repository's default branch, with line numbers.",
    {
      repository: { type: "string", description: "Repository name" },
      path: { type: "string", description: "File path, for example /src/app.ts" },
      startLine: { type: "integer", description: "First line to read (1-based)" },
    },
    ["repository", "path"],
  ),
];

export const codeTools: ToolModule = { tools: CODE_TOOLS, label: codeToolLabel, run: runCodeTool };

function codeToolLabel(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "list_repositories":
      return t("toolListedRepos");
    case "search_code":
      return t("toolSearchedCode", { repo: str("repository"), query: str("query") });
    case "list_files":
      return t("toolBrowsed", { repo: str("repository"), path: str("path") && str("path") !== "/" ? ` ${str("path")}` : "" });
    case "read_file":
      return t("toolReadFile", { file: str("path").split("/").pop() || str("path"), repo: str("repository") });
    default:
      return undefined;
  }
}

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

/** Full file tree of the default branch, cached until a new commit lands on it. */
export async function repositoryTree(ctx: AgentContext, repo: GitRepository) {
  const head = await getBranchHead(ctx.project, repo);
  return listRepositoryItems(ctx.project, repo.id, "/", head);
}
