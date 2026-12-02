import * as React from "react";
import { getLanguage, t } from "../i18n";
import { safeHref } from "../lib/safeUrl";
import { IconCalendar, IconChevron, IconExternal } from "./icons";

export interface AdoLinks {
  workItemUrl(id: number): string;
}

export const LinksContext = React.createContext<AdoLinks | undefined>(undefined);

/** Lets an interactive card continue the conversation, for example to apply what the user changed on a chart. */
export interface CardActions {
  ask(text: string): void;
  /** Proposes a change for approval, as if the model had called the tool; the approval card and guardrails apply. */
  propose?(tool: string, args: Record<string, unknown>): void;
  /** Runs a tool that only reads, such as a one-click action, and shows its card without asking the model. */
  run?(tool: string, args: Record<string, unknown>): void;
  /** One model call without tools, for a card that edits its own result (it counts towards usage). */
  complete?(system: string, user: string): Promise<string>;
}

export const CardActionsContext = React.createContext<CardActions | undefined>(undefined);

const PREVIEW = 8;

export type Dict = Record<string, unknown>;

/** The cards of one feature: which tools' results they show, and how. */
export interface CardModule {
  readonly tools: readonly string[];
  render(name: string, data: Dict, collapsed: boolean): React.JSX.Element | null;
}

/** Renders another tool's card inside a card, such as a chart inside a document. ResultCard provides it. */
export const ToolCardContext = React.createContext<(name: string, data: Dict) => React.JSX.Element | null>(() => null);

/** The array entries of a result that are objects (or strings, for lists of text); anything else a model sent is skipped. */
export function rows<T>(value: unknown): T[] {
  return Array.isArray(value)
    ? (value.filter((entry) => (entry !== null && typeof entry === "object") || typeof entry === "string") as T[])
    : [];
}

const TYPE_COLORS: Record<string, string> = {
  bug: "#cc293d",
  task: "#f2cb1d",
  "user story": "#009ccc",
  "product backlog item": "#009ccc",
  requirement: "#009ccc",
  feature: "#773b93",
  epic: "#ff7b00",
  issue: "#b4009e",
  impediment: "#b4009e",
  risk: "#cc293d",
  "test case": "#004b50",
  "test plan": "#004b50",
  "test suite": "#004b50",
  "change request": "#773b93",
  review: "#773b93",
};

export function typeColor(type?: string): string {
  return TYPE_COLORS[(type || "").toLowerCase()] || "#8a8886";
}

export type Tone = "proposed" | "progress" | "resolved" | "done" | "removed" | "failed" | "blocked" | "neutral";

const TONE_WORDS: [Tone, string[]][] = [
  ["done", ["closed", "done", "completed", "passed", "succeeded", "merged", "accepted", "verified", "released"]],
  [
    "progress",
    ["active", "in progress", "inprogress", "committed", "doing", "running", "in review", "in development", "started", "ongoing"],
  ],
  ["resolved", ["resolved", "partiallysucceeded", "partially succeeded", "paused", "warning", "ready for test", "in test", "testing"]],
  ["failed", ["failed", "rejected", "error", "timeout", "aborted", "broken"]],
  ["blocked", ["blocked", "on hold"]],
  [
    "removed",
    ["removed", "canceled", "cancelled", "abandoned", "cut", "notapplicable", "not applicable", "skipped", "obsolete", "inactive"],
  ],
  [
    "proposed",
    [
      "new",
      "to do",
      "todo",
      "proposed",
      "design",
      "ready",
      "open",
      "approved",
      "notrun",
      "not run",
      "notstarted",
      "not started",
      "queued",
      "backlog",
      "planned",
    ],
  ],
];
const TONE_BY_WORD = new Map(TONE_WORDS.flatMap(([tone, words]) => words.map((word): [string, Tone] => [word, tone])));

export function toneOf(value?: string): Tone {
  return TONE_BY_WORD.get((value || "").trim().toLowerCase()) || "neutral";
}

