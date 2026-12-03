// AI wiki search: the passages of the wiki index as vectors from the team's own embedding model, kept in IndexedDB and
// compared in the browser. Lexical (BM25) and semantic rankings are fused, so exact terms and paraphrases both find
// the page. Without an embedding model, or when it fails, the lexical ranking answers alone.

import { embedTexts, ModelError, ModelTarget } from "../../assistant/chatClient";
import { BUILT_IN_RULES, redactText, SecretRule } from "../../assistant/redact";
import { mapLimit } from "../../lib/async";
import { errorText } from "../../lib/errors";
import { AdoProject, Wiki } from "../../platform/ado";
import { cached, HOUR, invalidate, peek } from "../../platform/cache";
import { Chunk, Hit, rankLexical, toHits } from "../grounding/grounding";
import { dequantize, dot, normalize, quantize, textKey } from "./vectors";
import { WikiIndex } from "./wikiIndex";

/** Vectors are shortened to this many dimensions when the model allows; enough for passages, a tenth of the storage. */
export const EMBEDDING_DIMENSIONS = 512;
const BATCH = 32;
const EMBED_CONCURRENCY = 3;
const VECTORS_TTL = 30 * 24 * HOUR;
/** An index whose vectors are incomplete tries again after this long. */
const RETRY_AFTER = 10 * 60 * 1000;

interface VectorStore {
  model: string;
  dims: number;
  /** Vectors by passage text key, quantized. */
  vectors: Record<string, string>;
  builtAt: number;
  /** Set when some passages have no vector yet, with the reason. */
  incomplete?: string;
}

/** The vectors of an index decoded once, aligned with its chunks; -1 marks a chunk without a vector. */
export interface VectorSet {
  model: string;
  dims: number;
  rows: Float32Array[];
  /** Chunks that have a vector. */
  covered: number;
  incomplete?: string;
}

export const vectorsKey = (project: AdoProject, wiki: Wiki, model: string) => `${project.id}|wikiVectors|${wiki.id}|${model.trim()}`;

const memo = new Map<string, { commit: string; set: VectorSet }>();

/** What a passage is embedded as: its page and heading give a short passage its context. */
export function passageText(chunk: Chunk): string {
  const where = [chunk.title, chunk.heading].filter(Boolean).join(" › ");
  return where ? `${where}\n${chunk.text}` : chunk.text;
}

/** Whether the endpoint refused the batch for its size rather than for the key, model, or address. */
const TOO_LARGE = /too (many|large|long)|batch|array|maximum|limit|exceed|input/i;

let embeddingRules: SecretRule[] = BUILT_IN_RULES;

/** The project's Hide secrets rules (built-in plus custom, or none when the project turned it off), set by the chat. */
export function setEmbeddingSecretRules(rules: SecretRule[]): void {
  embeddingRules = rules;
}

/** Wiki pages can hold keys and passwords; they are masked before a passage leaves for the embedding model. */
export const maskedPassage = (text: string) => (embeddingRules.length ? redactText(text, embeddingRules).text : text);

/** Embeds texts in batches, halving a batch the endpoint rejects as too large. */
async function embedBatch(target: ModelTarget, texts: string[]): Promise<number[][]> {
  try {
    return await embedTexts(target, texts.map(maskedPassage), EMBEDDING_DIMENSIONS);
  } catch (error) {
    if (error instanceof ModelError && [400, 413, 422].includes(error.status) && texts.length > 1 && TOO_LARGE.test(error.message)) {
      const half = Math.ceil(texts.length / 2);
      return [...(await embedBatch(target, texts.slice(0, half))), ...(await embedBatch(target, texts.slice(half)))];
    }
    throw error;
  }
}

async function buildStore(
  target: ModelTarget,
  chunks: Chunk[],
  previous: VectorStore | undefined,
  onProgress?: (done: number, total: number) => void,
) {
  const vectors: Record<string, string> = {};
  const missing = new Map<string, string>();
  for (const chunk of chunks) {
    const text = passageText(chunk);
    const key = textKey(text);
    const old = previous?.model === target.model.trim() ? previous.vectors[key] : undefined;
    if (old) vectors[key] = old;
    else if (!missing.has(key)) missing.set(key, text);
  }
  const todo = [...missing.entries()];
  const batches: [string, string][][] = [];
  for (let at = 0; at < todo.length; at += BATCH) batches.push(todo.slice(at, at + BATCH));
  let dims = previous?.model === target.model.trim() ? previous.dims : 0;
  let incomplete: string | undefined;
  let done = 0;
  await mapLimit(batches, EMBED_CONCURRENCY, async (batch) => {
    if (incomplete) return;
    try {
      const embedded = await embedBatch(
        target,
        batch.map(([, text]) => text),
      );
      embedded.forEach((vector, position) => {
        dims = dims || vector.length;
        vectors[batch[position][0]] = quantize(vector);
      });
    } catch (error) {
      incomplete = errorText(error);
    } finally {
      done += batch.length;
      onProgress?.(done, todo.length);
    }
  });
  const store: VectorStore = { model: target.model.trim(), dims, vectors, builtAt: Date.now() };
  if (incomplete) store.incomplete = incomplete;
  return store;
}

