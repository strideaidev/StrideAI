// Private keys and the keys each person has seen (pins) stay in that person's own extension data.
import { extensionData, isMissingDocument } from "../../platform/extensionData";
import {
  cleanSessionDoc,
  cleanTurnDoc,
  endedSession,
  newSession,
  openSession,
  openTurn,
  Person,
  sealTurn,
  SessionDoc,
  SharedTurn,
  TurnDoc,
  verifySession,
  withMembers,
} from "./shared";
import { fingerprint, Identity, newIdentity, publicJwk } from "./sharedCrypto";

const directory = (projectId: string) => `strideai-shared-${projectId}`;
const chatCollection = (sessionId: string) => `strideai-chat-${sessionId}`;
const PRIVATE_COLLECTION = "strideai-identity";
const SHARED = { scopeType: "Default" };
const PRIVATE = { scopeType: "User" };

async function readDoc<T>(collection: string, id: string, scope: { scopeType: string }): Promise<T | undefined> {
  try {
    return (await (await extensionData()).getDocument(collection, id, scope)) as T;
  } catch {
    return undefined;
  }
}

/** Like readDoc, but only "not saved yet" counts as missing; any other failure (timeout, server error) is thrown. */
async function readDocOrThrow<T>(collection: string, id: string, scope: { scopeType: string }): Promise<T | undefined> {
  try {
    return ((await (await extensionData()).getDocument(collection, id, scope)) as T) ?? undefined;
  } catch (error) {
    if (isMissingDocument(error)) return undefined;
    throw error;
  }
}

async function writeDoc<T extends { id: string }>(collection: string, doc: T, scope: { scopeType: string }): Promise<void> {
  await (await extensionData()).setDocument(collection, { ...doc, __etag: -1 }, scope);
}

function cleanIdentity(raw: unknown): Identity | undefined {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<Identity>;
  const enc = publicJwk(value.enc);
  const sign = publicJwk(value.sign);
  if (!enc || !sign || !value.encPrivate || !value.signPrivate) return undefined;
  return { enc, sign, encPrivate: value.encPrivate, signPrivate: value.signPrivate };
}

const KEYS_UNREADABLE = "Your saved sharing keys can't be read, so they weren't replaced. Check setup in Settings shows more.";
const KEYS_NOT_KEPT = "Azure DevOps didn't keep your sharing keys in your private extension data, so sharing can't start.";

let identityPromise: Promise<Identity> | undefined;

/** This person's keys: created once, kept in their private data, and published (and repaired when replaced) in the project's directory. */
export function ensureIdentity(projectId: string, user: { id: string; name: string }): Promise<Identity> {
  if (!identityPromise) {
    identityPromise = (async () => {
      // A failed read must not look like "no keys yet": new keys would replace the old ones, chats already shared with
      // this person could no longer be opened, and everyone who pinned the old key would stop seeing their chats.
      const stored = await readDocOrThrow(PRIVATE_COLLECTION, "identity", PRIVATE);
      let identity = cleanIdentity(stored);
      if (!identity) {
        if (stored) throw new Error(KEYS_UNREADABLE);
        identity = await newIdentity();
        await writeDoc(PRIVATE_COLLECTION, { id: "identity", ...identity }, PRIVATE);
        // Keys that Azure DevOps doesn't keep would be replaced on every visit, so check they were really saved.
        const saved = cleanIdentity(await readDocOrThrow(PRIVATE_COLLECTION, "identity", PRIVATE));
        if (!saved || (await fingerprint(saved)) !== (await fingerprint(identity))) throw new Error(KEYS_NOT_KEPT);
      }
      const published = cleanPerson(await readDoc(directory(projectId), `key-${user.id}`, SHARED));
      if (!published || published.name !== user.name || (await fingerprint(published)) !== (await fingerprint(identity))) {
        await writeDoc(
          directory(projectId),
          { id: `key-${user.id}`, userId: user.id, name: user.name, enc: identity.enc, sign: identity.sign },
          SHARED,
        );
      }
      return identity;
    })();
    identityPromise.catch(() => {
      identityPromise = undefined;
    });
  }
  return identityPromise;
}

function cleanPerson(raw: unknown): Person | undefined {
  const value = (raw && typeof raw === "object" ? raw : {}) as {
    id?: unknown;
    userId?: unknown;
    name?: unknown;
    enc?: unknown;
    sign?: unknown;
  };
  const id = typeof value.userId === "string" ? value.userId : "";
  const enc = publicJwk(value.enc);
  const sign = publicJwk(value.sign);
  if (!/^[\w.:@-]{1,80}$/.test(id) || value.id !== `key-${id}` || !enc || enc.kty !== "RSA" || !sign || sign.kty !== "EC") return undefined;
  return { id, name: typeof value.name === "string" ? value.name.slice(0, 120) : id, enc, sign };
}

