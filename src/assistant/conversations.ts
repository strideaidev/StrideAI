import { ApiMessage } from "./chatClient";
import type { AgentFocus } from "../platform/host";
import { ToolArgs } from "./toolkit";
import type { SharedInfo } from "../features/sharedChats/shared";
import type { UndoState } from "./undo";
import { documentsForModel } from "../features/intake/documents";

export interface PendingAction {
  toolCallId: string;
  name: string;
  args: ToolArgs;
}
export interface Conversation {
  id: string;
  title: string;
  updatedAt: number;
  messages: ApiMessage[];
  pending?: PendingAction[];
  /** The work item or pull request the conversation was started from. */
  focus?: AgentFocus;
  shared?: SharedInfo;
  /** What approved changes can put back, by tool call. */
  undo?: Record<string, UndoState>;
  /** Started by StrideAI Watch from a pipeline's findings. */
  watch?: { buildId: number; generatedAt: string };
  /** The teammate (from a repository's .strideai folder) this chat talks to. */
  teammate?: string;
  /** Started from a Studio tile on a work item, by action id. */
  studio?: string;
}

const LIMIT = 100;
const KEEP_FULL_TOOL_RESULTS = 8;
const DB_NAME = "strideai-chats";
const STORE = "chats";

function storageKey(projectId: string): string {
  return `strideai:chats:${projectId}`;
}

/** The signed-in person; chats are kept per person so people sharing a browser profile don't see each other's chats. */
let person = "";

/** Where this person's chats for a project are kept. */
export function chatSpace(projectId: string): string {
  return person ? `${person}/${projectId}` : projectId;
}

/** Each project's chats, newest first; filled from IndexedDB once, then kept current by this tab and other tabs. */
const memory = new Map<string, Conversation[]>();
const listeners = new Set<(projectId: string) => void>();
let dbPromise: Promise<IDBDatabase | undefined> | undefined;

function openDb(): Promise<IDBDatabase | undefined> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "key" }).createIndex("project", "projectId");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(undefined);
        request.onblocked = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }
  return dbPromise;
}

function transaction(db: IDBDatabase, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest | void): Promise<unknown> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => resolve(undefined);
      tx.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

/** Messages between StrideAI tabs and frames of this browser: the hub, work items, and pull requests see each other's chats at once. */
const channel: BroadcastChannel | undefined = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("strideai-chats");
type ChatMessage = { kind: "saved"; space: string; conversation: Conversation } | { kind: "deleted"; space: string; id: string };
if (channel) {
  channel.onmessage = (event: MessageEvent<ChatMessage>) => {
    const message = event.data;
    if (!message || typeof message !== "object" || typeof message.space !== "string") return;
    const projectId = [...memory.keys()].find((id) => chatSpace(id) === message.space);
    if (!projectId) return;
    const others = (memory.get(projectId) || []).filter(
      (item) => item.id !== (message.kind === "saved" ? message.conversation.id : message.id),
    );
    memory.set(projectId, message.kind === "saved" ? sorted([message.conversation, ...others]) : others);
    listeners.forEach((listener) => listener(projectId));
  };
}

const sorted = (list: Conversation[]) => [...list].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, LIMIT);

function readLegacy(key: string): Conversation[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? (parsed as Conversation[]).filter((item) => item && typeof item.id === "string" && Array.isArray(item.messages))
      : [];
  } catch {
    return [];
  }
}

type StoredConversation = Conversation & { key: string; projectId: string };
const withoutKeys = ({ key: _key, projectId: _project, ...conversation }: StoredConversation): Conversation => conversation;

/**
 * Loads this person's chats for the project from IndexedDB; call once before loadConversations.
 * Chats saved before they were kept per person (in localStorage or IndexedDB) move to the first person who opens StrideAI here.
 */
