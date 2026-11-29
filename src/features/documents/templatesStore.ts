import { extensionData, isMissingDocument } from "../../platform/extensionData";
import { newId } from "../boards/boards";
import { toBase64 } from "../../lib/base64";

export const MAX_TEMPLATES = 10;
export const MAX_TEMPLATE_BYTES = 512 * 1024;

export interface WordTemplate {
  id: string;
  name: string;
  size: number;
  placeholders: string[];
  uploadedBy: string;
  uploadedAt: string;
  /** The .docx file, base64. */
  data?: string;
}

const collection = (projectId: string) => `strideai-templates-${projectId}`;

function clean(raw: unknown): WordTemplate | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const item = raw as Record<string, unknown>;
  const id = typeof item.id === "string" && /^[a-z0-9]+$/i.test(item.id) ? item.id : "";
  const name = typeof item.name === "string" ? item.name.trim().slice(0, 80) : "";
  if (!id || !name) return undefined;
  return {
    id,
    name,
    size: Number(item.size) || 0,
    placeholders: (Array.isArray(item.placeholders) ? item.placeholders : []).map(String).slice(0, 60),
    uploadedBy: String(item.uploadedBy || "").slice(0, 120),
    uploadedAt: String(item.uploadedAt || "").slice(0, 30),
    data: typeof item.data === "string" ? item.data : undefined,
  };
}

export async function listTemplates(projectId: string): Promise<WordTemplate[]> {
  const docs = (await (await extensionData()).getDocuments(collection(projectId), { scopeType: "Default" }).catch(() => [])) as unknown[];
  return docs
    .map(clean)
    .filter((item): item is WordTemplate => !!item)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Checks and stores a .docx template for everyone in the project. */
export async function uploadTemplate(
  projectId: string,
  fileName: string,
  bytes: Uint8Array<ArrayBuffer>,
  uploadedBy: string,
): Promise<WordTemplate> {
  if (!/\.docx$/i.test(fileName)) throw new Error("Choose a Word document (.docx).");
  if (bytes.length > MAX_TEMPLATE_BYTES)
    throw new Error(`The template must be smaller than ${Math.round(MAX_TEMPLATE_BYTES / 1024)} KB. Remove large images from it.`);
  const { readTemplate } = await import(/* webpackChunkName: "office" */ "./office");
  const { placeholders } = await readTemplate(bytes);
  const existing = await listTemplates(projectId);
  const name =
    fileName
      .replace(/\.docx$/i, "")
      .trim()
      .slice(0, 80) || "Template";
  const same = existing.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (!same && existing.length >= MAX_TEMPLATES) throw new Error(`A project can have up to ${MAX_TEMPLATES} templates. Delete one first.`);
  const template: WordTemplate & { __etag?: number } = {
    id: same?.id || newId(),
    name,
    size: bytes.length,
    placeholders,
    uploadedBy,
    uploadedAt: new Date().toISOString(),
    data: toBase64(bytes),
  };
  const saved = await (await extensionData()).setDocument(collection(projectId), template, { scopeType: "Default" });
  return clean(saved) || template;
}

export async function deleteTemplate(projectId: string, id: string): Promise<void> {
  // Already deleted, for example in another tab, is what the person wanted.
  await (await extensionData()).deleteDocument(collection(projectId), id, { scopeType: "Default" }).catch((error: unknown) => {
    if (!isMissingDocument(error)) throw error;
  });
}
