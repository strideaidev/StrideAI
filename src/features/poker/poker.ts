// Votes are encrypted with the facilitator's public key until Reveal.
import { fromBase64, toBase64 } from "../../lib/base64";

export const DECKS = {
  fibonacci: ["0", "1", "2", "3", "5", "8", "13", "21", "?"],
  tshirt: ["XS", "S", "M", "L", "XL", "?"],
  powers: ["0", "1", "2", "4", "8", "16", "32", "?"],
  confidence: ["1", "2", "3", "4", "5"],
} as const;
export type DeckName = keyof typeof DECKS;
export const DECK_NAMES = Object.keys(DECKS) as DeckName[];

export interface Reference {
  id: number;
  title: string;
  value: string;
}

export interface RevealedVote {
  userId: string;
  name: string;
  value: string;
  note?: string;
}

export interface PokerItem {
  key: string;
  workItemId?: number;
  title: string;
  type?: string;
  /** The estimate before the session. */
  current?: string;
  readiness: string[];
  references: Reference[];
  round: number;
  revealed?: { round: number; votes: RevealedVote[] };
  agreed?: string;
}

export interface PokerSession {
  id: string;
  type: "session";
  kind: "poker" | "confidence";
  title: string;
  team?: string;
  deck: DeckName;
  field?: string;
  fieldName?: string;
  facilitator: { id: string; name: string };
  publicKey: JsonWebKey;
  createdAt: string;
  closed?: boolean;
  current: number;
  items: PokerItem[];
  __etag?: number;
}

export interface SealedVote {
  id: string;
  type: "vote";
  sessionId: string;
  itemKey: string;
  round: number;
  userId: string;
  name: string;
  sealed: string;
  at: string;
}

const ALGORITHM = { name: "RSA-OAEP", hash: "SHA-256" };
const MAX_PLAIN = 190;

export const INSECURE_PAGE =
  "Sealed votes need encryption, which browsers allow only when Azure DevOps is opened with https://. Ask your administrator to turn on HTTPS for Azure DevOps Server.";

/** Browsers offer encryption only on https:// pages, and Azure DevOps Server can be opened over http://. */
export function encryptionAvailable(): boolean {
  return !!globalThis.crypto?.subtle;
}

function subtle(): SubtleCrypto {
  if (!encryptionAvailable()) throw new Error(INSECURE_PAGE);
  return globalThis.crypto.subtle;
}

export async function newKeys(): Promise<{ publicKey: JsonWebKey; privateKey: JsonWebKey }> {
  const pair = await subtle().generateKey({ ...ALGORITHM, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, [
    "encrypt",
    "decrypt",
  ]);
  return { publicKey: await subtle().exportKey("jwk", pair.publicKey), privateKey: await subtle().exportKey("jwk", pair.privateKey) };
}

/** The vote as JSON, with the note shortened so it fits in one RSA block. */
export function votePayload(vote: { value: string; note?: string }): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  let note = (vote.note || "").replace(/\s+/g, " ").trim().slice(0, 140);
  let bytes = encoder.encode(JSON.stringify(note ? { value: vote.value, note } : { value: vote.value }));
  while (bytes.length > MAX_PLAIN && note) {
    note = note.slice(0, -4);
    bytes = encoder.encode(JSON.stringify(note ? { value: vote.value, note } : { value: vote.value }));
  }
  return bytes;
}

export async function sealVote(publicKey: JsonWebKey, vote: { value: string; note?: string }): Promise<string> {
  const key = await subtle().importKey("jwk", publicKey, ALGORITHM, false, ["encrypt"]);
  return toBase64(new Uint8Array(await subtle().encrypt({ name: "RSA-OAEP" }, key, votePayload(vote))));
}

export async function openVote(privateKey: JsonWebKey, sealed: string): Promise<{ value: string; note?: string }> {
  const key = await subtle().importKey("jwk", privateKey, ALGORITHM, false, ["decrypt"]);
  const plain = JSON.parse(new TextDecoder().decode(await subtle().decrypt({ name: "RSA-OAEP" }, key, fromBase64(sealed)))) as {
    value?: unknown;
    note?: unknown;
  };
  return { value: String(plain.value ?? ""), note: typeof plain.note === "string" && plain.note ? plain.note : undefined };
}

