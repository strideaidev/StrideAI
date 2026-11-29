import { extensionData, isMissingDocument } from "../../platform/extensionData";

/** A teammate or playbook written in StrideAI itself, kept in the project's extension data. */
export interface LibraryFile {
  /** `agent:<id>` or `skill:<id>`. */
  id: string;
  kind: "agent" | "skill";
  /** The whole Markdown file, front matter included, exactly as a .md in a repository would be. */
  content: string;
  updatedAt: number;
  updatedBy: string;
  __etag?: number;
}

export const LIBRARY_SOURCE = "StrideAI";
const SCOPE = { scopeType: "Default" };
const collection = (projectId: string) => `strideai-teammates-${projectId}`;

export const fileDocId = (kind: LibraryFile["kind"], id: string) => `${kind}:${id}`;

/** The path such a file would have in a repository, so the same parser and the same error messages apply. */
export const libraryPath = (file: Pick<LibraryFile, "kind" | "id">) =>
  `/.strideai/${file.kind === "agent" ? "agents" : "skills"}/${file.id.replace(/^(agent|skill):/, "")}/${file.kind}.md`;

function clean(raw: unknown): LibraryFile | undefined {
  const doc = (raw && typeof raw === "object" ? raw : {}) as Partial<LibraryFile>;
  const match = /^(agent|skill):([a-z0-9][a-z0-9-]{0,63})$/.exec(String(doc.id || ""));
  if (!match || typeof doc.content !== "string") return undefined;
  return {
    id: doc.id as string,
    kind: match[1] as LibraryFile["kind"],
    content: doc.content,
    updatedAt: Number(doc.updatedAt) || 0,
    updatedBy: String(doc.updatedBy || ""),
    __etag: doc.__etag,
  };
}

export async function listLibraryFiles(projectId: string): Promise<LibraryFile[]> {
  const docs = (await (await extensionData()).getDocuments(collection(projectId), SCOPE).catch(() => [])) as unknown[];
  return docs.map(clean).filter((file): file is LibraryFile => !!file);
}

export async function saveLibraryFile(
  projectId: string,
  file: Omit<LibraryFile, "updatedAt" | "__etag">,
  userName: string,
): Promise<LibraryFile> {
  const data = await extensionData();
  const doc = { ...file, updatedAt: Date.now(), updatedBy: userName, __etag: -1 };
  return (await data.setDocument(collection(projectId), doc, SCOPE)) as LibraryFile;
}

export async function deleteLibraryFile(projectId: string, id: string): Promise<void> {
  await (await extensionData()).deleteDocument(collection(projectId), id, SCOPE).catch((error: unknown) => {
    if (!isMissingDocument(error)) throw error;
  });
}

/** A .md file for download, named like its place in a repository. */
export function libraryFileName(file: Pick<LibraryFile, "kind" | "id">): string {
  return `${file.id.replace(/^(agent|skill):/, "")}.${file.kind}.md`;
}