export async function initConversations(projectId: string, userId: string): Promise<Conversation[]> {
  person = userId;
  const space = chatSpace(projectId);
  const legacy = [...readLegacy(storageKey(projectId)), ...readLegacy(storageKey(space))];
  const db = await openDb();
  if (!db) {
    memory.set(projectId, sorted(legacy));
    if (legacy.length) {
      localStorage.removeItem(storageKey(projectId));
      persist(projectId, undefined, []);
    }
    return loadConversations(projectId);
  }
  const stored = ((await transaction(db, "readonly", (store) => store.index("project").getAll(space))) || []) as StoredConversation[];
  const unowned =
    space === projectId
      ? []
      : (((await transaction(db, "readonly", (store) => store.index("project").getAll(projectId))) || []) as StoredConversation[]);
  const byId = new Map(stored.map((item) => [item.id, withoutKeys(item)]));
  const moved = [...unowned.map(withoutKeys), ...legacy];
  for (const conversation of moved) {
    const existing = byId.get(conversation.id);
    if (!existing || existing.updatedAt < conversation.updatedAt) byId.set(conversation.id, conversation);
  }
  memory.set(projectId, sorted([...byId.values()]));
  if (moved.length) {
    await transaction(db, "readwrite", (store) => {
      moved.forEach((conversation) => store.put(record(projectId, conversation)));
      unowned.forEach((item) => store.delete(item.key));
    });
    localStorage.removeItem(storageKey(projectId));
    localStorage.removeItem(storageKey(space));
  }
  return loadConversations(projectId);
}

/** Calls `listener` with the project id when another tab saves or deletes a chat. */
export function onConversationsChanged(listener: (projectId: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function loadConversations(projectId: string): Conversation[] {
  return memory.get(projectId) || [];
}

/** Screenshots stay in memory only; browser storage keeps just their names. */
function withoutImageData(conversation: Conversation): Conversation {
  if (!conversation.messages.some((message) => message.role === "user" && message.images?.some((image) => image.data))) return conversation;
  return {
    ...conversation,
    messages: conversation.messages.map((message) =>
      message.role === "user" && message.images
        ? { ...message, images: message.images.map(({ name, mime }) => ({ name, mime })) }
        : message,
    ),
  };
}

const record = (projectId: string, conversation: Conversation) => ({
  ...withoutImageData(conversation),
  key: `${chatSpace(projectId)}|${conversation.id}`,
  projectId: chatSpace(projectId),
});

function persist(projectId: string, saved: Conversation | undefined, removed: string[]): void {
  void openDb().then((db) => {
    if (!db) {
      try {
        localStorage.setItem(storageKey(chatSpace(projectId)), JSON.stringify(loadConversations(projectId).map(withoutImageData)));
      } catch {
        // Storage is full; the chats stay in memory for this page.
      }
      return undefined;
    }
    return transaction(db, "readwrite", (store) => {
      if (saved) store.put(record(projectId, saved));
      removed.forEach((id) => store.delete(`${chatSpace(projectId)}|${id}`));
    });
  });
}

export function saveConversation(projectId: string, conversation: Conversation): Conversation[] {
  const all = [conversation, ...loadConversations(projectId).filter((item) => item.id !== conversation.id)].sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
  const kept = all.slice(0, LIMIT);
  memory.set(projectId, kept);
  persist(
    projectId,
    conversation,
    all.slice(LIMIT).map((item) => item.id),
  );
  channel?.postMessage({ kind: "saved", space: chatSpace(projectId), conversation: withoutImageData(conversation) } satisfies ChatMessage);
  return kept;
}

export function deleteConversation(projectId: string, id: string): Conversation[] {
  const kept = loadConversations(projectId).filter((item) => item.id !== id);
  memory.set(projectId, kept);
  persist(projectId, undefined, [id]);
  channel?.postMessage({ kind: "deleted", space: chatSpace(projectId), id } satisfies ChatMessage);
  return kept;
}

export function newConversation(focus?: AgentFocus): Conversation {
  return { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: "New chat", updatedAt: Date.now(), messages: [], focus };
}

export function sameFocus(a?: AgentFocus, b?: AgentFocus): boolean {
  return !!a && !!b && a.kind === b.kind && a.id === b.id;
}

export function titleFrom(text: string): string {
  const line = text.trim().split("\n")[0];
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
}

/** True when the chat ends with the kept beginning of an answer that broke off. */
export function endsCutOff(conversation: Conversation): boolean {
  const last = conversation.messages[conversation.messages.length - 1];
  return last?.role === "assistant" && !!last.meta?.cutOff;
}

/**
 * True when the last question has no finished answer and nothing is waiting for the person: the page was reloaded or
 * closed mid-answer, or the answer broke off. A shared chat is left alone, since someone else may be answering it.
 */
export function unfinished(conversation: Conversation): boolean {
  if (conversation.pending?.length || conversation.shared) return false;
  const last = conversation.messages[conversation.messages.length - 1];
  if (!last) return false;
  if (last.role === "assistant") return !!last.tool_calls?.length || !!last.meta?.cutOff;
  return last.role === "user" || last.role === "tool";
}

/** The chat without a broken-off answer at its end, ready for that answer to be asked for again. */
export function withoutCutOff(conversation: Conversation): Conversation {
  return endsCutOff(conversation) ? { ...conversation, messages: conversation.messages.slice(0, -1) } : conversation;
}

/** The id prefix of a change a card proposed for the user, as opposed to one the model called for. */
export const CARD_CALL_PREFIX = "card-";

const CARD_CALL_NOTE =
  "The user started this change with a button on a card and then decided on it. It was their request, not a call you made by mistake: don't apologise for it and don't ask them to review, undo or remove it. Say in one or two sentences what happened.";

/**
 * The result of a change a card proposed, as the model reads it. The conversation shows the call as the model's own, and
 * earlier results tell it not to make such calls itself, so without this note it apologises for what the user asked for.
 */
export function cardCallResult(toolCallId: string, output: string): string {
  if (!toolCallId.startsWith(CARD_CALL_PREFIX)) return output;
  try {
    const parsed: unknown = JSON.parse(output);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return JSON.stringify({ ...parsed, startedBy: CARD_CALL_NOTE });
  } catch {
    // Not JSON: left as it is.
  }
  return output;
}

/** Gives every tool call a result so the conversation stays valid for the model API. */
export function settleToolCalls(conversation: Conversation): Conversation {
  const source = conversation.messages;
  const messages: ApiMessage[] = [];
  for (let index = 0; index < source.length; index++) {
    const message = source[index];
    messages.push(message);
    if (message.role !== "assistant" || !message.tool_calls?.length) continue;
    const answered = new Set<string>();
    while (index + 1 < source.length && source[index + 1].role === "tool") {
      const result = source[++index] as Extract<ApiMessage, { role: "tool" }>;
      answered.add(result.tool_call_id);
      messages.push(result);
    }
    for (const call of message.tool_calls) {
      if (!answered.has(call.id)) {
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify({ error: "Not run: the user continued the conversation instead." }),
        });
      }
    }
  }
  return { ...conversation, messages, pending: undefined };
}

