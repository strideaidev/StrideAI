// Every generated document is kept as a version in the project's extension data, so a report can be reopened,
// regenerated, and compared with last week's without anyone saving it anywhere first.
import { extensionData } from "../../platform/extensionData";
import type { DocumentData } from "./documents";

const COLLECTION = "strideai-documents";
const SCOPE = { scopeType: "Default" };
const docId = (projectId: string) => `library-${projectId}`;
const MAX_VERSIONS = 80;
const MAX_PER_TITLE = 10;

export interface DocumentVersion {
  id: string;
  /** Title as shown; versions group by its normalised form. */
  title: string;
  template: string;
  author: string;
  savedAt: string;
  version: number;
  data: DocumentData;
}

interface LibraryDocument {
  id: string;
  versions: DocumentVersion[];
  __etag?: number;
}

export const titleKey = (title: string) => title.trim().toLowerCase().replace(/\s+/g, " ");

/** Any project member can write the library, so only versions with the expected shape are read. */
export function isVersion(value: unknown): value is DocumentVersion {
  const version = value as Partial<DocumentVersion> | null;
  return (
    !!version &&
    typeof version === "object" &&
    [version.id, version.title, version.template, version.author, version.savedAt].every((field) => typeof field === "string") &&
    Number.isSafeInteger(version.version) &&
    !!version.data &&
    typeof version.data === "object" &&
    typeof version.data.title === "string" &&
    Array.isArray(version.data.sections)
  );
}

export async function loadVersions(projectId: string): Promise<DocumentVersion[]> {
  try {
    const doc = (await (await extensionData()).getDocument(COLLECTION, docId(projectId), SCOPE)) as LibraryDocument;
    return Array.isArray(doc?.versions) ? doc.versions.filter(isVersion) : [];
  } catch {
    return [];
  }
}

/** Versions of one title, newest first. */
export function versionsOf(versions: readonly DocumentVersion[], title: string): DocumentVersion[] {
  const key = titleKey(title);
  return versions.filter((version) => titleKey(version.title) === key).sort((a, b) => b.version - a.version);
}

/** Adds a version and trims old ones: at most MAX_PER_TITLE per title and MAX_VERSIONS overall, oldest dropped first. */
export function appendVersion(
  versions: readonly DocumentVersion[],
  data: DocumentData,
  savedAt = new Date().toISOString(),
): DocumentVersion[] {
  const same = versionsOf(versions, data.title);
  const version: DocumentVersion = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title: data.title,
    template: data.template,
    author: data.author,
    savedAt,
    version: (same[0]?.version || 0) + 1,
    data,
  };
  const keptSame = same.slice(0, MAX_PER_TITLE - 1);
  const others = versions.filter((entry) => titleKey(entry.title) !== titleKey(data.title));
  const all = [...others, ...keptSame, version].sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  return all.slice(Math.max(0, all.length - MAX_VERSIONS));
}

/** Records a generated document; returns its version number and how many earlier versions exist. */
export async function saveVersion(projectId: string, data: DocumentData): Promise<{ version: number; earlier: number }> {
  const versions = appendVersion(await loadVersions(projectId), data);
  await (await extensionData()).setDocument(COLLECTION, { id: docId(projectId), versions, __etag: -1 }, SCOPE);
  const same = versionsOf(versions, data.title);
  return { version: same[0]?.version || 1, earlier: same.length - 1 };
}

/** A document's sections as plain text, for comparing two versions. */
export function documentText(data: DocumentData): string {
  return data.sections
    .map((section) => {
      const lines = [section.heading ? `## ${section.heading}` : "", section.text || ""];
      if (section.kpis?.length) lines.push(section.kpis.map((kpi) => `${kpi.label}: ${kpi.value}`).join(" · "));
      if (section.table) lines.push(section.table.columns.join(" | "), ...section.table.rows.map((row) => row.join(" | ")));
      return lines.filter(Boolean).join("\n");
    })
    .join("\n\n");
}
