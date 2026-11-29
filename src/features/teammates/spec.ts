// Teammates and playbooks are Markdown files in a repository's .strideai folder: a YAML front matter block and a body.
// Teammates (agent.md) give the assistant a role; playbooks (skill.md) add instructions the assistant loads when needed.
import { Duty, parseDuties } from "../desk/desk";

export const TEAMMATES_FOLDER = "/.strideai";
export const AGENTS_FOLDER = `${TEAMMATES_FOLDER}/agents`;
export const PLAYBOOKS_FOLDER = `${TEAMMATES_FOLDER}/skills`;

export const MAX_TEAMMATES = 30;
export const MAX_PLAYBOOKS = 50;
export const MAX_BODY = 12_000;
export const MAX_FILE = 60_000;

/** All tools except the ones that change Azure DevOps. */
export const READ_ONLY = "read-only";

export interface FileSource {
  /** Repository name, "StrideAI" for the settings library, or "Wiki". */
  repository: string;
  repositoryId: string;
  path: string;
  commit: string;
  /** Where to open and edit it, when the source has an address (wiki pages). */
  url?: string;
  kind?: "agent" | "skill";
}

export interface Teammate {
  /** Folder or file name, lower-case; what the chat stores. */
  id: string;
  name: string;
  description: string;
  /** The Markdown body, sent as the teammate's instructions. */
  instructions: string;
  /** Tool names this teammate may use; undefined means every tool the person may use. */
  tools?: string[];
  /** Skills and playbooks loaded for every question to this teammate. */
  skills: string[];
  /** Hint for the language of the teammate's answers; empty follows the conversation. */
  language: string;
  /** StrideAI Watch finding kinds this teammate takes on: new Watch chats with such findings start with it. */
  on: string[];
  /** Jobs this teammate does on its own while a StrideAI page is open; see features/desk. */
  duties: Duty[];
  source: FileSource;
}

export interface Playbook {
  id: string;
  name: string;
  description: string;
  /** Instructions sent while the playbook is loaded. */
  guide: string;
  /** Tools the playbook adds; undefined means none. */
  tools?: string[];
  /** Words in a question that load the playbook automatically. */
  match?: RegExp;
  source: FileSource;
}

export interface FileIssue {
  path: string;
  repository: string;
  message: string;
}

export interface ParsedFile {
  meta: Record<string, string | string[]>;
  body: string;
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** Splits a Markdown file into its front matter and body. The front matter is a small YAML subset: scalars and lists. */
export function parseFrontMatter(text: string): ParsedFile {
  const source = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trimStart();
  // Either ---/--- front matter, or a ```yaml block first: the wiki editor shows the latter as a tidy code block.
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(source) || /^```ya?ml\n([\s\S]*?)\n```\n?([\s\S]*)$/.exec(source);
  if (!match) return { meta: {}, body: source.trim() };
  const meta: Record<string, string | string[]> = {};
  let listKey: string | undefined;
  for (const raw of match[1].split("\n")) {
    const line = raw.replace(/\s+#.*$/, "").trimEnd();
    if (!line.trim()) continue;
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && listKey) {
      (meta[listKey] as string[]).push(unquote(item[1]));
      continue;
    }
    const pair = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!pair) continue;
    const key = pair[1].toLowerCase();
    const value = pair[2].trim();
    if (!value) {
      meta[key] = [];
      listKey = key;
    } else if (value.startsWith("[") && value.endsWith("]")) {
      meta[key] = value
        .slice(1, -1)
        .split(",")
        .map((part) => unquote(part.trim()))
        .filter(Boolean);
      listKey = undefined;
    } else {
      meta[key] = unquote(value);
      listKey = undefined;
    }
  }
  return { meta, body: match[2].trim() };
}

