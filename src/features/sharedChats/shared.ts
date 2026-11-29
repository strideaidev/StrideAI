// Any project member can write extension data, so nothing read back is trusted: sessions must carry the owner's
// signature, turns their author's signature, and content opens only with the session key.
import { ApiMessage, ChatImage, ToolCall } from "../../assistant/chatClient";
import {
  canonical,
  Identity,
  newId,
  newSessionKey,
  open,
  publicJwk,
  seal,
  signValue,
  unwrapKey,
  verifyValue,
  wrapKey,
} from "./sharedCrypto";

export const MAX_MEMBERS = 25;
const MAX_TURN_CHARS = 400_000;
const MAX_TOOL_CHARS = 6000;

export interface Person {
  id: string;
  name: string;
  enc: JsonWebKey;
  sign: JsonWebKey;
}

export interface SharedMember {
  id: string;
  name: string;
  sign: JsonWebKey;
  wrapped: string;
}

/** The signed session document; its title is encrypted so only members can read it. */
export interface SessionDoc {
  id: string;
  sessionId: string;
  ownerId: string;
  ownerName: string;
  createdAt: number;
  version: number;
  members: SharedMember[];
  title: { iv: string; data: string };
  ended?: boolean;
  sig: string;
}

export interface TurnDoc {
  id: string;
  sessionId: string;
  author: string;
  createdAt: number;
  iv: string;
  data: string;
  sig: string;
}

/** One question and everything StrideAI did to answer it, from one member. */
export interface SharedTurn {
  turnId: string;
  author: { id: string; name: string };
  createdAt: number;
  messages: ApiMessage[];
  /** Tool calls waiting for the author's approval. */
  waiting?: string[];
  done: boolean;
}

/** What the local copy of a shared chat knows about its session. */
export interface SharedInfo {
  sessionId: string;
  ownerId: string;
  ownerName: string;
  members: { id: string; name: string }[];
  ended?: boolean;
  /** Tool calls in other members' turns that wait for their approval. */
  waiting?: string[];
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
const finite = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
export const SESSION_ID = /^[0-9a-f]{24}$/;
const USER_ID = /^[\w.:@-]{1,80}$/;

const sessionBody = (doc: Omit<SessionDoc, "sig"> & { sig?: string }) => ({
  id: doc.id,
  sessionId: doc.sessionId,
  ownerId: doc.ownerId,
  ownerName: doc.ownerName,
  createdAt: doc.createdAt,
  version: doc.version,
  members: doc.members.map((member) => ({ id: member.id, name: member.name, sign: publicJwk(member.sign), wrapped: member.wrapped })),
  title: { iv: doc.title.iv, data: doc.title.data },
  ended: doc.ended === true ? true : undefined,
});
const turnBody = (doc: Omit<TurnDoc, "sig"> & { sig?: string }) => ({
  id: doc.id,
  sessionId: doc.sessionId,
  author: doc.author,
  createdAt: doc.createdAt,
  iv: doc.iv,
  data: doc.data,
});
const titleBound = (sessionId: string) => `title|${sessionId}`;
const turnBound = (doc: Pick<TurnDoc, "sessionId" | "id" | "author">) => `turn|${doc.sessionId}|${doc.id}|${doc.author}`;

/** The shape of a session document, or undefined; the signature is checked separately. */
export function cleanSessionDoc(raw: unknown): SessionDoc | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const doc = raw as Partial<SessionDoc>;
  const sessionId = text(doc.sessionId, 40);
  if (!SESSION_ID.test(sessionId) || doc.id !== `s-${sessionId}` || !USER_ID.test(text(doc.ownerId, 80)) || !Array.isArray(doc.members))
    return undefined;
  const members = doc.members.slice(0, MAX_MEMBERS + 1).map((member) => {
    const item = (member && typeof member === "object" ? member : {}) as Partial<SharedMember>;
    const sign = publicJwk(item.sign);
    return USER_ID.test(text(item.id, 80)) && sign && text(item.wrapped, 2000)
      ? { id: text(item.id, 80), name: text(item.name, 120), sign, wrapped: text(item.wrapped, 2000) }
      : undefined;
  });
  if (members.some((member) => !member) || !members.some((member) => member!.id === doc.ownerId)) return undefined;
  const title = (doc.title && typeof doc.title === "object" ? doc.title : {}) as { iv?: unknown; data?: unknown };
  if (!text(title.iv, 40) || !text(title.data, 2000) || !text(doc.sig, 400)) return undefined;
  return {
    id: doc.id,
    sessionId,
    ownerId: text(doc.ownerId, 80),
    ownerName: text(doc.ownerName, 120),
    createdAt: finite(doc.createdAt),
    version: finite(doc.version),
    members: members as SharedMember[],
    title: { iv: text(title.iv, 40), data: text(title.data, 2000) },
    ...(doc.ended === true ? { ended: true } : {}),
    sig: text(doc.sig, 400),
  };
}