/**
 * Shortens older tool results so long chats stay within the model's context window. `tight` cuts much harder, for the
 * second try after a model said the conversation was too long.
 */
export function compactForRequest(messages: ApiMessage[], tight = false): ApiMessage[] {
  const toolIndexes = messages.map((message, index) => (message.role === "tool" ? index : -1)).filter((index) => index >= 0);
  const keep = new Set(toolIndexes.slice(tight ? -2 : -KEEP_FULL_TOOL_RESULTS));
  const limit = tight ? 400 : 1200;
  let lastUser = -1;
  messages.forEach((message, index) => {
    if (message.role === "user") lastUser = index;
  });
  return messages.map((message, index) => {
    if (message.role === "tool" && !keep.has(index) && message.content.length > limit) {
      return { ...message, content: `${message.content.slice(0, limit)}…[older result shortened]` };
    }
    if (message.role !== "user") return message;
    // Attached documents travel with the message in full while the conversation is about them; older ones are named only.
    const documents = message.documents?.length ? documentsForModel(message.documents, index >= lastUser - 6) : "";
    // Screenshots are sent with the latest message only; earlier ones are named so the model knows they existed.
    if (message.images?.length && (index !== lastUser || !message.images.some((image) => image.data))) {
      const names = message.images.map((image) => image.name).join(", ");
      return { role: "user", content: `${message.content}${documents}\n[Screenshots shared earlier: ${names}]` };
    }
    if (documents) {
      const { documents: _attached, ...rest } = message;
      return { ...rest, content: `${message.content}${documents}` };
    }
    return message;
  });
}