/** Whose keys this person has seen before; a changed key may mean someone replaced it. */
async function readPins(projectId: string): Promise<Record<string, string>> {
  const doc = await readDoc<{ pins?: Record<string, unknown> }>(PRIVATE_COLLECTION, `pins-${projectId}`, PRIVATE);
  return Object.fromEntries(Object.entries(doc?.pins || {}).filter(([, value]) => typeof value === "string")) as Record<string, string>;
}

export interface Contact extends Person {
  /** The key differs from the one seen before: don't share until they open StrideAI again. */
  changed: boolean;
}

/** Everyone in the project who has opened StrideAI, with keys checked against the ones seen before. New keys are remembered. */
export async function listContacts(projectId: string, me: string): Promise<Contact[]> {
  const docs = (await (await extensionData()).getDocuments(directory(projectId), SHARED).catch(() => [])) as unknown[];
  const people = docs.map(cleanPerson).filter((person): person is Person => !!person && person.id !== me);
  const pins = await readPins(projectId);
  const next = { ...pins };
  const contacts = await Promise.all(
    people.map(async (person) => {
      const print = await fingerprint(person);
      if (!pins[person.id]) next[person.id] = print;
      return { ...person, changed: !!pins[person.id] && pins[person.id] !== print };
    }),
  );
  if (Object.keys(next).length !== Object.keys(pins).length)
    await writeDoc(PRIVATE_COLLECTION, { id: `pins-${projectId}`, pins: next }, PRIVATE).catch(() => undefined);
  return contacts.sort((a, b) => a.name.localeCompare(b.name));
}

export interface OpenSession {
  doc: SessionDoc;
  key: string;
  title: string;
}

const openSessions = new Map<string, OpenSession>();

export async function createSharedSession(
  projectId: string,
  identity: Identity,
  owner: { id: string; name: string },
  people: Contact[],
  title: string,
): Promise<OpenSession> {
  if (people.some((person) => person.changed))
    throw new Error("Someone's key changed since you last saw it. Trust their new key first, only if you know they set StrideAI up again.");
  const { doc, key } = await newSession(identity, owner, people, title);
  await writeDoc(directory(projectId), doc, SHARED);
  const session = { doc, key, title };
  openSessions.set(doc.sessionId, session);
  return session;
}

export async function addPeople(projectId: string, identity: Identity, session: OpenSession, people: Contact[]): Promise<OpenSession> {
  if (people.some((person) => person.changed))
    throw new Error("Someone's key changed since you last saw it. Trust their new key first, only if you know they set StrideAI up again.");
  const doc = await withMembers(identity, session.doc, session.key, people);
  await writeDoc(directory(projectId), doc, SHARED);
  const next = { ...session, doc };
  openSessions.set(doc.sessionId, next);
  return next;
}

/**
 * Accepts someone's current published key after this person decides to trust it (for example, they set StrideAI up again):
 * the pin is replaced, so sharing with them works again and their chats are no longer hidden.
 */
export async function trustKey(projectId: string, personId: string): Promise<void> {
  const person = cleanPerson(await readDocOrThrow(directory(projectId), `key-${personId}`, SHARED));
  if (!person) throw new Error("Their key couldn't be found. Ask them to open StrideAI in this project.");
  const pins = await readPins(projectId);
  await writeDoc(PRIVATE_COLLECTION, { id: `pins-${projectId}`, pins: { ...pins, [personId]: await fingerprint(person) } }, PRIVATE);
}

/** Shared chats `me` belongs to, each checked against its owner's known key. */
export async function listMySessions(projectId: string, me: string, identity: Identity): Promise<OpenSession[]> {
  return (await listMySessionsAndChangedKeys(projectId, me, identity)).sessions;
}

/** Like listMySessions, plus the people whose chats are hidden because their key changed since this person saw it. */
export async function listMySessionsAndChangedKeys(
  projectId: string,
  me: string,
  identity: Identity,
): Promise<{ sessions: OpenSession[]; changed: { id: string; name: string }[] }> {
  const docs = (await (await extensionData()).getDocuments(directory(projectId), SHARED).catch(() => [])) as unknown[];
  const owners = new Map(
    docs
      .map(cleanPerson)
      .filter((person): person is Person => !!person)
      .map((person) => [person.id, person]),
  );
  const pins = await readPins(projectId);
  const sessions: OpenSession[] = [];
  const changed = new Map<string, { id: string; name: string }>();
  for (const raw of docs) {
    const doc = cleanSessionDoc(raw);
    if (!doc || !doc.members.some((member) => member.id === me)) continue;
    const ownerKey = doc.ownerId === me ? { enc: identity.enc, sign: identity.sign } : owners.get(doc.ownerId);
    if (!ownerKey) continue;
    if (pins[doc.ownerId] && doc.ownerId !== me && pins[doc.ownerId] !== (await fingerprint(ownerKey))) {
      if (!doc.ended) changed.set(doc.ownerId, { id: doc.ownerId, name: owners.get(doc.ownerId)?.name || doc.ownerName });
      continue;
    }
    const opened = await openSession(doc, ownerKey.sign, me, identity);
    if (!opened) continue;
    const session = { doc, key: opened.key, title: opened.title };
    openSessions.set(doc.sessionId, session);
    sessions.push(session);
  }
  return { sessions, changed: [...changed.values()] };
}

