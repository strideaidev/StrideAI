import * as React from "react";
import { DocumentVersion, loadVersions, versionsOf } from "./documentStore";
import {
  AdoProject,
  addWorkItemComment,
  addWorkItemRelation,
  uploadAttachment,
  uploadWikiAttachment,
  wikiPagePath,
  writeWikiPage,
} from "../../platform/ado";
import { t } from "../../i18n";
import type { ChartImage } from "./office";
import { projectWiki } from "../boards/report";
import { toBase64 } from "../../lib/base64";
import { listTemplates, WordTemplate } from "./templatesStore";

/** What a document card can do beyond the chat: use the project's Word templates and save to its wiki. */
export interface DocActions {
  templates(): Promise<WordTemplate[]>;
  /** Earlier versions of a document with this title, newest first. */
  versions(title: string): Promise<DocumentVersion[]>;
  saveToWiki(
    path: string,
    images: Map<number, ChartImage>,
    markdown: (chartPaths: Map<number, string>) => string,
  ): Promise<{ url: string; replaced: boolean }>;
  /** Attaches a file to a work item with its SHA-256 on the link and in a comment, so an auditor can check the copy. */
  attach(workItemId: number, fileName: string, bytes: Uint8Array<ArrayBuffer>): Promise<{ hash: string }>;
}

/** The SHA-256 of the bytes as lowercase hex. */
export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const DocActionsContext = React.createContext<DocActions | undefined>(undefined);

export function docActions(project: AdoProject): DocActions {
  return {
    templates: () => listTemplates(project.id),
    versions: async (title) => versionsOf(await loadVersions(project.id), title),
    saveToWiki: async (path, images, markdown) => {
      const clean = wikiPagePath(path);
      if (!clean) throw new Error("Give the wiki page a name.");
      const wiki = await projectWiki(project, true);
      if (!wiki) throw new Error("The project wiki could not be created.");
      const paths = new Map<number, string>();
      const stamp = Date.now().toString(36);
      for (const [index, image] of images)
        paths.set(index, await uploadWikiAttachment(project, wiki, `strideai-${stamp}-${index + 1}.png`, toBase64(image.png)));
      const saved = await writeWikiPage(project, wiki, clean, markdown(paths));
      return { url: saved.remoteUrl || "", replaced: !saved.created };
    },
    attach: async (workItemId, fileName, bytes) => {
      const hash = await sha256Hex(bytes);
      const uploaded = await uploadAttachment(project, fileName, new Blob([bytes]));
      await addWorkItemRelation(project, workItemId, "AttachedFile", uploaded.url, { comment: `SHA-256 ${hash}` });
      await addWorkItemComment(project, workItemId, t("docAttachComment", { file: fileName, hash }));
      return { hash };
    },
  };
}
