import { AdoProject, createProjectWiki, findWikiPage, listWikis, Wiki, writeWikiPage } from "../../platform/ado";
import { toCsv } from "../../chat/charts";
import { getLanguage, MessageKey, t } from "../../i18n";
import { ACTION_KINDS, ActionKind, ModelOption, SharedSettings } from "../../settings/settingsStore";
import { cost, formatMoney, formatTokens, priceLookup, teamTotals, UsageDocument } from "../usage/usage";
import { actionTotals, dailyTotals, hoursSaved, limitShare, peopleInsights } from "../usage/usageInsights";

const ACTION_LABELS: Record<ActionKind, MessageKey> = {
  workItemsCreated: "actionWorkItemsCreated",
  workItemsUpdated: "actionWorkItemsUpdated",
  comments: "actionComments",
  reviews: "actionReviews",
  tests: "actionTests",
  code: "actionCode",
  wikiPages: "actionWikiPages",
  pipelines: "actionPipelines",
  planning: "actionPlanning",
};

export const reportPath = (month: string) => `/StrideAI/Reports/${month}`;

/** Text that can't add links, formatting, HTML, math, or table columns in Markdown; spaces are kept. */
export function escapeMarkdown(value: unknown): string {
  return String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[\\|`*_[\]<>#~!$]/g, (char) => `\\${char}`);
}

/** Text for a Markdown table cell: names and labels can't add links, formatting, HTML, math, or break the table. */
export function cell(value: unknown): string {
  return escapeMarkdown(value).trim();
}

const table = (header: string[], rows: unknown[][]) =>
  [
    `| ${header.map(cell).join(" | ")} |`,
    `|${header.map(() => "---").join("|")}|`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ].join("\n");

export interface ReportInput {
  month: string;
  docs: UsageDocument[];
  shared: SharedSettings;
  options: ModelOption[];
  projectName: string;
  generated: Date;
}

/** The month's usage, cost, adoption, and impact as a wiki page, with the per-person data as CSV at the end. */
export function monthlyReport({ month, docs, shared, options, projectName, generated }: ReportInput): {
  markdown: string;
  csv: string;
  empty: boolean;
} {
  const language = getLanguage();
  const number = (value: number, digits = 0) => new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(value);
  const monthName = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(language, {
    month: "long",
    year: "numeric",
  });
  const priceOf = priceLookup(shared);
  const advanced = options.find((option) => option.tier === "smart" && cost(1_000_000, 1_000_000, priceOf(option.ref)) !== undefined);
  const daily = dailyTotals(docs, month, priceOf, { advancedRef: advanced?.ref });
  const priced = daily.some((day) => day.priced);
  const money = (value: number) => formatMoney(value, shared.currency);
  const spent = daily.reduce((sum, day) => sum + (priced ? day.cost : day.tokens), 0);
  const answers = daily.reduce((sum, day) => sum + day.answers, 0);
  const autoSaved = daily.reduce((sum, day) => sum + day.autoSaved, 0);
  const totals = actionTotals(docs);
  const changes = ACTION_KINDS.reduce((sum, kind) => sum + totals[kind], 0);
  const minutes = shared.insights.minutes;
  const saved = hoursSaved(totals, minutes);
  const people = peopleInsights(docs, priceOf, minutes)
    .filter((person) => person.answers || person.actions)
    .sort((a, b) => b.answers - a.answers || b.actions - a.actions);
  const nameOf = (index: number) => (shared.insights.hideNames ? t("insightsPerson", { n: index + 1 }) : people[index].name);
  const budget = priced ? shared.insights.budget : undefined;

  const models = new Map<string, { label: string; answers: number; tokens: number; cost?: number }>();
  for (const doc of docs) {
    for (const [ref, model] of Object.entries(doc.models || {})) {
      const row = models.get(ref) || {
        label: options.find((option) => option.ref === ref)?.label || model.label || ref,
        answers: 0,
        tokens: 0,
      };
      row.answers += model.answers || 0;
      row.tokens += (model.input || 0) + (model.output || 0);
      const value = cost(model.input || 0, model.output || 0, priceOf(ref));
      if (value !== undefined) row.cost = (row.cost || 0) + value;
      models.set(ref, row);
    }
  }
  const teams = Object.entries(shared.limits.teams).map(([id, limit]) => {
    const used = teamTotals(docs, id, priceOf);
    const share = limitShare(used, limit);
    return [
      limit.name,
      used.cost !== undefined ? money(used.cost) : "–",
      formatTokens(used.tokens),
      [limit.cost ? money(limit.cost) : "", limit.tokens ? formatTokens(limit.tokens) : ""].filter(Boolean).join(" / ") || "–",
      share !== undefined ? `${number(share * 100)}%` : "–",
    ];
  });

  const csvRows = [
    [t("usagePerson"), t("usageAnswers"), t("metricActions"), t("usageCost"), t("metricActiveDays"), t("insightsHoursSaved")],
    ...people.map((person, index) => [
      nameOf(index),
      person.answers,
      person.actions,
      person.cost === undefined ? undefined : Math.round(person.cost * 100) / 100,
      person.activeDays,
      Math.round(person.hoursSaved * 10) / 10,
    ]),
  ];
  // The CSV goes into a code block, so backticks can't close it early.
  const csv = toCsv(csvRows)
    .replace(/^\uFEFF/, "")
    .replace(/`/g, "'");

  const summary: unknown[][] = [
    [
      priced ? t("reportCost") : t("reportTokens"),
      `${priced ? money(spent) : formatTokens(spent)}${budget ? ` (${t("reportBudget", { value: money(budget) })})` : ""}`,
    ],
    [t("usageAnswers"), number(answers)],
    [t("insightsActivePeople"), number(people.length)],
    [t("insightsActions"), number(changes)],
    [t("reportHoursSaved"), number(saved, 1)],
    ...(autoSaved > 0 ? [[t("insightsAutoSaved"), money(autoSaved)]] : []),
  ];
  const markdown = [
    `# ${t("reportTitle", { month: monthName })}`,
    "",
    t("reportIntro", {
      project: projectName,
      month: monthName,
      date: generated.toLocaleDateString(language, { day: "numeric", month: "long", year: "numeric" }),
    }),
    "",
    `## ${t("reportSummary")}`,
    "",
    table([t("reportMetric"), t("reportValue")], summary),
    ...(teams.length
      ? [
          "",
          `## ${t("reportTeams")}`,
          "",
          table([t("teamColumn"), t("usageCost"), t("usageTokens"), t("limitWord"), t("insightsUsedShare")], teams),
        ]
      : []),
    ...(models.size
      ? [
          "",
          `## ${t("reportModels")}`,
          "",
          table(
            [t("reportModel"), t("usageAnswers"), t("usageTokens"), t("usageCost")],
            [...models.values()]
              .sort((a, b) => b.answers - a.answers)
              .map((row) => [row.label, number(row.answers), formatTokens(row.tokens), row.cost === undefined ? "–" : money(row.cost)]),
          ),
        ]
      : []),
    ...(changes
      ? [
          "",
          `## ${t("reportChanges")}`,
          "",
          table(
            [t("reportChange"), t("reportCount"), t("insightsHoursSaved")],
            ACTION_KINDS.filter((kind) => totals[kind]).map((kind) => [
              t(ACTION_LABELS[kind]),
              number(totals[kind]),
              number((totals[kind] * (minutes[kind] || 0)) / 60, 1),
            ]),
          ),
        ]
      : []),
    ...(people.length
      ? [
          "",
          `## ${t("reportPeople")}`,
          "",
          table(
            [t("usagePerson"), t("usageAnswers"), t("metricActions"), t("usageCost"), t("metricActiveDays")],
            people.map((person, index) => [
              nameOf(index),
              number(person.answers),
              number(person.actions),
              person.cost === undefined ? "–" : money(person.cost),
              number(person.activeDays),
            ]),
          ),
        ]
      : []),
    "",
    `## ${t("reportHow")}`,
    "",
    t("reportHowText"),
    "",
    `## ${t("reportData")}`,
    "",
    "```csv",
    csv,
    "```",
    "",
  ].join("\n");
  return { markdown, csv, empty: !answers && !changes };
}

export async function projectWiki(project: AdoProject, create: boolean): Promise<Wiki | undefined> {
  const wikis = await listWikis(project);
  return wikis.find((wiki) => wiki.type === "projectWiki") || (create ? createProjectWiki(project) : undefined);
}

/** The address of the month's published report, or undefined when it isn't in the wiki. */
export async function findReport(project: AdoProject, month: string): Promise<string | undefined> {
  const wiki = await projectWiki(project, false).catch(() => undefined);
  if (!wiki) return undefined;
  const page = await findWikiPage(project, wiki, reportPath(month)).catch(() => undefined);
  return page ? page.remoteUrl || "" : undefined;
}

/** Creates or replaces the month's report page in the project wiki and returns its address. */
export async function publishReport(project: AdoProject, month: string, markdown: string): Promise<string> {
  const wiki = await projectWiki(project, true);
  if (!wiki) throw new Error("The project wiki could not be created.");
  const saved = await writeWikiPage(project, wiki, reportPath(month), markdown);
  return saved.remoteUrl || "";
}
