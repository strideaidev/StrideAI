// Grounding sources: the team's own pages and files, chunked and searched in the browser so answers can quote them.
// Lexical retrieval (BM25) needs no embeddings, works with every model provider, and costs no tokens to index.

export interface GroundingSettings {
  enabled: boolean;
  /** Wiki page paths to index with their sub-pages, such as "/Architecture" or "/Process/Definition of Done". */
  wikiPaths: string[];
  /** Repository folders to index, such as "docs" in repository "web"; Markdown and text files only. */
  repoFolders: { repository: string; path: string }[];
  /**
   * The embedding model for AI wiki search: a connection and a model (deployment) name such as text-embedding-3-small.
   * Without one, wiki search is lexical only, which still works with every provider and costs no tokens.
   */
  embedding?: { connectionId: string; model: string };
  /** Product knowledge pages kept up to date from finished work items; off until an administrator turns it on. */
  products?: ProductPages;
}

/** The product areas and teams that get a product knowledge page under /StrideAI Memory. */
export interface ProductPages {
  enabled: boolean;
  /** Area paths, such as "Shop\\Checkout". */
  areas: string[];
  teams: { id: string; name: string }[];
}

export const MAX_PRODUCT_PAGES = 20;

export const DEFAULT_GROUNDING: GroundingSettings = { enabled: false, wikiPaths: [], repoFolders: [] };

function normalizeProducts(value: unknown): ProductPages | undefined {
  if (!value || typeof value !== "object") return undefined;
  const source = value as Partial<ProductPages>;
  const areas = (Array.isArray(source.areas) ? source.areas : []).filter(
    (area): area is string => typeof area === "string" && !!area.trim(),
  );
  const teams = (Array.isArray(source.teams) ? source.teams : [])
    .filter((team) => team && typeof team.id === "string" && typeof team.name === "string" && team.id)
    .map((team) => ({ id: team.id.slice(0, 64), name: team.name.slice(0, 120) }));
  return {
    enabled: source.enabled === true,
    areas: [...new Set(areas.map((area) => area.trim().slice(0, 400)))].slice(0, MAX_PRODUCT_PAGES),
    teams: teams.filter((team, index) => teams.findIndex((other) => other.id === team.id) === index).slice(0, MAX_PRODUCT_PAGES),
  };
}
export const MAX_SOURCES = 300;
export const MAX_SOURCE_CHARS = 60_000;
export const MAX_TOTAL_CHARS = 3_000_000;
const CHUNK_TARGET = 900;

export function normalizeGrounding(value: unknown): GroundingSettings {
  const source = (value && typeof value === "object" ? value : {}) as Partial<GroundingSettings>;
  const wikiPaths = (Array.isArray(source.wikiPaths) ? source.wikiPaths : [])
    .filter((path): path is string => typeof path === "string")
    .map((path) => `/${path.trim().replace(/^\/+|\/+$/g, "")}`.replace(/\/+/g, "/"))
    .slice(0, 20);
  const repoFolders = (Array.isArray(source.repoFolders) ? source.repoFolders : [])
    .map((entry) => (entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {}))
    .map((entry) => ({
      repository: String(entry.repository || "").trim(),
      path: `/${String(entry.path || "")
        .trim()
        .replace(/^\/+|\/+$/g, "")}`.replace(/\/+/g, "/"),
    }))
    .filter((entry) => entry.repository)
    .slice(0, 20);
  const raw = source.embedding && typeof source.embedding === "object" ? source.embedding : undefined;
  const connectionId = String(raw?.connectionId || "").trim();
  const model = String(raw?.model || "")
    .trim()
    .slice(0, 120);
  const products = normalizeProducts(source.products);
  return {
    enabled: source.enabled === true,
    wikiPaths: [...new Set(wikiPaths)],
    repoFolders,
    ...(connectionId && model ? { embedding: { connectionId, model } } : {}),
    ...(products ? { products } : {}),
  };
}

export interface SourceDocument {
  /** Stable id, such as "wiki:/Architecture/Overview" or "repo:web:/docs/adr/001.md". */
  id: string;
  kind: "wiki" | "repo";
  title: string;
  url: string;
  text: string;
}

export interface Chunk {
  docId: string;
  title: string;
  url: string;
  /** The heading path inside the document, such as "Overview › Deployment". */
  heading: string;
  text: string;
  tokens: string[];
}

import { fold, tokenize } from "./tokens";

export { tokenize };