export function knownSession(sessionId: string): OpenSession | undefined {
  return openSessions.get(sessionId);
}

const heads = new Map<string, number>();

/** Saves one turn and marks the session as changed, so members fetch it on their next check. */
export async function publishTurn(identity: Identity, session: OpenSession, turn: SharedTurn): Promise<void> {
  if (session.doc.ended) return;
  const doc: TurnDoc = await sealTurn(identity, session.doc.sessionId, session.key, turn);
  await writeDoc(chatCollection(session.doc.sessionId), doc, SHARED);
  await writeDoc(chatCollection(session.doc.sessionId), { id: "head", version: Date.now() }, SHARED).catch(() => undefined);
}

/** The session's turns and latest signed state when something changed since the last call, otherwise undefined. */
export async function loadTurns(
  projectId: string,
  session: OpenSession,
  force = false,
): Promise<{ turns: SharedTurn[]; session: OpenSession } | undefined> {
  const sessionId = session.doc.sessionId;
  const head = await readDoc<{ version?: unknown }>(chatCollection(sessionId), "head", SHARED);
  const version = typeof head?.version === "number" ? head.version : 0;
  // A newer session document counts only when the already trusted owner signed it: new members, or the owner ended it.
  const ownerSign = session.doc.members.find((member) => member.id === session.doc.ownerId)?.sign;
  const latest = cleanSessionDoc(await readDoc(directory(projectId), session.doc.id, SHARED));
  let current = session;
  if (
    ownerSign &&
    latest &&
    latest.version > session.doc.version &&
    latest.ownerId === session.doc.ownerId &&
    (await verifySession(latest, ownerSign))
  ) {
    current = { ...session, doc: latest };
    openSessions.set(sessionId, current);
  }
  if (!force && heads.get(sessionId) === version && current === session) return undefined;
  heads.set(sessionId, version);
  const docs = current.doc.ended
    ? []
    : ((await (await extensionData()).getDocuments(chatCollection(sessionId), SHARED).catch(() => [])) as unknown[]);
  const turns = (
    await Promise.all(
      docs
        .map((raw) => cleanTurnDoc(raw, sessionId))
        .filter((doc): doc is TurnDoc => !!doc)
        .map((doc) => openTurn(doc, current.doc, current.key)),
    )
  ).filter((turn): turn is SharedTurn => !!turn);
  return { turns, session: current };
}

/** Ends the shared chat for everyone: a signed tombstone stays so members know it ended, and every turn is deleted. */
export async function endSession(projectId: string, identity: Identity, session: OpenSession): Promise<void> {
  const doc = await endedSession(identity, session.doc);
  await writeDoc(directory(projectId), doc, SHARED);
  openSessions.set(doc.sessionId, { ...session, doc });
  const data = await extensionData();
  const docs = (await data.getDocuments(chatCollection(doc.sessionId), SHARED).catch(() => [])) as { id?: string }[];
  await Promise.all(
    docs
      .filter((item) => typeof item.id === "string")
      .map((item) => data.deleteDocument(chatCollection(doc.sessionId), item.id as string, SHARED).catch(() => undefined)),
  );
}

export interface SharedStatus {
  /** This person's keys: saved and published, saved but not (or differently) published, or not made yet. */
  keys: "ready" | "unpublished" | "none";
  /** Other people in the project who opened StrideAI and can be picked when sharing. */
  people: number;
  /** Shared chats that list this person as a member. */
  chats: number;
  /** Of those, chats hidden because the sharer's key differs from the one this person saw before. */
  keyChanged: number;
}

/** A read-only look at shared chats for Check setup: never creates keys or remembers new ones. */
export async function sharedStatus(projectId: string, me: string): Promise<SharedStatus> {
  const identity = cleanIdentity(await readDocOrThrow(PRIVATE_COLLECTION, "identity", PRIVATE));
  const docs = (await (await extensionData()).getDocuments(directory(projectId), SHARED).catch((error: unknown) => {
    if (isMissingDocument(error)) return [];
    throw error;
  })) as unknown[];
  const people = docs.map(cleanPerson).filter((person): person is Person => !!person);
  const mine = people.find((person) => person.id === me);
  const keys = !identity ? "none" : mine && (await fingerprint(mine)) === (await fingerprint(identity)) ? "ready" : "unpublished";
  const pins = await readPins(projectId).catch(() => ({}) as Record<string, string>);
  const owners = new Map(people.map((person) => [person.id, person]));
  let chats = 0;
  let keyChanged = 0;
  for (const raw of docs) {
    const doc = cleanSessionDoc(raw);
    if (!doc || doc.ended || doc.ownerId === me || !doc.members.some((member) => member.id === me)) continue;
    chats++;
    const owner = owners.get(doc.ownerId);
    if (owner && pins[doc.ownerId] && pins[doc.ownerId] !== (await fingerprint(owner))) keyChanged++;
  }
  return { keys, people: people.filter((person) => person.id !== me).length, chats, keyChanged };
}
