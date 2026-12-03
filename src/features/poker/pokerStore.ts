import { extensionData } from "../../platform/extensionData";
import { cleanSession, cleanVote, openVote, PokerSession, RevealedVote, sealVote, SealedVote, voteId } from "./poker";
import { t } from "../../i18n";

const collection = (projectId: string) => `strideai-poker-${projectId}`;
/** Private keys live in each facilitator's own extension data, which nobody else can read. */
const KEYS = "strideai-poker-keys";

const SHARED = { scopeType: "Default" };

/** Sent on the page after a session changes, so the invites above the chat update at once. */
export const POKER_CHANGED = "strideai-poker-changed";
const PRIVATE = { scopeType: "User" };

export async function loadPoker(projectId: string): Promise<{ sessions: PokerSession[]; votes: SealedVote[] }> {
  const docs = (await (await extensionData()).getDocuments(collection(projectId), SHARED).catch(() => [])) as unknown[];
  return {
    sessions: docs.map(cleanSession).filter((item): item is PokerSession => !!item),
    votes: docs.map(cleanVote).filter((item): item is SealedVote => !!item),
  };
}

export async function createSession(projectId: string, session: PokerSession, privateKey: JsonWebKey): Promise<PokerSession> {
  const data = await extensionData();
  await data.setDocument(KEYS, { id: session.id, privateKey }, PRIVATE);
  return cleanSession(await data.createDocument(collection(projectId), session, SHARED)) || session;
}

/** Applies a change to the latest version of the session, trying again once when someone saved it at the same time. */
export async function changeSession(
  projectId: string,
  sessionId: string,
  apply: (session: PokerSession) => PokerSession,
): Promise<PokerSession> {
  const data = await extensionData();
  for (let attempt = 0; ; attempt++) {
    const session = (await loadPoker(projectId)).sessions.find((item) => item.id === sessionId);
    if (!session) throw new Error(t("pokerGone"));
    try {
      const saved = cleanSession(await data.updateDocument(collection(projectId), apply(session), SHARED)) || session;
      globalThis.dispatchEvent?.(new Event(POKER_CHANGED));
      return saved;
    } catch (error) {
      if (attempt >= 1) throw error;
    }
  }
}

/** Saves the person's own sealed vote for the item and round they see; voting again replaces it. */
export async function castVote(
  projectId: string,
  sessionId: string,
  target: { itemKey: string; round: number },
  user: { id: string; name: string },
  vote: { value: string; note?: string },
): Promise<void> {
  const session = (await loadPoker(projectId)).sessions.find((item) => item.id === sessionId);
  if (!session) throw new Error(t("pokerGone"));
  const item = session.items[session.current];
  if (session.closed || item.key !== target.itemKey || item.round !== target.round || item.revealed?.round === item.round)
    throw new Error(t("pokerMoved"));
  const doc: SealedVote = {
    id: voteId(session.id, item.key, item.round, user.id),
    type: "vote",
    sessionId: session.id,
    itemKey: item.key,
    round: item.round,
    userId: user.id,
    name: user.name,
    sealed: await sealVote(session.publicKey, vote),
    at: new Date().toISOString(),
  };
  await (await extensionData()).setDocument(collection(projectId), doc, SHARED);
}

/** Opens the current item's votes with the facilitator's private key and shows them to everyone. */
export async function revealVotes(projectId: string, sessionId: string): Promise<PokerSession> {
  const data = await extensionData();
  const key = (await data.getDocument(KEYS, sessionId, PRIVATE).catch(() => undefined)) as { privateKey?: JsonWebKey } | undefined;
  if (!key?.privateKey) throw new Error(t("pokerOnlyFacilitator"));
  const { sessions, votes } = await loadPoker(projectId);
  const session = sessions.find((item) => item.id === sessionId);
  if (!session) throw new Error(t("pokerGone"));
  const item = session.items[session.current];
  const current = votes.filter((vote) => vote.sessionId === sessionId && vote.itemKey === item.key && vote.round === item.round);
  const opened: RevealedVote[] = [];
  for (const vote of current) {
    try {
      opened.push({ userId: vote.userId, name: vote.name, ...(await openVote(key.privateKey, vote.sealed)) });
    } catch {
      // A vote sealed for another session can't be opened and is left out.
    }
  }
  return changeSession(projectId, sessionId, (latest) => ({
    ...latest,
    items: latest.items.map((entry, index) =>
      index === latest.current ? { ...entry, revealed: { round: entry.round, votes: opened } } : entry,
    ),
  }));
}

/** Removes votes, for example from an earlier round or a closed session. */
export async function deleteVotes(projectId: string, ids: string[]): Promise<void> {
  const data = await extensionData();
  await Promise.all(ids.map((id) => data.deleteDocument(collection(projectId), id, SHARED).catch(() => undefined)));
}

const DISMISSED = "strideai-poker-dismissed-";

/** Invites this person closed in this project, kept in this browser. */
export function dismissedInvites(projectId: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(DISMISSED + projectId) || "[]") as unknown;
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Adds the invite to the closed ones; `shown` keeps the page's own list when storage can't be read. */
export function dismissInvite(projectId: string, sessionId: string, shown: readonly string[] = []): string[] {
  const known = new Set([...dismissedInvites(projectId), ...shown]);
  known.delete(sessionId);
  const next = [...known, sessionId].slice(-50);
  try {
    localStorage.setItem(DISMISSED + projectId, JSON.stringify(next));
  } catch {
    // Without storage the invite comes back next time.
  }
  return next;
}

export async function closeSession(projectId: string, sessionId: string): Promise<void> {
  const { votes } = await loadPoker(projectId);
  await changeSession(projectId, sessionId, (session) => ({ ...session, closed: true }));
  await deleteVotes(
    projectId,
    votes.filter((vote) => vote.sessionId === sessionId).map((vote) => vote.id),
  );
  await (await extensionData()).deleteDocument(KEYS, sessionId, PRIVATE).catch(() => undefined);
}