export function cleanTurnDoc(raw: unknown, sessionId: string): TurnDoc | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const doc = raw as Partial<TurnDoc>;
  if (typeof doc.id !== "string" || !/^t-[0-9a-f]{24}$/.test(doc.id) || doc.sessionId !== sessionId || !USER_ID.test(text(doc.author, 80)))
    return undefined;
  if (!text(doc.iv, 40) || !text(doc.data, MAX_TURN_CHARS * 2) || !text(doc.sig, 400)) return undefined;
  return {
    id: doc.id,
    sessionId,
    author: text(doc.author, 80),
    createdAt: finite(doc.createdAt),
    iv: text(doc.iv, 40),
    data: text(doc.data, MAX_TURN_CHARS * 2),
    sig: text(doc.sig, 400),
  };
}

export async function signSession(identity: Identity, doc: Omit<SessionDoc, "sig">): Promise<SessionDoc> {
  return { ...doc, sig: await signValue(identity.signPrivate, sessionBody(doc)) };
}

/** A new shared chat: a fresh key, wrapped for each member (the owner included), and signed by the owner. */
export async function newSession(
  identity: Identity,
  owner: { id: string; name: string },
  people: Person[],
  title: string,
): Promise<{ doc: SessionDoc; key: string }> {
  const key = newSessionKey();
  const sessionId = newId(12);
  const everyone = [
    { id: owner.id, name: owner.name, enc: identity.enc, sign: identity.sign },
    ...people.filter((person) => person.id !== owner.id),
  ].slice(0, MAX_MEMBERS + 1);
  const members = await Promise.all(
    everyone.map(async (person) => ({
      id: person.id,
      name: person.name.slice(0, 120),
      sign: publicJwk(person.sign) as JsonWebKey,
      wrapped: await wrapKey(person.enc, key),
    })),
  );
  const doc = await signSession(identity, {
    id: `s-${sessionId}`,
    sessionId,
    ownerId: owner.id,
    ownerName: owner.name.slice(0, 120),
    createdAt: Date.now(),
    version: 1,
    members,
    title: await seal(key, title.slice(0, 200), titleBound(sessionId)),
  });
  return { doc, key };
}

/** The same session with more members; the owner signs it again. */
export async function withMembers(identity: Identity, doc: SessionDoc, key: string, people: Person[]): Promise<SessionDoc> {
  const known = new Set(doc.members.map((member) => member.id));
  const added = await Promise.all(
    people
      .filter((person) => !known.has(person.id))
      .map(async (person) => ({
        id: person.id,
        name: person.name.slice(0, 120),
        sign: publicJwk(person.sign) as JsonWebKey,
        wrapped: await wrapKey(person.enc, key),
      })),
  );
  const { sig: _sig, ...rest } = doc;
  return signSession(identity, { ...rest, members: [...doc.members, ...added].slice(0, MAX_MEMBERS + 1), version: doc.version + 1 });
}

export async function endedSession(identity: Identity, doc: SessionDoc): Promise<SessionDoc> {
  const { sig: _sig, ...rest } = doc;
  return signSession(identity, { ...rest, ended: true, version: doc.version + 1 });
}

/** Whether the session document is signed by the owner key it lists, and that key is the one already trusted. */
export async function verifySession(doc: SessionDoc, ownerSign: JsonWebKey): Promise<boolean> {
  const owner = doc.members.find((member) => member.id === doc.ownerId);
  if (!owner || canonical(publicJwk(owner.sign)) !== canonical(publicJwk(ownerSign))) return false;
  return verifyValue(ownerSign, sessionBody(doc), doc.sig);
}

/** Opens a session for `me`: the owner's signature must check out with the owner's known key, and `me` must be a member. */
export async function openSession(
  doc: SessionDoc,
  ownerSign: JsonWebKey,
  me: string,
  identity: Identity,
): Promise<{ key: string; title: string } | undefined> {
  if (!(await verifySession(doc, ownerSign))) return undefined;
  const mine = doc.members.find((member) => member.id === me);
  if (!mine) return undefined;
  try {
    const key = await unwrapKey(identity.encPrivate, mine.wrapped);
    return { key, title: String(await open<string>(key, doc.title, titleBound(doc.sessionId))).slice(0, 200) };
  } catch {
    return undefined;
  }
}

function cleanImages(value: unknown): ChatImage[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const images = value
    .slice(0, 10)
    .map((image) => ({ name: text((image as ChatImage)?.name, 120), mime: text((image as ChatImage)?.mime, 40) }))
    .filter((image) => image.name);
  return images.length ? images : undefined;
}

function cleanToolCalls(value: unknown): ToolCall[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const calls = value
    .slice(0, 40)
    .map((raw) => {
      const call = (raw && typeof raw === "object" ? raw : {}) as Partial<ToolCall>;
      const fn = (call.function && typeof call.function === "object" ? call.function : {}) as Partial<ToolCall["function"]>;
      return text(call.id, 120) && /^[a-z_]{1,60}$/.test(text(fn.name, 60))
        ? {
            id: text(call.id, 120),
            type: "function" as const,
            function: { name: text(fn.name, 60), arguments: text(fn.arguments, 20_000) },
          }
        : undefined;
    })
    .filter((call): call is ToolCall => !!call);
  return calls.length ? calls : undefined;
}