/** Splits Markdown into chunks of about CHUNK_TARGET characters along headings and paragraphs, keeping the heading path. */
export function chunkDocument(document: SourceDocument): Chunk[] {
  const lines = document.text.replace(/\r\n?/g, "\n").split("\n");
  const chunks: Chunk[] = [];
  const headings: string[] = [];
  let buffer: string[] = [];
  let heading = "";
  const flush = () => {
    const text = buffer.join("\n").trim();
    buffer = [];
    if (!text) return;
    // Long sections are split by paragraphs so a single chunk stays quotable.
    const paragraphs = text.split(/\n\s*\n/);
    let current = "";
    const push = (part: string) => {
      const body = part.trim();
      if (!body) return;
      chunks.push({
        docId: document.id,
        title: document.title,
        url: document.url,
        heading,
        text: body,
        tokens: tokenize(`${document.title} ${heading} ${body}`),
      });
    };
    for (const paragraph of paragraphs) {
      if (current && current.length + paragraph.length > CHUNK_TARGET) {
        push(current);
        current = "";
      }
      current = current ? `${current}\n\n${paragraph}` : paragraph;
      while (current.length > CHUNK_TARGET * 2) {
        push(current.slice(0, CHUNK_TARGET * 2));
        current = current.slice(CHUNK_TARGET * 2);
      }
    }
    push(current);
  };
  for (const line of lines) {
    const match = /^(#{1,6})\s+(.*)$/.exec(line);
    if (match) {
      flush();
      const level = match[1].length;
      headings.length = level - 1;
      headings[level - 1] = match[2].trim();
      heading = headings.filter(Boolean).join(" › ");
      continue;
    }
    buffer.push(line);
  }
  flush();
  return chunks;
}

export interface Hit {
  docId: string;
  title: string;
  url: string;
  heading: string;
  excerpt: string;
  score: number;
}

/** BM25 scores for the chunks that match the query, best first, as positions into `chunks`. */
export function rankLexical(chunks: Chunk[], query: string, top = Infinity): { index: number; score: number }[] {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length || !chunks.length) return [];
  const n = chunks.length;
  const avg = chunks.reduce((sum, chunk) => sum + chunk.tokens.length, 0) / n;
  const df = new Map<string, number>();
  for (const chunk of chunks) for (const term of new Set(chunk.tokens)) if (terms.includes(term)) df.set(term, (df.get(term) || 0) + 1);
  const k1 = 1.4;
  const b = 0.75;
  const scored: { index: number; score: number }[] = [];
  chunks.forEach((chunk, index) => {
    const counts = new Map<string, number>();
    for (const token of chunk.tokens) if (terms.includes(token)) counts.set(token, (counts.get(token) || 0) + 1);
    let score = 0;
    for (const [term, tf] of counts) {
      const idf = Math.log(1 + (n - (df.get(term) || 0) + 0.5) / ((df.get(term) || 0) + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * chunk.tokens.length) / avg)));
    }
    // A chunk that matches more distinct terms is a better answer than one repeating a single term.
    score *= 1 + (counts.size - 1) * 0.3;
    if (score > 0) scored.push({ index, score });
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, top);
}

/** Turns ranked chunks into hits, at most two per document so one page can't fill the list. */
export function toHits(chunks: Chunk[], ranked: { index: number; score: number }[], query: string, top: number): Hit[] {
  const terms = [...new Set(tokenize(query))];
  const perDoc = new Map<string, number>();
  const hits: Hit[] = [];
  for (const { index, score } of ranked) {
    const chunk = chunks[index];
    const used = perDoc.get(chunk.docId) || 0;
    if (used >= 2) continue;
    perDoc.set(chunk.docId, used + 1);
    hits.push({
      docId: chunk.docId,
      title: chunk.title,
      url: chunk.url,
      heading: chunk.heading,
      excerpt: excerpt(chunk.text, terms),
      score: Math.round(score * 100) / 100,
    });
    if (hits.length >= top) break;
  }
  return hits;
}

/** BM25 over the chunks; returns the best chunks, at most two per document so one page can't fill the list. */
export function search(chunks: Chunk[], query: string, top = 6): Hit[] {
  return toHits(chunks, rankLexical(chunks, query), query, top);
}

/** Up to ~600 characters around the first matching term, on sentence boundaries where possible. */
export function excerpt(text: string, terms: string[], max = 600): string {
  if (text.length <= max) return text;
  // Terms are folded (accents off), so the text is searched folded too when that keeps every position in place.
  const folded = fold(text);
  const lower = folded.length === text.length ? folded : text.toLowerCase();
  let at = -1;
  for (const term of terms) {
    const index = lower.indexOf(term);
    if (index >= 0 && (at < 0 || index < at)) at = index;
  }
  const start = Math.max(0, at < 0 ? 0 : at - Math.floor(max / 3));
  const from = start > 0 ? Math.max(start, lower.lastIndexOf(". ", start) + 2) : 0;
  const slice = text.slice(from, from + max);
  return `${from > 0 ? "…" : ""}${slice.trim()}${from + max < text.length ? "…" : ""}`;
}

export const isTextFile = (path: string) => /\.(md|markdown|txt|adoc|rst|yaml|yml|json)$/i.test(path);
