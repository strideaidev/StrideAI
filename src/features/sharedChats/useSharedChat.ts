import * as React from "react";
import { Conversation, chatSpace, loadConversations, saveConversation } from "../../assistant/conversations";
import { EMBEDDED } from "../../platform/host";
import { AdoProject } from "../../platform/ado";
import { t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { mergeTurns, myTurns, SessionDoc, SharedInfo } from "./shared";
import { encryptionAvailable, Identity, newId as newSharedId } from "./sharedCrypto";
import {
  addPeople,
  Contact,
  createSharedSession,
  endSession,
  ensureIdentity,
  knownSession,
  listMySessionsAndChangedKeys,
  loadTurns,
  OpenSession,
  publishTurn,
  trustKey,
} from "./sharedStore";

type Commit = (conversation: Conversation) => Conversation;

export interface SharedChatInput {
  project?: AdoProject;
  userId: string;
  userName: string;
  active?: Conversation;
  /** The chat the agent is answering right now; it isn't synced or published mid-answer. */
  runningRef: React.RefObject<string | undefined>;
  setConversations: (conversations: Conversation[]) => void;
  setError: (message: string) => void;
}

const sharedInfoOf = (doc: SessionDoc, waiting?: string[]): SharedInfo => ({
  sessionId: doc.sessionId,
  ownerId: doc.ownerId,
  ownerName: doc.ownerName,
  members: doc.members.map(({ id, name }) => ({ id, name })),
  ...(doc.ended ? { ended: true } : {}),
  ...(waiting?.length ? { waiting } : {}),
});
const leftKey = (projectId: string) => `strideai:shared-left:${chatSpace(projectId)}`;
/** Shared chats this person left or removed, so they aren't added back. */
function leftSessions(projectId: string): Set<string> {
  try {
    const list = JSON.parse(localStorage.getItem(leftKey(projectId)) || "[]") as unknown;
    return new Set(Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}
function rememberLeft(projectId: string, sessionId: string): void {
  localStorage.setItem(leftKey(projectId), JSON.stringify([...leftSessions(projectId), sessionId].slice(-200)));
}

export function useSharedChat({ project, userId, userName, active, runningRef, setConversations, setError }: SharedChatInput) {
  const [identity, setIdentity] = React.useState<Identity>();
  /** Why this person's keys couldn't be made, for example a page opened over http://, so Share can say so instead of vanishing. */
  const [identityError, setIdentityError] = React.useState("");
  const shareProblem = encryptionAvailable() ? identityError : t("shareNeedsHttps");
  const [shareMode, setShareMode] = React.useState<"share" | "add">();
  const [sharing, setSharing] = React.useState(false);
  const [sharedNotices, setSharedNotices] = React.useState<{ id: string; title: string; from: string }[]>([]);
  /** People whose chats with this person are hidden because their key changed; dismissed ones stay quiet on this page. */
  const [changedKeys, setChangedKeys] = React.useState<{ id: string; name: string }[]>([]);
  const dismissedKeysRef = React.useRef(new Set<string>());
  const [recheck, setRecheck] = React.useState(0);
  /** What was last published for each of this person's turns in shared chats, so unchanged turns aren't sent again. */
  const publishedRef = React.useRef(new Map<string, string>());
  /** Shared chats with changes not yet published; their remote copy isn't merged in until it is. */
  const unpublishedRef = React.useRef(new Set<string>());
  const publishTimerRef = React.useRef<number | undefined>(undefined);

  // Keys for shared chats: created once per person and published so others can share chats with them.
  React.useEffect(() => {
    if (!project || !userId || !userName || !encryptionAvailable()) return;
    void ensureIdentity(project.id, { id: userId, name: userName })
      .then((made) => {
        setIdentity(made);
        setIdentityError("");
      })
      .catch((reason: unknown) => setIdentityError(t("sharedFailed", { error: errorText(reason) })));
  }, [project, userId, userName]);

  // Chats others shared with this person appear in the sidebar, with a notice.
  React.useEffect(() => {
    if (!project || !identity || EMBEDDED) return undefined;
    let stopped = false;
    const check = async () => {
      const { sessions, changed } = await listMySessionsAndChangedKeys(project.id, userId, identity).catch(() => ({
        sessions: [] as OpenSession[],
        changed: [] as { id: string; name: string }[],
      }));
      if (stopped) return;
      const shown = changed.filter((person) => !dismissedKeysRef.current.has(person.id));
      setChangedKeys((current) => (JSON.stringify(current) === JSON.stringify(shown) ? current : shown));
      const left = leftSessions(project.id);
      const fresh: { id: string; title: string; from: string }[] = [];
      for (const session of sessions) {
        if (loadConversations(project.id).some((conversation) => conversation.shared?.sessionId === session.doc.sessionId)) continue;
        if (left.has(session.doc.sessionId) || session.doc.ended || session.doc.ownerId === userId) continue;
        const id = `shared-${session.doc.sessionId}`;
        saveConversation(project.id, {
          id,
          title: session.title,
          updatedAt: session.doc.createdAt,
          messages: [],
          shared: sharedInfoOf(session.doc),
        });
        fresh.push({ id, title: session.title, from: session.doc.ownerName });
      }
      if (!fresh.length) return;
      setConversations(loadConversations(project.id));
      setSharedNotices((current) => [...current, ...fresh.filter((item) => !current.some((notice) => notice.id === item.id))]);
    };
    void check();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, 30000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [project, identity, userId, setConversations, recheck]);

  // The open shared chat follows what everyone asks, every few seconds while the page is visible.
  const activeSessionId = active?.shared?.sessionId;
  const activeConversationId = active?.id;
  React.useEffect(() => {
    if (!project || !identity || !activeSessionId || !activeConversationId) return undefined;
    let stopped = false;
    let force = true;
    const busy = () => runningRef.current === activeConversationId || unpublishedRef.current.has(activeConversationId);
    const sync = async () => {
      if (!force && document.visibilityState !== "visible") return;
      const session = knownSession(activeSessionId);
      if (!session || busy()) return;
      const result = await loadTurns(project.id, session, force).catch(() => undefined);
      force = false;
      if (stopped || !result || busy()) return;
      const local = loadConversations(project.id).find((conversation) => conversation.id === activeConversationId);
      if (!local?.shared) return;
      const ended = !!result.session.doc.ended;
      const waiting = result.turns.filter((turn) => turn.author.id !== userId).flatMap((turn) => turn.waiting || []);
      const messages = ended ? local.messages : mergeTurns(result.turns);
      const pending = local.pending?.filter((action) =>
        messages.some((message) => message.role === "assistant" && message.tool_calls?.some((call) => call.id === action.toolCallId)),
      );
      const shared = ended && local.shared.ownerId === userId ? undefined : sharedInfoOf(result.session.doc, waiting);
      if (JSON.stringify(messages) === JSON.stringify(local.messages) && JSON.stringify(shared) === JSON.stringify(local.shared)) return;
      const updatedAt = result.turns.reduce((latest, turn) => Math.max(latest, turn.createdAt), local.updatedAt);
      setConversations(
        saveConversation(project.id, { ...local, messages, pending: pending?.length ? pending : undefined, shared, updatedAt }),
      );
    };
    void sync();
    const timer = window.setInterval(() => void sync(), 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [project, identity, activeSessionId, activeConversationId, userId, runningRef, setConversations]);

  /** Publishes this person's changed turns of a shared chat; others' turns are never sent from here. */
  const publishShared = async (conversationId: string) => {
    const conversation = project ? loadConversations(project.id).find((item) => item.id === conversationId) : undefined;
    const session = conversation?.shared && !conversation.shared.ended ? knownSession(conversation.shared.sessionId) : undefined;
    if (!conversation || !session || !identity) {
      unpublishedRef.current.delete(conversationId);
      return;
    }
    const turns = myTurns(
      conversation.messages,
      { id: userId, name: userName },
      (conversation.pending || []).map((action) => action.toolCallId),
    );
    for (const [index, turn] of turns.entries()) {
      const shared = { ...turn, done: !(runningRef.current === conversationId && index === turns.length - 1) };
      const hash = JSON.stringify(shared);
      if (publishedRef.current.get(turn.turnId) === hash) continue;
      await publishTurn(identity, session, shared);
      publishedRef.current.set(turn.turnId, hash);
    }
    unpublishedRef.current.delete(conversationId);
  };
  const schedulePublish = (conversationId: string) => {
    unpublishedRef.current.add(conversationId);
    window.clearTimeout(publishTimerRef.current);
    publishTimerRef.current = window.setTimeout(() => {
      void publishShared(conversationId).catch(() => unpublishedRef.current.delete(conversationId));
    }, 700);
  };

  /** Removing a shared chat: the owner's removal ends it for everyone; a member only removes their own copy. */
  const leaveShared = (shared: SharedInfo) => {
    if (!project) return;
    rememberLeft(project.id, shared.sessionId);
    const session = knownSession(shared.sessionId);
    if (shared.ownerId === userId && !shared.ended && session && identity)
      void endSession(project.id, identity, session).catch(() => undefined);
  };

  const shareChat = async (people: Contact[], commit: Commit) => {
    if (!project || !identity || !active) return;
    setSharing(true);
    try {
      const me = { id: userId, name: userName };
      if (active.shared) {
        const session = knownSession(active.shared.sessionId);
        if (!session) throw new Error(t("sharedEndedPlaceholder"));
        const next = await addPeople(project.id, identity, session, people);
        commit({ ...active, shared: sharedInfoOf(next.doc, active.shared.waiting) });
      } else {
        const session = await createSharedSession(project.id, identity, me, people, active.title);
        const start = Date.now() - active.messages.length;
        const messages = active.messages.map((message, index) =>
          message.role === "user" && !message.author ? { ...message, author: me, turn: newSharedId(12), at: start + index } : message,
        );
        // The chat so far is published before it's marked shared, so the first sync never sees it empty.
        for (const turn of myTurns(
          messages,
          me,
          (active.pending || []).map((action) => action.toolCallId),
        )) {
          await publishTurn(identity, session, turn);
          publishedRef.current.set(turn.turnId, JSON.stringify(turn));
        }
        commit({ ...active, messages, shared: sharedInfoOf(session.doc) });
      }
      setShareMode(undefined);
    } catch (reason) {
      setError(t("sharedFailed", { error: errorText(reason) }));
    } finally {
      setSharing(false);
    }
  };

  /** This person trusts someone's new key: their hidden chats come back on the next check. */
  const trustChangedKey = async (personId: string) => {
    if (!project) return;
    try {
      await trustKey(project.id, personId);
      setChangedKeys((current) => current.filter((person) => person.id !== personId));
      setRecheck((count) => count + 1);
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  const dismissChangedKey = (personId: string) => {
    dismissedKeysRef.current.add(personId);
    setChangedKeys((current) => current.filter((person) => person.id !== personId));
  };

  const endSharedChat = async (commit: Commit) => {
    if (!project || !identity || !active?.shared) return;
    try {
      const session = knownSession(active.shared.sessionId);
      if (session) await endSession(project.id, identity, session);
      commit({ ...active, shared: undefined });
    } catch (reason) {
      setError(errorText(reason));
    }
  };

  return {
    identity,
    shareProblem,
    shareMode,
    setShareMode,
    sharing,
    sharedNotices,
    setSharedNotices,
    changedKeys,
    trustChangedKey,
    dismissChangedKey,
    schedulePublish,
    shareChat,
    endSharedChat,
    leaveShared,
  };
}
