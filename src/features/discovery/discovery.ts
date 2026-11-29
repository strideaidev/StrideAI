// Discovery: a topic becomes a list of questions with what is known, what is assumed, and what is still open,
// so a team sees the gaps before anything is built. Selected questions become work items through Intake.

export const MAX_QUESTIONS = 30;
export const STATUSES = ["known", "assumed", "open"] as const;
export type QuestionStatus = (typeof STATUSES)[number];

export interface DiscoveryQuestion {
  id: string;
  /** A theme such as "Users", "Data", "Security"; groups the list. */
  area: string;
  question: string;
  answer: string;
  status: QuestionStatus;
  /** Where the answer came from: a work item, wiki page, document, or "assumption". */
  source?: string;
  url?: string;
}

export interface Discovery {
  topic: string;
  summary: string;
  questions: DiscoveryQuestion[];
}

const text = (value: unknown, max: number) =>
  String(value ?? "")
    .trim()
    .slice(0, max);

export function cleanDiscovery(raw: unknown): { discovery?: Discovery; issues: string[] } {
  const issues: string[] = [];
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const topic = text(source.topic, 120);
  if (!topic) return { issues: ["The topic is missing."] };
  const questions: DiscoveryQuestion[] = [];
  const ids = new Set<string>();
  for (const [index, entry] of (Array.isArray(source.questions) ? source.questions : []).entries()) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const question = text(item.question, 300);
    if (!question) continue;
    let id =
      text(item.id, 40)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "") || `q${index + 1}`;
    let n = 2;
    while (ids.has(id)) id = `${id}-${n++}`;
    ids.add(id);
    const answer = text(item.answer, 1200);
    let status: QuestionStatus = STATUSES.includes(item.status as QuestionStatus)
      ? (item.status as QuestionStatus)
      : answer
        ? "assumed"
        : "open";
    if (!answer && status !== "open") {
      issues.push(`"${question.slice(0, 40)}" has no answer, so it is open.`);
      status = "open";
    }
    const url = typeof item.url === "string" && /^https:\/\//i.test(item.url) ? item.url.slice(0, 500) : undefined;
    questions.push({
      id,
      area: text(item.area, 40) || "General",
      question,
      answer,
      status,
      source: text(item.source, 120) || undefined,
      ...(url ? { url } : {}),
    });
    if (questions.length >= MAX_QUESTIONS) {
      issues.push(`Only the first ${MAX_QUESTIONS} questions are kept.`);
      break;
    }
  }
  if (!questions.length) return { issues: [...issues, "No questions were given."] };
  return { discovery: { topic, summary: text(source.summary, 600), questions }, issues };
}

export function countByStatus(questions: DiscoveryQuestion[]): Record<QuestionStatus, number> {
  const counts: Record<QuestionStatus, number> = { known: 0, assumed: 0, open: 0 };
  for (const question of questions) counts[question.status]++;
  return counts;
}

/** Questions grouped by area, in first-seen order. */
export function groupByArea(questions: DiscoveryQuestion[]): { area: string; questions: DiscoveryQuestion[] }[] {
  const groups = new Map<string, DiscoveryQuestion[]>();
  for (const question of questions) groups.set(question.area, [...(groups.get(question.area) || []), question]);
  return [...groups.entries()].map(([area, items]) => ({ area, questions: items }));
}

/** A wiki page with the whole list, open questions first. */
export function wikiContent(discovery: Discovery): string {
  const counts = countByStatus(discovery.questions);
  const lines = [
    `# ${discovery.topic}`,
    "",
    discovery.summary,
    "",
    `${counts.known} known · ${counts.assumed} assumed · ${counts.open} open`,
    "",
  ];
  for (const group of groupByArea(discovery.questions)) {
    lines.push(`## ${group.area}`, "");
    for (const question of group.questions) {
      const marker = question.status === "known" ? "✅" : question.status === "assumed" ? "⚠️" : "❓";
      lines.push(`- ${marker} **${question.question}**`);
      if (question.answer) lines.push(`  ${question.answer}`);
      if (question.source) lines.push(`  _Source: ${question.url ? `[${question.source}](${question.url})` : question.source}_`);
    }
    lines.push("");
  }
  lines.push(`_Explored with StrideAI on ${new Date().toISOString().slice(0, 10)}._`);
  return lines.filter((line, index, all) => !(line === "" && all[index - 1] === "")).join("\n");
}

/** The message that asks the chat to turn chosen questions into work items. */
export function draftMessage(discovery: Discovery, chosen: DiscoveryQuestion[]): string {
  const lines = chosen.map((question) => `- [${question.status}] ${question.question}${question.answer ? ` — ${question.answer}` : ""}`);
  return `Draft work items from these questions about "${discovery.topic}" with Intake (skip the clarifying questions, use the answers and assumptions below; open questions become spikes or tasks to find out):\n${lines.join("\n")}`;
}