function unquote(value: string): string {
  const trimmed = value.trim();
  return /^(['"]).*\1$/.test(trimmed) ? trimmed.slice(1, -1) : trimmed;
}

function text(meta: ParsedFile["meta"], key: string): string {
  const value = meta[key];
  return Array.isArray(value) ? value.join(", ") : value || "";
}

function list(meta: ParsedFile["meta"], key: string): string[] {
  const value = meta[key];
  if (Array.isArray(value)) return value.map((item) => item.trim()).filter(Boolean);
  return value
    ? value
        .split(/[,\s]+/)
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

/** The ID a file gets: its folder when the file is agent.md or skill.md, otherwise its own name. */
/** "Product Owner" → "product-owner": what a wiki page title or a folder name becomes as an ID. */
export function slugId(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function fileId(path: string, kind: "agent" | "skill"): string {
  const parts = path.split("/").filter(Boolean);
  const file = parts[parts.length - 1] || "";
  const base = file.toLowerCase() === `${kind}.md` && parts.length > 1 ? parts[parts.length - 2] : file.replace(/\.md$/i, "");
  return slugId(base);
}

function titleFrom(id: string): string {
  return id
    .split("-")
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

export interface KnownNames {
  tools: ReadonlySet<string>;
  writeTools: ReadonlySet<string>;
  skills: ReadonlySet<string>;
}

function resolveTools(names: string[], known: KnownNames): { tools?: string[]; issues: string[] } {
  if (!names.length) return { issues: [] };
  const issues: string[] = [];
  const tools = new Set<string>();
  for (const name of names) {
    if (name.toLowerCase() === READ_ONLY) {
      for (const tool of known.tools) if (!known.writeTools.has(tool)) tools.add(tool);
    } else if (known.tools.has(name)) tools.add(name);
    else issues.push(`Unknown tool "${name}" was ignored.`);
  }
  return { tools: [...tools], issues };
}

function checkFile(id: string, kind: string, content: string): string | undefined {
  if (!ID_PATTERN.test(id)) return `"${id}" is not a valid ${kind} ID: use lower-case letters, digits, and dashes.`;
  if (content.length > MAX_FILE) return `The file is larger than ${MAX_FILE.toLocaleString()} characters.`;
  return undefined;
}

function cut(body: string, issues: string[]): string {
  if (body.length <= MAX_BODY) return body;
  issues.push(`Instructions were cut at ${MAX_BODY.toLocaleString()} characters.`);
  return body.slice(0, MAX_BODY);
}

export function parseTeammate(source: FileSource, content: string, known: KnownNames): { teammate?: Teammate; issues: string[] } {
  const id = fileId(source.path, "agent");
  const problem = checkFile(id, "teammate", content);
  if (problem) return { issues: [problem] };
  const { meta, body } = parseFrontMatter(content);
  if (!body) return { issues: ["The file has no instructions after the front matter."] };
  const issues: string[] = [];
  const instructions = cut(body, issues);
  const resolved = resolveTools(list(meta, "tools"), known);
  issues.push(...resolved.issues);
  const parsedDuties = parseDuties(list(meta, "duties"));
  issues.push(...parsedDuties.issues);
  const skills = [...new Set(list(meta, "skills").map((skill) => skill.toLowerCase()))];
  for (const skill of skills) {
    if (!known.skills.has(skill) && !ID_PATTERN.test(skill)) issues.push(`"${skill}" is not a valid skill or playbook ID.`);
  }
  return {
    teammate: {
      id,
      name: (text(meta, "name") || titleFrom(id)).slice(0, 60),
      description: text(meta, "description").slice(0, 200),
      instructions,
      ...(resolved.tools ? { tools: resolved.tools } : {}),
      skills,
      language: text(meta, "language").slice(0, 10),
      on: [...new Set(list(meta, "on").map((kind) => kind.trim()))].slice(0, 10),
      duties: parsedDuties.duties,
      source,
    },
    issues,
  };
}

export function parsePlaybook(source: FileSource, content: string, known: KnownNames): { playbook?: Playbook; issues: string[] } {
  const id = fileId(source.path, "skill");
  const problem = checkFile(id, "playbook", content);
  if (problem) return { issues: [problem] };
  if (known.skills.has(id)) return { issues: [`"${id}" is the name of a built-in skill; choose another file name.`] };
  const { meta, body } = parseFrontMatter(content);
  if (!body) return { issues: ["The file has no instructions after the front matter."] };
  const issues: string[] = [];
  const guide = cut(body, issues);
  const resolved = resolveTools(list(meta, "tools"), known);
  issues.push(...resolved.issues);
  const words = list(meta, "match");
  let match: RegExp | undefined;
  if (words.length) {
    try {
      match = new RegExp(words.map(matchWord).join("|"), "i");
    } catch {
      issues.push("The match words could not be used.");
    }
  }
  return {
    playbook: {
      id,
      name: (text(meta, "name") || titleFrom(id)).slice(0, 60),
      description: text(meta, "description").slice(0, 200),
      guide,
      ...(resolved.tools ? { tools: resolved.tools } : {}),
      ...(match ? { match } : {}),
      source,
    },
    issues,
  };
}

/** Match words are plain text; a trailing * matches the rest of the word, as in "estimat*". */
function matchWord(word: string): string {
  const prefix = word.endsWith("*");
  const plain = (prefix ? word.slice(0, -1) : word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return prefix ? `\\b${plain}` : `\\b${plain}\\b`;
}

/** Everything the Teammates settings and the chat need from the repositories. */
export interface TeammateLibrary {
  teammates: Teammate[];
  playbooks: Playbook[];
  issues: FileIssue[];
  /** Repositories that were read, with the commit the files came from. */
  sources: { repository: string; commit: string; files: number }[];
  loadedAt: number;
}

export const EMPTY_LIBRARY: TeammateLibrary = { teammates: [], playbooks: [], issues: [], sources: [], loadedAt: 0 };