/** Messages from someone else's turn, in shapes the app and the model accept. */
export function cleanMessages(value: unknown, author: { id: string; name: string }, turnId: string): ApiMessage[] {
  if (!Array.isArray(value)) return [];
  const out: ApiMessage[] = [];
  for (const raw of value.slice(0, 200)) {
    const message = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    if (message.role === "user" && !out.length) {
      const images = cleanImages(message.images);
      out.push({ role: "user", content: text(message.content, 20_000), ...(images ? { images } : {}), author, turn: turnId });
    } else if (message.role === "assistant" && out.length) {
      const calls = cleanToolCalls(message.tool_calls);
      const meta = message.meta && typeof message.meta === "object" ? (message.meta as Record<string, unknown>) : undefined;
      out.push({
        role: "assistant",
        content: typeof message.content === "string" ? text(message.content, 100_000) : null,
        ...(calls ? { tool_calls: calls } : {}),
        ...(meta
          ? { meta: { ref: text(meta.ref, 120), model: text(meta.model, 120), tier: meta.tier === "fast" ? "fast" : "smart" } as never }
          : {}),
      });
    } else if (message.role === "tool" && out.length) {
      out.push({ role: "tool", tool_call_id: text(message.tool_call_id, 120), content: text(message.content, 100_000) });
    }
  }
  return out;
}

/** Keeps a turn under the size limit by shortening the longest tool results first. */
export function fitTurn(turn: SharedTurn): SharedTurn {
  let messages = turn.messages.map((message) =>
    message.role === "user" && message.images ? { ...message, images: message.images.map(({ name, mime }) => ({ name, mime })) } : message,
  );
  const size = () => JSON.stringify(messages).length;
  for (let limit = 20_000; size() > MAX_TURN_CHARS && limit >= 500; limit = Math.floor(limit / 2)) {
    messages = messages.map((message) =>
      message.role === "tool" && message.content.length > limit
        ? { ...message, content: `${message.content.slice(0, limit)}…[shortened to share]` }
        : message,
    );
  }
  if (size() > MAX_TURN_CHARS)
    messages = messages.map((message) =>
      message.role === "tool" ? { ...message, content: message.content.slice(0, MAX_TOOL_CHARS) } : message,
    );
  return { ...turn, messages };
}

export async function sealTurn(identity: Identity, sessionId: string, key: string, turn: SharedTurn): Promise<TurnDoc> {
  const fitted = fitTurn(turn);
  const base = { id: `t-${turn.turnId}`, sessionId, author: turn.author.id, createdAt: turn.createdAt };
  const sealed = await seal(key, fitted, turnBound(base));
  const body = { ...base, ...sealed };
  return { ...body, sig: await signValue(identity.signPrivate, turnBody(body)) };
}

/** A member's turn, when it carries that member's valid signature and opens with the session key. */
export async function openTurn(doc: TurnDoc, session: SessionDoc, key: string): Promise<SharedTurn | undefined> {
  const member = session.members.find((item) => item.id === doc.author);
  if (!member || !(await verifyValue(member.sign, turnBody(doc), doc.sig))) return undefined;
  try {
    const turn = await open<Partial<SharedTurn>>(key, doc, turnBound(doc));
    const turnId = doc.id.slice(2);
    if (turn.turnId !== turnId) return undefined;
    const author = { id: member.id, name: member.name };
    const messages = cleanMessages(turn.messages, author, turnId);
    if (!messages.length) return undefined;
    const waiting = Array.isArray(turn.waiting)
      ? turn.waiting
          .slice(0, 40)
          .map((id) => text(id, 120))
          .filter(Boolean)
      : undefined;
    return { turnId, author, createdAt: doc.createdAt, messages, ...(waiting?.length ? { waiting } : {}), done: turn.done === true };
  } catch {
    return undefined;
  }
}

/** All turns as one conversation, oldest first. */
export function mergeTurns(turns: SharedTurn[]): ApiMessage[] {
  return [...turns].sort((a, b) => a.createdAt - b.createdAt || a.turnId.localeCompare(b.turnId)).flatMap((turn) => turn.messages);
}

/** The turns `me` wrote in a local conversation: each starts at one of their questions and runs to the next question. */
export function myTurns(messages: ApiMessage[], me: { id: string; name: string }, waiting: string[] = []): SharedTurn[] {
  const turns: SharedTurn[] = [];
  let current: SharedTurn | undefined;
  for (const message of messages) {
    if (message.role === "user") {
      current =
        message.author?.id === me.id && message.turn
          ? { turnId: message.turn, author: me, createdAt: message.at || 0, messages: [message], done: true }
          : undefined;
      if (current) turns.push(current);
    } else if (current && message.role !== "system") {
      current.messages.push(message);
    }
  }
  const last = turns[turns.length - 1];
  if (last && waiting.length) last.waiting = waiting;
  return turns;
}

/** The question as the model sees it in a shared chat: who asked, so answers can address the right person. */
export function forModel(messages: ApiMessage[]): ApiMessage[] {
  return messages.map((message) =>
    message.role === "user" && message.author ? { ...message, content: `${message.author.name}: ${message.content}` } : message,
  );
}