export const voteId = (sessionId: string, itemKey: string, round: number, userId: string) => `v-${sessionId}-${itemKey}-${round}-${userId}`;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** A session as stored, or undefined when it isn't one. */
export function cleanSession(raw: unknown): PokerSession | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const value = raw as Record<string, unknown>;
  if (value.type !== "session" || !/^[a-z0-9]+$/i.test(String(value.id)) || !(String(value.deck) in DECKS)) return undefined;
  const facilitator = (value.facilitator || {}) as Record<string, unknown>;
  const items = (Array.isArray(value.items) ? value.items : []).slice(0, 30).map((rawItem): PokerItem => {
    const item = rawItem as Record<string, unknown>;
    const revealed = item.revealed as { round?: unknown; votes?: unknown } | undefined;
    return {
      key: text(item.key, 20) || "0",
      workItemId: Number.isSafeInteger(item.workItemId) ? Number(item.workItemId) : undefined,
      title: text(item.title, 200),
      type: text(item.type, 60) || undefined,
      current: text(item.current, 20) || undefined,
      readiness: (Array.isArray(item.readiness) ? item.readiness : []).map(String).slice(0, 8),
      references: (Array.isArray(item.references) ? item.references : [])
        .slice(0, 3)
        .map((ref) => ref as Record<string, unknown>)
        .filter((ref) => Number.isSafeInteger(ref?.id))
        .map((ref) => ({ id: Number(ref.id), title: text(ref.title, 200), value: text(ref.value, 20) })),
      round: Number(item.round) || 1,
      revealed:
        revealed && Array.isArray(revealed.votes)
          ? {
              round: Number(revealed.round) || 1,
              votes: (revealed.votes as RevealedVote[]).slice(0, 100).map((vote) => ({
                userId: text(vote.userId, 60),
                name: text(vote.name, 120),
                value: text(vote.value, 10),
                note: text(vote.note, 160) || undefined,
              })),
            }
          : undefined,
      agreed: text(item.agreed, 10) || undefined,
    };
  });
  if (!items.length) return undefined;
  return {
    id: String(value.id),
    type: "session",
    kind: value.kind === "confidence" ? "confidence" : "poker",
    title: text(value.title, 150) || "Planning poker",
    team: text(value.team, 120) || undefined,
    deck: value.deck as DeckName,
    field: text(value.field, 120) || undefined,
    fieldName: text(value.fieldName, 120) || undefined,
    facilitator: { id: text(facilitator.id, 60), name: text(facilitator.name, 120) },
    publicKey: (value.publicKey || {}) as JsonWebKey,
    createdAt: text(value.createdAt, 30),
    closed: value.closed === true,
    current: Math.max(0, Math.min(items.length - 1, Number(value.current) || 0)),
    items,
    __etag: typeof value.__etag === "number" ? value.__etag : undefined,
  };
}

/** Ended by the facilitator, or every item already has an agreed value. */
export function sessionFinished(session: PokerSession): boolean {
  return !!session.closed || session.items.every((item) => !!item.agreed);
}

/**
 * The sessions to invite this person to above the chat: open ones from the last week, newest first, leaving out
 * finished ones and the ones they closed. The one they have open stays until it ends, so its last steps can be done.
 */
export function inviteSessions(
  sessions: PokerSession[],
  options: { now: number; dismissed?: readonly string[]; open?: string },
): PokerSession[] {
  const week = options.now - 7 * 86_400_000;
  const shown = (session: PokerSession) => !session.closed && !options.dismissed?.includes(session.id);
  const opened = sessions.find((session) => session.id === options.open && shown(session));
  const others = sessions
    .filter((session) => session !== opened && shown(session) && !sessionFinished(session) && Date.parse(session.createdAt) > week)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, opened ? 2 : 3);
  return opened ? [opened, ...others].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : others;
}

export function cleanVote(raw: unknown): SealedVote | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const value = raw as Record<string, unknown>;
  if (value.type !== "vote" || typeof value.sealed !== "string" || typeof value.userId !== "string") return undefined;
  return {
    id: String(value.id),
    type: "vote",
    sessionId: text(value.sessionId, 40),
    itemKey: text(value.itemKey, 20),
    round: Number(value.round) || 1,
    userId: text(value.userId, 60),
    name: text(value.name, 120),
    sealed: value.sealed.slice(0, 2000),
    at: text(value.at, 30),
  };
}

export interface VoteSummary {
  counts: { value: string; count: number }[];
  average?: number;
  min?: string;
  max?: string;
  consensus: boolean;
  /** A value to agree on: the most common, the larger one on a tie. */
  suggestion?: string;
  high: RevealedVote[];
  low: RevealedVote[];
  /** Confidence votes of 1 or 2, which the team should talk about. */
  concerns: RevealedVote[];
}

export function summarizeVotes(votes: RevealedVote[], deck: DeckName): VoteSummary {
  const order = DECKS[deck] as readonly string[];
  const known = votes.filter((vote) => order.includes(vote.value) && vote.value !== "?");
  const rank = (value: string) => order.indexOf(value);
  const counts = order.map((value) => ({ value, count: votes.filter((vote) => vote.value === value).length })).filter((row) => row.count);
  const numeric = deck !== "tshirt" ? known.map((vote) => Number(vote.value)).filter((value) => Number.isFinite(value)) : [];
  const sorted = [...known].sort((a, b) => rank(a.value) - rank(b.value));
  const min = sorted[0]?.value;
  const max = sorted[sorted.length - 1]?.value;
  const best = counts.filter((row) => row.value !== "?").sort((a, b) => b.count - a.count || rank(b.value) - rank(a.value))[0];
  return {
    counts,
    average: numeric.length ? Math.round((numeric.reduce((sum, value) => sum + value, 0) / numeric.length) * 10) / 10 : undefined,
    min,
    max,
    consensus: known.length > 0 && min === max,
    suggestion: deck === "confidence" ? undefined : best?.value,
    high: min !== max ? sorted.filter((vote) => vote.value === max) : [],
    low: min !== max ? sorted.filter((vote) => vote.value === min) : [],
    concerns: deck === "confidence" ? known.filter((vote) => Number(vote.value) <= 2) : [],
  };
}
