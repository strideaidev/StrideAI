import * as React from "react";
import { AdoProject, listProjectTeams, listPullRequests, listTeamMembers, personName, PullRequest, searchWorkItems } from "../platform/ado";
import { ChatImage } from "../assistant/chatClient";
import { t } from "../i18n";
import { IconClose, IconGrid, IconImage, IconPaperclip, IconSend, IconStop } from "./icons";
import {
  ChatDocument,
  DOCUMENT_TYPES,
  documentTitle,
  isDocumentFile,
  MAX_DOCUMENTS,
  readChatDocuments,
} from "../features/intake/documents";

export interface PromptChoice {
  title: string;
  prompt: string;
  team?: boolean;
  /** Where the prompt comes from, such as a group of what StrideAI can do. */
  badge?: string;
}

interface Suggestion {
  key: string;
  label: string;
  detail?: string;
  badge?: string;
  insert: string;
}

interface Query {
  kind: "#" | "!" | "@" | "/";
  text: string;
  start: number;
  end: number;
}

const MAX_IMAGES = 4;
const MAX_SIDE = 1568;

let pullRequests: Promise<PullRequest[]> | undefined;
let people: Promise<string[]> | undefined;

function activePullRequests(project: AdoProject): Promise<PullRequest[]> {
  if (!pullRequests) {
    pullRequests = listPullRequests(project, { status: "active", top: 50 }).catch(() => []);
    window.setTimeout(() => {
      pullRequests = undefined;
    }, 60_000);
  }
  return pullRequests;
}

function projectPeople(project: AdoProject): Promise<string[]> {
  if (!people) {
    people = (async () => {
      const teams = (await listProjectTeams(project)).slice(0, 10);
      const members = await Promise.all(teams.map((team) => listTeamMembers(project, team).catch(() => [])));
      return [
        ...new Set(
          members
            .flat()
            .map((member) => member.identity?.displayName || "")
            .filter(Boolean),
        ),
      ].sort((a, b) => a.localeCompare(b));
    })().catch(() => []);
  }
  return people;
}