function decode(store: VectorStore, chunks: Chunk[]): VectorSet {
  const byKey = new Map<string, Float32Array>();
  let covered = 0;
  const rows = chunks.map((chunk) => {
    const key = textKey(passageText(chunk));
    const encoded = store.vectors[key];
    if (!encoded) return new Float32Array(0);
    covered++;
    let row = byKey.get(key);
    if (!row) {
      row = dequantize(encoded);
      byKey.set(key, row);
    }
    return row;
  });
  return { model: store.model, dims: store.dims, rows, covered, incomplete: store.incomplete };
}

/**
 * The vectors for the index's passages, embedding only the passages that have none yet; `fresh` embeds everything again.
 * Returns undefined when nothing could be embedded at all, so the caller searches lexically.
 */
export async function wikiVectors(
  project: AdoProject,
  index: WikiIndex,
  target: ModelTarget,
  options: { fresh?: boolean; onProgress?: (done: number, total: number) => void } = {},
): Promise<VectorSet | undefined> {
  const key = vectorsKey(project, index.wiki, target.model);
  const stale = await peek<VectorStore>(key);
  // Incomplete vectors are tried again after a while, not on every search, so a failing endpoint isn't hammered.
  const retry = !!stale?.incomplete && Date.now() - stale.builtAt > RETRY_AFTER;
  const known = memo.get(key);
  if (!options.fresh && !retry && known && known.commit === index.commit) return known.set;
  // Dropping the stored entry makes the cache build again; the stale copy in hand still supplies the vectors it has.
  if (options.fresh || retry) await invalidate(key);
  const store = await cached<VectorStore>(key, { ttl: VECTORS_TTL, stamp: index.commit, maxSize: 60_000_000 }, () =>
    buildStore(target, index.chunks, options.fresh ? undefined : stale, options.onProgress),
  );
  const set = decode(store, index.chunks);
  if (!set.covered) return undefined;
  memo.set(key, { commit: index.commit, set });
  return set;
}

/** Cosine ranking of the chunks that have vectors, best first. */
export function rankSemantic(set: VectorSet, query: Float32Array, top: number): { index: number; score: number }[] {
  const scored: { index: number; score: number }[] = [];
  set.rows.forEach((row, index) => {
    if (row.length) scored.push({ index, score: dot(row, query) });
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, top);
}

/** Reciprocal rank fusion: a chunk high in either list ranks high; one high in both ranks highest. */
export function fuse(lists: { index: number; score: number }[][], k = 60): { index: number; score: number }[] {
  const scores = new Map<number, number>();
  for (const list of lists) list.forEach((entry, rank) => scores.set(entry.index, (scores.get(entry.index) || 0) + 1 / (k + rank + 1)));
  return [...scores.entries()].map(([index, score]) => ({ index, score })).sort((a, b) => b.score - a.score);
}

export interface WikiSearchResult {
  hits: Hit[];
  /** True when vectors took part in the ranking. */
  semantic: boolean;
  /** Why the search was lexical only, if an embedding model was set. */
  semanticProblem?: string;
}

/**
 * Searches the index: lexical always, semantic too when an embedding target is given and works.
 * A few alternative phrasings widen the lexical side, as a model would when it asks for synonyms.
 */
export async function searchWikiIndex(
  project: AdoProject,
  index: WikiIndex,
  query: string,
  options: {
    top?: number;
    alternatives?: string[];
    embedding?: ModelTarget;
    /** A factor per page path, such as team memory and this person's feedback; 1 leaves a page where it ranks. */
    boost?: (path: string) => number;
  } = {},
): Promise<WikiSearchResult> {
  const top = options.top || 8;
  const pool = Math.max(40, top * 5);
  const phrasings = [query, ...(options.alternatives || [])].map((text) => text.trim()).filter(Boolean);
  const lexical = phrasings.map((text) => rankLexical(index.chunks, text, pool));
  let semantic = false;
  let semanticProblem: string | undefined;
  const lists = [...lexical];
  if (options.embedding) {
    try {
      const set = await wikiVectors(project, index, options.embedding);
      if (set) {
        const [vector] = await embedTexts(options.embedding, [maskedPassage(query)], EMBEDDING_DIMENSIONS);
        lists.push(rankSemantic(set, normalize(vector), pool));
        semantic = true;
        if (set.incomplete) semanticProblem = `Some passages have no vector yet: ${set.incomplete}`;
      } else semanticProblem = "No passage could be embedded; check the embedding model under Settings > Knowledge.";
    } catch (error) {
      semanticProblem = errorText(error);
    }
  }
  // Fused scores are tiny fractions; scaled so they read like the lexical ones.
  let fused = lists.length === 1 ? lists[0] : fuse(lists).map((entry) => ({ index: entry.index, score: entry.score * 1000 }));
  const boost = options.boost;
  if (boost)
    fused = fused
      .map((entry) => ({ index: entry.index, score: entry.score * boost(index.chunks[entry.index].docId.replace(/^wiki:/, "")) }))
      .sort((a, b) => b.score - a.score);
  return { hits: toHits(index.chunks, fused, phrasings.join(" "), top), semantic, semanticProblem };
}