export function isKnownState(value: string): boolean {
  return TONE_BY_WORD.has(value.trim().toLowerCase());
}

export function Pill({ text, tone }: { text?: string; tone?: Tone }): React.JSX.Element | null {
  if (!text) return null;
  return (
    <span className={`pill tone-${tone || toneOf(text)}`}>
      <i aria-hidden="true" />
      {text}
    </span>
  );
}

const AVATAR_COLORS = ["#0f6cbd", "#8764b8", "#c239b3", "#d13438", "#ca5010", "#986f0b", "#498205", "#038387", "#4f6bed", "#5c2e91"];

function hash(text: string): number {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(value);
}

function initials(name: string): string {
  const parts = name
    .replace(/<[^>]*>/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export function Avatar({ name, title }: { name: string; title?: string }): React.JSX.Element {
  return (
    <span className="mini-avatar" style={{ background: AVATAR_COLORS[hash(name) % AVATAR_COLORS.length] }} title={title || name}>
      {initials(name)}
    </span>
  );
}

export function Person({ name }: { name?: string }): React.JSX.Element | null {
  if (name === undefined) return null;
  if (!name || name === "Unassigned") return <span className="person unassigned">{t("cardUnassigned")}</span>;
  return (
    <span className="person" title={name}>
      <Avatar name={name} />
      <span className="person-name">{name}</span>
    </span>
  );
}

export function lastSegment(path?: string): string {
  return (path || "").split("\\").pop() || "";
}

export function relativeTime(iso?: string): string {
  const then = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(then)) return "";
  const seconds = (then - Date.now()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31536000],
    ["month", 2592000],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  const format = new Intl.RelativeTimeFormat(getLanguage(), { numeric: "auto" });
  for (const [unit, size] of units) if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  return format.format(0, "minute");
}

export function shortDate(iso?: string): string {
  const time = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(time) ? "" : new Date(time).toLocaleDateString(getLanguage(), { day: "numeric", month: "short", timeZone: "UTC" });
}

export function duration(from?: string, to?: string): string {
  const seconds = Math.round((Date.parse(to || "") - Date.parse(from || "")) / 1000);
  if (Number.isNaN(seconds) || seconds < 0) return "";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}

export function countBy<T>(list: T[], key: (item: T) => string): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of list) counts.set(key(item), (counts.get(key(item)) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

interface CardProps {
  icon: React.ReactNode;
  title: string;
  meta?: React.ReactNode;
  url?: string;
  collapsed?: boolean;
  children: React.ReactNode;
}

export function Card({ icon, title, meta, url, collapsed = false, children }: CardProps): React.JSX.Element {
  const [open, setOpen] = React.useState(!collapsed);
  return (
    <section className={`data-card ${open ? "" : "closed"}`}>
      <header className="data-card-head">
        <button type="button" className="data-card-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="data-card-icon">{icon}</span>
          <span className="data-card-title">{title}</span>
          {meta !== undefined && meta !== "" && <span className="data-card-meta">{meta}</span>}
          <span className="data-card-chevron">
            <IconChevron size={16} />
          </span>
        </button>
        {safeHref(url) && (
          <a
            className="icon-button small"
            href={safeHref(url)}
            target="_blank"
            rel="noopener noreferrer"
            title={t("openInAzureDevOps")}
            aria-label={t("openInAzureDevOps")}
          >
            <IconExternal size={14} />
          </a>
        )}
      </header>
      {open && <div className="data-card-body">{children}</div>}
    </section>
  );
}

export function useLimited<T>(list: T[]): { visible: T[]; more: React.JSX.Element | null } {
  const [all, setAll] = React.useState(false);
  const more =
    list.length > PREVIEW ? (
      <button type="button" className="data-more" onClick={() => setAll(!all)}>
        {all ? t("cardShowLess") : t("cardShowAll", { count: list.length })}
      </button>
    ) : null;
  return { visible: all ? list : list.slice(0, PREVIEW), more };
}

interface ChipsProps {
  counts: [string, number][];
  active?: string;
  onChange(value?: string): void;
  view?(value: string): { label: string; tone: Tone };
}

export function FilterChips({ counts, active, onChange, view }: ChipsProps): React.JSX.Element | null {
  if (counts.length < 2) return null;
  return (
    <div className="chips">
      {counts.map(([value, count]) => {
        const shown = view ? view(value) : { label: value, tone: toneOf(value) };
        return (
          <button
            type="button"
            key={value}
            className={`chip ${active === value ? "on" : ""}`}
            aria-pressed={active === value}
            onClick={() => onChange(active === value ? undefined : value)}
          >
            <i className={`dot tone-${shown.tone}`} aria-hidden="true" />
            {shown.label}
            <b>{count}</b>
          </button>
        );
      })}
    </div>
  );
}

export function SegmentBar({ segments }: { segments: { tone: Tone; value: number; label: string }[] }): React.JSX.Element | null {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  if (!total) return null;
  return (
    <div className="segbar" role="img" aria-label={segments.map((segment) => `${segment.label}: ${segment.value}`).join(", ")}>
      {segments
        .filter((segment) => segment.value)
        .map((segment) => (
          <span
            key={segment.label}
            className={`tone-${segment.tone}`}
            style={{ width: `${(segment.value / total) * 100}%` }}
            title={`${segment.label}: ${segment.value}`}
          />
        ))}
    </div>
  );
}

export function ExternalLink({
  href,
  className,
  children,
}: {
  href?: string;
  className?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  const safe = safeHref(href);
  return safe ? (
    <a className={className} href={safe} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <span className={className}>{children}</span>
  );
}

export interface WorkItemRow {
  id: number;
  type?: string;
  title?: string;
  state?: string;
  assignedTo?: string;
  iteration?: string;
  area?: string;
  changed?: string;
  url?: string;
  [column: string]: unknown;
}

const CORE_COLUMNS = new Set(["id", "type", "title", "state", "assignedTo", "area", "iteration", "changed", "url", "ref"]);

function WorkItemLine({ item }: { item: WorkItemRow }): React.JSX.Element {
  const links = React.useContext(LinksContext);
  const url = item.url || links?.workItemUrl(item.id);
  const extras = Object.entries(item)
    .filter(([key, value]) => !CORE_COLUMNS.has(key) && value !== null && value !== undefined && value !== "" && typeof value !== "object")
    .slice(0, 4);
  return (
    <div className="data-row wi-row" style={{ "--type-color": typeColor(item.type) } as React.CSSProperties}>
      <div className="row-main">
        <div className="row-line">
          <ExternalLink className="row-id" href={url}>
            {item.id}
          </ExternalLink>
          <ExternalLink className="row-title" href={url}>
            {item.title || `#${item.id}`}
          </ExternalLink>
        </div>
        <div className="row-meta">
          {item.type && (
            <span className="type-label">
              <i style={{ background: typeColor(item.type) }} />
              {item.type}
            </span>
          )}
          {item.iteration && (
            <span title={item.iteration}>
              <IconCalendar size={12} />
              {lastSegment(item.iteration)}
            </span>
          )}
          {extras.map(([key, value]) => (
            <span key={key} className="row-extra">
              {key}: <b>{String(value)}</b>
            </span>
          ))}
        </div>
      </div>
      <Pill text={item.state} />
      <Person name={item.assignedTo} />
    </div>
  );
}

export function WorkItemList({ items }: { items: WorkItemRow[] }): React.JSX.Element {
  const { visible, more } = useLimited(items);
  return (
    <>
      <div className="data-list">
        {visible.map((item) => (
          <WorkItemLine key={item.id} item={item} />
        ))}
      </div>
      {more}
    </>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }): React.JSX.Element {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  );
}