function findQuery(value: string, caret: number): Query | undefined {
  const before = value.slice(0, caret);
  const match = /(^|\s)([#!@/])([^\s#!@/]*)$/u.exec(before);
  if (!match) return undefined;
  const kind = match[2] as Query["kind"];
  const start = before.length - match[3].length - 1;
  // Team prompts only open at the very start of the message.
  if (kind === "/" && start !== 0) return undefined;
  return { kind, text: match[3], start, end: caret };
}

/** Downscales an image so its longest side is at most MAX_SIDE, as JPEG. */
async function readImage(file: File): Promise<ChatImage> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(t("imageUnreadable")));
      element.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error(t("imageUnreadable"));
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
    return { name: file.name.replace(/\.[^.]+$/, "") || "screenshot", mime: "image/jpeg", data };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface ComposerProps {
  project: AdoProject;
  value: string;
  onChange: (value: string) => void;
  images: ChatImage[];
  onImages: (images: ChatImage[]) => void;
  /** Text documents attached to the next message, such as meeting notes. */
  documents?: ChatDocument[];
  onDocuments?: (documents: ChatDocument[]) => void;
  onSend: () => void;
  onStop: () => void;
  enabled: boolean;
  /** Without a connection people can keep typing, but nothing can be sent. */
  offline?: boolean;
  /** Why the message can't be sent as written, for example a secret the project doesn't allow sending. */
  blockReason?: string;
  /** Shown in the message box when it is disabled; defaults to the setup hint. */
  disabledText?: string;
  running: boolean;
  canStop: boolean;
  prompts: PromptChoice[];
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onError: (message: string) => void;
  /** Opens what StrideAI can do, above the message box. */
  onExplore?: () => void;
  exploreOpen?: boolean;
  /** Replaces the usual hint in an empty message box, such as on the start screen. */
  placeholder?: string;
  /** A label on the box's top edge that says where to type, shown on the start screen. */
  label?: string;
}

/** Links StrideAI cannot open: it has no sign-in to SharePoint, OneDrive or Teams, so the file has to be uploaded. */
const CLOUD_LINK = /https?:\/\/[^\s/]*(sharepoint\.com|onedrive\.live\.com|1drv\.ms|teams\.microsoft\.com|teams\.live\.com)\b/i;

/** Whether the typed text holds a SharePoint, OneDrive or Teams link. */
export function hasCloudLink(text: string): boolean {
  return CLOUD_LINK.test(text);
}

/** The message box: autocomplete for #work items, !pull requests, @people and /prompts, plus screenshots. */
export function Composer({
  project,
  value,
  onChange,
  images,
  onImages,
  documents = [],
  onDocuments,
  onSend,
  onStop,
  enabled,
  offline = false,
  blockReason,
  disabledText,
  running,
  canStop,
  prompts,
  inputRef,
  onError,
  onExplore,
  exploreOpen,
  placeholder,
  label,
}: ComposerProps): React.JSX.Element {
  const [query, setQuery] = React.useState<Query>();
  const [suggestions, setSuggestions] = React.useState<Suggestion[]>([]);
  const [index, setIndex] = React.useState(0);
  const [dragging, setDragging] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const open = !!query && suggestions.length > 0;

  const queryKind = query?.kind;
  const queryText = query?.text;
  React.useEffect(() => {
    if (!queryKind || queryText === undefined) return undefined;
    let active = true;
    const text = queryText.toLowerCase();
    const timer = window.setTimeout(
      async () => {
        let list: Suggestion[];
        if (queryKind === "/") {
          list = prompts
            .filter((prompt) => !text || prompt.title.toLowerCase().includes(text) || prompt.prompt.toLowerCase().includes(text))
            .slice(0, 8)
            .map((prompt, position) => ({
              key: `p${position}`,
              label: prompt.title,
              detail: prompt.prompt,
              badge: prompt.badge || (prompt.team ? t("teamPromptBadge") : undefined),
              insert: prompt.prompt,
            }));
        } else if (queryKind === "#") {
          const items = await searchWorkItems(project, { text: queryText || undefined, top: 8 }).catch(() => []);
          list = items.map((item) => ({
            key: `w${item.id}`,
            label: `#${item.id} ${String(item.fields["System.Title"] || "")}`,
            detail: `${String(item.fields["System.WorkItemType"] || "")} · ${String(item.fields["System.State"] || "")}`,
            insert: `#${item.id}`,
          }));
        } else if (queryKind === "!") {
          const all = await activePullRequests(project);
          list = all
            .filter((pr) => !text || String(pr.pullRequestId).startsWith(text) || pr.title.toLowerCase().includes(text))
            .slice(0, 8)
            .map((pr) => ({
              key: `p${pr.pullRequestId}`,
              label: `!${pr.pullRequestId} ${pr.title}`,
              detail: `${pr.repository.name} · ${personName(pr.createdBy)}`,
              insert: `!${pr.pullRequestId}`,
            }));
        } else {
          const names = await projectPeople(project);
          list = names
            .filter((name) => !text || name.toLowerCase().includes(text))
            .slice(0, 8)
            .map((name) => ({ key: `u${name}`, label: name, insert: `@${name}` }));
        }
        if (active) {
          setSuggestions(list);
          setIndex(0);
        }
      },
      queryKind === "#" ? 200 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [queryKind, queryText, project, prompts]);

  const changeQuery = (next: Query | undefined) => {
    setQuery(next);
    if (!next) setSuggestions([]);
  };
  const refresh = (text: string, caret: number) => changeQuery(findQuery(text, caret));

  const choose = (suggestion: Suggestion) => {
    if (!query) return;
    const next = query.kind === "/" ? suggestion.insert : `${value.slice(0, query.start)}${suggestion.insert} ${value.slice(query.end)}`;
    onChange(next);
    changeQuery(undefined);
    const caret = query.kind === "/" ? next.length : query.start + suggestion.insert.length + 1;
    window.setTimeout(() => {
      const box = inputRef.current;
      if (box) {
        box.focus();
        box.setSelectionRange(caret, caret);
      }
    }, 0);
  };

  const addDocuments = async (files: File[]) => {
    if (!onDocuments) return;
    const room = MAX_DOCUMENTS - documents.length;
    if (room <= 0) {
      onError(t("documentLimit", { count: MAX_DOCUMENTS }));
      return;
    }
    try {
      const { documents: added, empty } = await readChatDocuments(files.slice(0, room));
      if (empty) onError(t("documentEmpty"));
      onDocuments([...documents, ...added]);
      if (files.length > room) onError(t("documentLimit", { count: MAX_DOCUMENTS }));
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    }
  };

  const addFiles = async (files: File[]) => {
    const texts = files.filter((file) => !file.type.startsWith("image/") && isDocumentFile(file));
    if (texts.length) void addDocuments(texts);
    const pictures = files.filter((file) => file.type.startsWith("image/"));
    if (!pictures.length) return;
    const room = MAX_IMAGES - images.length;
    if (room <= 0) {
      onError(t("imageLimit", { count: MAX_IMAGES }));
      return;
    }
    try {
      const read = await Promise.all(pictures.slice(0, room).map(readImage));
      onImages([...images, ...read]);
      if (pictures.length > room) onError(t("imageLimit", { count: MAX_IMAGES }));
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <form
      className={`composer ${enabled ? "" : "disabled"} ${dragging ? "dragging" : ""} ${label ? "called" : ""}`}
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
      onDragOver={(event) => {
        if (enabled && Array.from(event.dataTransfer.items).some((item) => item.kind === "file")) {
          event.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      {label && (
        <span className="composer-label" aria-hidden="true">
          {label}
        </span>
      )}
      {dragging && onDocuments && (
        <div className="composer-drop-hint" aria-hidden="true">
          {t("composerDropHint")}
        </div>
      )}
      {open && (
        <div className="autocomplete" role="listbox" aria-label={t("autocompleteLabel")}>
          {suggestions.map((suggestion, position) => (
            <button
              type="button"
              role="option"
              aria-selected={position === index}
              key={suggestion.key}
              className={`autocomplete-item ${position === index ? "active" : ""}`}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(suggestion);
              }}
              onMouseEnter={() => setIndex(position)}
            >
              <span className="autocomplete-label">
                {suggestion.label}
                {suggestion.badge && <em className="suggestion-badge">{suggestion.badge}</em>}
              </span>
              {suggestion.detail && <small>{suggestion.detail}</small>}
            </button>
          ))}
        </div>
      )}
      {documents.length > 0 && (
        <div className="composer-documents">
          {documents.map((document, position) => (
            <span className={`composer-document ${document.flags?.length ? "warning" : ""}`} key={position} title={documentTitle(document)}>
              {document.flags?.length ? <span aria-hidden="true">⚠ </span> : null}
              {document.name}
              <button
                type="button"
                className="composer-image-remove"
                aria-label={t("removeDocument", { name: document.name })}
                onClick={() => onDocuments?.(documents.filter((_, other) => other !== position))}
              >
                <IconClose size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {images.length > 0 && (
        <div className="composer-images">
          {images.map((image, position) => (
            <span className="composer-image" key={position} title={image.name}>
              {image.data && <img src={`data:${image.mime};base64,${image.data}`} alt={image.name} />}
              <button
                type="button"
                className="composer-image-remove"
                aria-label={t("removeImage", { name: image.name })}
                onClick={() => onImages(images.filter((_, other) => other !== position))}
              >
                <IconClose size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {onDocuments && enabled && hasCloudLink(value) && (
        <p className="composer-link-hint" role="status">
          <IconPaperclip size={13} />
          <span>{t("composerLinkHint")}</span>
          <button type="button" className="link-button" disabled={running} onClick={() => fileRef.current?.click()}>
            {t("chooseFile")}
          </button>
        </p>
      )}
      <div className="composer-row">
        {onExplore && (
          <button
            type="button"
            className={`icon-button composer-explore ${exploreOpen ? "active" : ""}`}
            aria-label={t("exploreButton")}
            title={t("exploreButton")}
            aria-expanded={!!exploreOpen}
            disabled={!enabled}
            onClick={onExplore}
          >
            <IconGrid size={18} />
          </button>
        )}
        <button
          type="button"
          className="icon-button composer-attach"
          aria-label={t(onDocuments ? "attachFiles" : "attachImage")}
          title={t(onDocuments ? "attachFiles" : "attachImage")}
          disabled={!enabled || running}
          onClick={() => fileRef.current?.click()}
        >
          {onDocuments ? <IconPaperclip size={18} /> : <IconImage size={18} />}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={onDocuments ? `image/*,${DOCUMENT_TYPES.join(",")}` : "image/*"}
          multiple
          hidden
          onChange={(event) => {
            void addFiles(Array.from(event.target.files || []));
            event.target.value = "";
          }}
        />
        <textarea
          ref={inputRef}
          rows={1}
          value={value}
          disabled={!enabled}
          placeholder={enabled ? placeholder || t("messagePlaceholderTips") : disabledText || t("finishSetup")}
          aria-label={t("message")}
          aria-autocomplete="list"
          aria-expanded={open}
          onChange={(event) => {
            onChange(event.target.value);
            refresh(event.target.value, event.target.selectionStart ?? event.target.value.length);
          }}
          onClick={(event) => refresh(event.currentTarget.value, event.currentTarget.selectionStart ?? 0)}
          onBlur={() => window.setTimeout(() => changeQuery(undefined), 150)}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
            if (files.length) {
              event.preventDefault();
              void addFiles(files);
            }
          }}
          onKeyDown={(event) => {
            if (open) {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setIndex((current) => (current + (event.key === "ArrowDown" ? 1 : suggestions.length - 1)) % suggestions.length);
                return;
              }
              if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
                event.preventDefault();
                choose(suggestions[index]);
                return;
              }
              if (event.key === "Escape") {
                event.preventDefault();
                changeQuery(undefined);
                return;
              }
            }
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSend();
            }
          }}
          onKeyUp={(event) => {
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
              refresh(event.currentTarget.value, event.currentTarget.selectionStart ?? 0);
          }}
        />
        {running && canStop ? (
          <button type="button" className="send-button" aria-label={t("stopGenerating")} title={t("stop")} onClick={onStop}>
            <IconStop size={14} />
          </button>
        ) : (
          <button
            type="submit"
            className="send-button"
            aria-label={offline ? t("offlineShort") : blockReason || t("send")}
            title={offline ? t("offlineShort") : blockReason || t("send")}
            disabled={(!value.trim() && !images.length) || running || !enabled || offline || !!blockReason}
          >
            <IconSend size={18} />
          </button>
        )}
      </div>
    </form>
  );
}
