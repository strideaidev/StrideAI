// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../code.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolArgs, ToolModule } from "../../toolkit";
import { t } from "../../../i18n";

export const MAX_FILE_LINES = 400;

export const CODE_TOOLS: ToolDefinition[] = [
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

export function codeToolLabel(name: string, args: ToolArgs): string | undefined {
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

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: CODE_TOOLS,
  label: codeToolLabel,
};

export const codeTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../code")).codeTools,
);
