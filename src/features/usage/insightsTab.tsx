import * as React from "react";
import { AdoProject, listTeamMembers, TeamMember } from "../../platform/ado";
import { BarChart, DonutChart, Heatmap, LineChart, Tile, VisualCard } from "../../chat/charts";
import { alertText, limitedTeams } from "../governance/governanceUi";
import { getLanguage, MessageKey, t } from "../../i18n";
import { safeHref } from "../../lib/safeUrl";
import { IconAlert } from "../../chat/icons";
import { findReport, monthlyReport, publishReport } from "../boards/report";
import { ACTION_KINDS, InsightsSettings, ModelOption, SharedSettings, teamKey, withExtra } from "../../settings/settingsStore";
import { cost, formatMoney, formatTokens, loadUsage, monthKey, priceLookup, teamTotals, UsageDocument } from "./usage";
import {
  ACTION_LABELS,
  actionTotals,
  budgetAlerts,
  dailyTotals,
  daysInMonth,
  forecastLine,
  hoursSaved,
  limitShare,
  modelAnswers,
  peopleInsights,
  PersonInsight,
  runningTotal,
  weekHourMatrix,
  weeklyActive,
} from "./usageInsights";

type PeopleMetric = "answers" | "actions" | "cost" | "activeDays";

interface InsightsTabProps {
  project: AdoProject;
  /** Saved settings with this tab's unsaved edits. */
  shared: SharedSettings;
  options: ModelOption[];
  onChange: (patch: Partial<InsightsSettings>) => void;
}

export function InsightsTab({ project, shared, options, onChange }: InsightsTabProps): React.JSX.Element {
  const now = new Date();
  const thisMonth = monthKey(now);
  const lastMonth = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const [month, setMonth] = React.useState(thisMonth);
  const [teamId, setTeamId] = React.useState("");
  const [ref, setRef] = React.useState("");
  const [metric, setMetric] = React.useState<PeopleMetric>("answers");
  const [docs, setDocs] = React.useState<Record<string, UsageDocument[]>>();
  const [members, setMembers] = React.useState<Record<string, TeamMember[]>>({});
  // Published report per month: its address, null when it isn't in the wiki, undefined while checking.
  const [published, setPublished] = React.useState<Record<string, string | null>>({});
  const [publishing, setPublishing] = React.useState<string>();
  const [publishError, setPublishError] = React.useState("");
  const settings = shared.insights;
  const teamIds = Object.keys(shared.limits.teams);

  React.useEffect(() => {
    let active = true;
    void Promise.all(
      [thisMonth, lastMonth].map(async (key): Promise<[string, string | null]> => [
        key,
        (await findReport(project, key).catch(() => undefined)) ?? null,
      ]),
    ).then((entries) => {
      if (active) setPublished(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [project, thisMonth, lastMonth]);

  React.useEffect(() => {
    let active = true;
    void Promise.all([loadUsage(project.id, thisMonth), loadUsage(project.id, lastMonth)]).then(([current, previous]) => {
      if (active) setDocs({ [thisMonth]: current, [lastMonth]: previous });
    });
    return () => {
      active = false;
    };
  }, [project.id, thisMonth, lastMonth]);

  const teamList = teamIds.join(",");
  const teamName = React.useEffectEvent((id: string) => shared.limits.teams[id]?.name || "");
  React.useEffect(() => {
    let active = true;
    void Promise.all(
      (teamList ? teamList.split(",") : []).map(async (id): Promise<[string, TeamMember[]]> => [
        id,
        await listTeamMembers(project, { id, name: teamName(id) }).catch(() => []),
      ]),
    ).then((entries) => {
      if (active) setMembers(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [project, teamList]);

  const number = (value: number, digits = 0) => new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: digits }).format(value);
  if (!docs)
    return (
      <section className="card">
        <p className="hint">{t("loading")}</p>
      </section>
    );

  const priceOf = priceLookup(shared);
  const currency = shared.currency;
  const money = (value: number) => formatMoney(value, currency);
  const isCurrent = month === thisMonth;
  const elapsed = isCurrent ? now.getDate() : daysInMonth(month);
  const inTeam = (list: UsageDocument[]) => (teamId ? list.filter((doc) => doc.teamId === teamId) : list);
  const selected = inTeam(docs[month] || []);
  const previous = inTeam(docs[lastMonth] || []);
  const advanced = options.find((option) => option.tier === "smart" && cost(1_000_000, 1_000_000, priceOf(option.ref)) !== undefined);
  const daily = dailyTotals(selected, month, priceOf, { ref: ref || undefined, advancedRef: advanced?.ref });
  const priced = daily.some((day) => day.priced);
  const value = (day: { cost: number; tokens: number }) => (priced ? day.cost : day.tokens);
  const format = priced ? money : formatTokens;
  const spent = daily.reduce((sum, day) => sum + value(day), 0);
  const forecast = isCurrent ? forecastLine(daily.map(value), elapsed) : undefined;
  const team = teamId ? withExtra(shared.limits.teams[teamId], shared.extraLimits[teamKey(teamId)], month) : undefined;
  const budget = team ? (priced ? team.cost : team.tokens) : priced && !ref ? settings.budget : undefined;
  const comparison = isCurrent ? dailyTotals(previous, lastMonth, priceOf, { ref: ref || undefined }) : undefined;
  const totals = actionTotals(selected);
  const changes = ACTION_KINDS.reduce((sum, kind) => sum + totals[kind], 0);
  const saved = hoursSaved(totals, settings.minutes);
  const answers = daily.reduce((sum, day) => sum + day.answers, 0);
  const autoSaved = daily.reduce((sum, day) => sum + day.autoSaved, 0);
  const people = peopleInsights(selected, priceOf, settings.minutes).filter((person) => person.answers || person.actions);
  const lastIds = new Set(previous.map((doc) => doc.userId));
  const newPeople = isCurrent ? people.filter((person) => !lastIds.has(person.userId)).length : 0;
  const ranked = [...people].sort((a, b) => metricValue(b, metric) - metricValue(a, metric));
  const nameOf = (person: PersonInsight, index: number) => (settings.hideNames ? t("insightsPerson", { n: index + 1 }) : person.name);
  const dayLabels = daily.map((_, index) => String(index + 1));

  const forecastDetail = forecast ? t("insightsForecast", { value: format(forecast.total) }) : undefined;
  const overBudget = !!(forecast && budget && forecast.total > budget);
  const spendSeries = [
    { name: t(isCurrent ? "seriesThisMonth" : "seriesLastMonth"), values: runningTotal(daily.map(value), elapsed), area: true },
    ...(comparison
      ? [{ name: t("seriesLastMonth"), values: runningTotal(comparison.map(value)).slice(0, daily.length), color: "#9aa5b1" }]
      : []),
    ...(forecast ? [{ name: t("seriesForecast"), values: forecast.values, dashed: true, color: "#e8a200" }] : []),
  ];

  const teamRows = teamIds
    .map((id) => {
      const limit = withExtra(shared.limits.teams[id], shared.extraLimits[teamKey(id)], month) || shared.limits.teams[id];
      const used = teamTotals(docs[month] || [], id, priceOf);
      const share = limitShare(used, limit);
      const projected = share !== undefined && isCurrent && elapsed ? share * (daysInMonth(month) / elapsed) : undefined;
      return { id, name: limit.name, used, share, projected };
    })
    .filter((row) => row.share !== undefined);

  const weeks = weeklyActive(
    inTeam([...(docs[lastMonth] || []), ...(docs[thisMonth] || [])]),
    month === thisMonth ? now : new Date(now.getFullYear(), now.getMonth(), 0),
  );
  const weekLabel = (date: Date) => date.toLocaleDateString(getLanguage(), { day: "numeric", month: "short" });
  const activeIds = new Set(people.map((person) => person.userId));
  const teamAdoption = teamIds
    .filter((id) => members[id]?.length)
    .map((id) => {
      const list = members[id].filter((member) => member.identity?.id);
      const active = list.filter((member) => activeIds.has(member.identity?.id || "")).length;
      return { name: shared.limits.teams[id].name, active, total: list.length };
    });

  const models = modelAnswers(selected);
  const tierOf = (modelRef: string) => options.find((option) => option.ref === modelRef)?.tier;
  const fastAnswers = models.filter((row) => tierOf(row.ref) === "fast").reduce((sum, row) => sum + row.answers, 0);
  const modelTotal = models.reduce((sum, row) => sum + row.answers, 0);
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Date(2024, 0, 1 + index).toLocaleDateString(getLanguage(), { weekday: "short" }),
  );
  const hours = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, "0"));
  const matrix = weekHourMatrix(selected);
  const empty = !answers && !changes;
  const monthName = (key: string) =>
    new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString(getLanguage(), { month: "long", year: "numeric" });
  const publish = async (key: string) => {
    setPublishing(key);
    setPublishError("");
    try {
      const report = monthlyReport({
        month: key,
        docs: docs[key] || [],
        shared,
        options,
        projectName: project.name,
        generated: new Date(),
      });
      const url = await publishReport(project, key, report.markdown);
      setPublished((current) => ({ ...current, [key]: url }));
    } catch (reason) {
      setPublishError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setPublishing(undefined);
    }
  };
  const lastMonthHasData = (docs[lastMonth] || []).some(
    (doc) => Object.keys(doc.models || {}).length || Object.keys(doc.actions || {}).length,
  );
  const monthHasData = (docs[month] || []).some((doc) => Object.keys(doc.models || {}).length || Object.keys(doc.actions || {}).length);
  const alerts = budgetAlerts(docs[thisMonth] || [], {
    month: thisMonth,
    elapsed: now.getDate(),
    priceOf,
    budget: settings.budget,
    teams: limitedTeams(shared, thisMonth),
  });

  return (
    <>
      {alerts.length > 0 && (
        <section className="card alerts-card" role="status">
          <h2>{t("alertsTitle")}</h2>
          <ul>
            {alerts.map((alert) => (
              <li key={`${alert.key}-${alert.unit}`} className={alert.over ? "over" : ""}>
                <IconAlert size={14} />
                {alertText(alert, currency, thisMonth)}
              </li>
            ))}
          </ul>
          <p className="hint">{t("alertsHint")}</p>
        </section>
      )}
      {lastMonthHasData && published[lastMonth] === null && (
        <section className="card report-offer" role="status">
          <div className="grow">
            <strong>{t("reportOfferTitle", { month: monthName(lastMonth) })}</strong>
            <p className="hint">{t("reportOffer")}</p>
          </div>
          <button type="button" className="btn btn-primary" disabled={!!publishing} onClick={() => void publish(lastMonth)}>
            {t("reportPublish")}
          </button>
        </section>
      )}
      <section className="card insights-filters">
        <p className="hint">{t("insightsIntro")}</p>
        <div className="usage-toolbar">
          <div className="chips">
            <button type="button" className={`chip ${month === thisMonth ? "on" : ""}`} onClick={() => setMonth(thisMonth)}>
              {t("usageThisMonth")}
            </button>
            <button type="button" className={`chip ${month === lastMonth ? "on" : ""}`} onClick={() => setMonth(lastMonth)}>
              {t("usageLastMonth")}
            </button>
          </div>
          <span className="spacer" />
          {teamIds.length > 0 && (
            <select
              className="input compact-select"
              value={teamId}
              aria-label={t("teamColumn")}
              onChange={(event) => setTeamId(event.target.value)}
            >
              <option value="">{t("insightsAllTeams")}</option>
              {teamIds.map((id) => (
                <option key={id} value={id}>
                  {shared.limits.teams[id].name}
                </option>
              ))}
            </select>
          )}
          <select
            className="input compact-select"
            value={ref}
            aria-label={t("modelPicker")}
            onChange={(event) => setRef(event.target.value)}
          >
            <option value="">{t("insightsAllModels")}</option>
            {modelAnswers([...(docs[thisMonth] || []), ...(docs[lastMonth] || [])]).map((row) => (
              <option key={row.ref} value={row.ref}>
                {row.label}
              </option>
            ))}
          </select>
        </div>
        <div className="tiles">
          <Tile
            label={t(priced ? "insightsCostSoFar" : "insightsTokensSoFar")}
            value={format(spent)}
            tone={overBudget ? "warning" : undefined}
            detail={
              [forecastDetail, budget ? t("insightsBudgetOf", { value: format(budget) }) : ""].filter(Boolean).join(" · ") || undefined
            }
          />
          <Tile label={t("usageAnswers")} value={number(answers)} />
          <Tile
            label={t("insightsActivePeople")}
            value={number(people.length)}
            detail={isCurrent && newPeople ? t("insightsNewPeople", { count: newPeople }) : undefined}
          />
          <Tile label={t("insightsActions")} value={number(changes)} />
          <Tile label={t("insightsHoursSaved")} value={number(saved, 1)} detail={t("insightsHoursDetail")} />
          {autoSaved > 0 && <Tile label={t("insightsAutoSaved")} value={money(autoSaved)} tone="good" />}
        </div>
        {monthHasData && (
          <div className="report-row">
            <button type="button" className="btn" disabled={!!publishing} onClick={() => void publish(month)}>
              {publishing === month
                ? t("reportPublishing")
                : t(published[month] ? "reportUpdate" : "reportPublishMonth", { month: monthName(month) })}
            </button>
            {safeHref(published[month]) && (
              <a href={safeHref(published[month])} target="_blank" rel="noopener noreferrer">
                {t("reportOpen")}
              </a>
            )}
            <span className="hint">{t("reportWhere", { path: `StrideAI/Reports/${month}` })}</span>
          </div>
        )}
        {publishError && (
          <p className="error-text" role="alert">
            {publishError}
          </p>
        )}
      </section>

      {empty ? (
        <section className="card">
          <p className="hint">{t("insightsEmpty")}</p>
        </section>
      ) : (
        <>
          <VisualCard
            title={t(priced ? "insightsSpendTitle" : "insightsTokensTitle")}
            hint={t("insightsSpendHint")}
            how={`${t("insightsSpendHow")} ${t("insightsLegacy")}`}
            csv={() => [
              [t("insightsDay"), ...spendSeries.map((line) => line.name)],
              ...dayLabels.map((label, index) => [label, ...spendSeries.map((line) => roundTo(line.values[index]))]),
            ]}
          >
            <LineChart
              labels={dayLabels}
              series={spendSeries}
              format={format}
              height={240}
              reference={budget ? { value: budget, label: team ? t("seriesLimit", { team: team.name }) : t("seriesBudget") } : undefined}
            />
          </VisualCard>

          {teamRows.length > 0 && (
            <VisualCard
              title={t("insightsTeamsTitle")}
              hint={t("insightsTeamsHint")}
              how={t("insightsTeamsHow")}
              csv={() => [
                [t("teamColumn"), t("usageCost"), t("usageTokens"), t("insightsUsedShare"), t("seriesForecast")],
                ...teamRows.map((row) => [row.name, roundTo(row.used.cost), row.used.tokens, roundTo(row.share), roundTo(row.projected)]),
              ]}
            >
              <BarChart
                rows={teamRows.map((row) => ({
                  label: row.name,
                  value: row.share || 0,
                  marker: row.projected,
                  color: (row.share || 0) >= 1 ? "#c4314b" : (row.projected || 0) > 1 ? "#e8a200" : undefined,
                  display:
                    row.projected !== undefined
                      ? t("insightsUsedOf", { used: percent(row.share), forecast: percent(row.projected) })
                      : percent(row.share),
                }))}
                format={percent}
                guide={{ value: 1, label: t("limitWord") }}
                markerLabel={isCurrent ? t("insightsForecastMarker") : undefined}
              />
            </VisualCard>
          )}

          <VisualCard
            title={t("insightsPeopleTitle")}
            hint={t("insightsPeopleHint")}
            how={t("insightsPeopleHow")}
            controls={
              <div className="chips">
                {(["answers", "actions", "cost", "activeDays"] as PeopleMetric[])
                  .filter((item) => item !== "cost" || priced)
                  .map((item) => (
                    <button key={item} type="button" className={`chip ${metric === item ? "on" : ""}`} onClick={() => setMetric(item)}>
                      {t(METRIC_LABELS[item])}
                    </button>
                  ))}
              </div>
            }
            csv={() => [
              [t("usagePerson"), t("usageAnswers"), t("metricActions"), t("usageCost"), t("metricActiveDays"), t("insightsHoursSaved")],
              ...ranked.map((person, index) => [
                nameOf(person, index),
                person.answers,
                person.actions,
                roundTo(person.cost),
                person.activeDays,
                roundTo(person.hoursSaved),
              ]),
            ]}
          >
            <BarChart
              rows={ranked.slice(0, 10).map((person, index) => ({
                label: nameOf(person, index),
                value: metricValue(person, metric),
                display: metric === "cost" ? money(person.cost || 0) : number(metricValue(person, metric)),
              }))}
              format={(amount) => number(amount)}
            />
          </VisualCard>

          <VisualCard
            title={t("insightsAdoptionTitle")}
            hint={t("insightsAdoptionHint")}
            how={t("insightsAdoptionHow")}
            csv={() => [[t("insightsWeek"), t("seriesActivePeople")], ...weeks.map((week) => [weekLabel(week.start), week.people])]}
          >
            {weeks.length > 1 ? (
              <LineChart
                labels={weeks.map((week) => weekLabel(week.start))}
                series={[{ name: t("seriesActivePeople"), values: weeks.map((week) => week.people), area: true }]}
                format={(amount) => number(amount)}
                height={180}
              />
            ) : (
              <p className="hint">{t("insightsActivePeopleCount", { count: people.length })}</p>
            )}
            {teamAdoption.length > 0 && (
              <BarChart
                rows={teamAdoption.map((row) => ({
                  label: row.name,
                  value: row.total ? row.active / row.total : 0,
                  display: t("insightsTeamActive", { active: row.active, members: row.total }),
                }))}
                format={percent}
                max={1}
              />
            )}
          </VisualCard>

          <VisualCard
            title={t("insightsImpactTitle")}
            hint={t("insightsImpactHint")}
            how={t("insightsImpactHow")}
            csv={() => [
              [t("insightsChange"), t("insightsCount"), t("insightsMinutesEach"), t("insightsHoursSaved")],
              ...ACTION_KINDS.map((kind) => [
                t(ACTION_LABELS[kind]),
                totals[kind],
                settings.minutes[kind],
                roundTo((totals[kind] * settings.minutes[kind]) / 60),
              ]),
            ]}
          >
            {changes ? (
              <>
                <BarChart
                  rows={ACTION_KINDS.filter((kind) => totals[kind]).map((kind) => ({
                    label: t(ACTION_LABELS[kind]),
                    value: totals[kind],
                    display: `${number(totals[kind])} · ${number((totals[kind] * settings.minutes[kind]) / 60, 1)} h`,
                  }))}
                  format={(amount) => number(amount)}
                />
                {priced && <p className="hint">{t("insightsCostPerChange", { value: money(spent / changes) })}</p>}
              </>
            ) : (
              <p className="hint">{t("insightsNoChanges")}</p>
            )}
          </VisualCard>

          <VisualCard
            title={t("insightsModelsTitle")}
            hint={modelTotal ? t("insightsFastShare", { percent: Math.round((fastAnswers / modelTotal) * 100) }) : undefined}
            how={t("insightsModelsHow")}
            csv={() => [
              [t("modelPicker"), t("usageAnswers"), t("usageTokens")],
              ...models.map((row) => [row.label, row.answers, row.tokens]),
            ]}
          >
            <DonutChart
              slices={models
                .slice(0, 7)
                .map((row) => ({ label: row.label, value: row.answers }))
                .concat(
                  models.length > 7
                    ? [{ label: t("insightsOtherModels"), value: models.slice(7).reduce((sum, row) => sum + row.answers, 0) }]
                    : [],
                )}
              format={(amount) => number(amount)}
              caption={t("usageAnswers")}
            />
          </VisualCard>

          <VisualCard
            title={t("insightsHeatmapTitle")}
            hint={t("insightsHeatmapHint")}
            how={t("insightsHeatmapHow")}
            csv={() => [[t("insightsWeekday"), ...hours], ...matrix.map((row, index) => [weekdays[index], ...row])]}
          >
            <Heatmap rows={weekdays} columns={hours} values={matrix} format={(amount) => number(amount)} />
          </VisualCard>
        </>
      )}

      <section className="card">
        <h2>{t("insightsSettingsTitle")}</h2>
        <div className="field-row">
          <div className="field">
            <label htmlFor="insights-budget">{t("insightsBudget", { currency })}</label>
            <input
              id="insights-budget"
              className="input"
              type="number"
              min="0"
              step="1"
              inputMode="decimal"
              value={settings.budget ?? ""}
              placeholder={t("limitNone")}
              onChange={(event) => {
                const amount = Number(event.target.value);
                onChange({ budget: event.target.value.trim() && Number.isFinite(amount) && amount > 0 ? amount : undefined });
              }}
            />
            <small>{t("insightsBudgetHint")}</small>
          </div>
        </div>
        <label className="check">
          <input type="checkbox" checked={settings.hideNames} onChange={(event) => onChange({ hideNames: event.target.checked })} />
          <span>
            <strong>{t("insightsHideNames")}</strong>
            <small>{t("insightsHideNamesHint")}</small>
          </span>
        </label>
        <h3 className="subheading">{t("insightsMinutes")}</h3>
        <p className="hint">{t("insightsMinutesHint")}</p>
        <div className="minutes-grid">
          {ACTION_KINDS.map((kind) => (
            <label key={kind}>
              <span>{t(ACTION_LABELS[kind])}</span>
              <input
                className="input"
                type="number"
                min="0"
                max="600"
                step="1"
                inputMode="numeric"
                value={settings.minutes[kind]}
                onChange={(event) => {
                  const minutes = Number(event.target.value);
                  if (event.target.value.trim() && Number.isFinite(minutes) && minutes >= 0)
                    onChange({ minutes: { ...settings.minutes, [kind]: Math.min(600, minutes) } });
                }}
              />
            </label>
          ))}
        </div>
      </section>
    </>
  );
}

const METRIC_LABELS: Record<PeopleMetric, MessageKey> = {
  answers: "usageAnswers",
  actions: "metricActions",
  cost: "usageCost",
  activeDays: "metricActiveDays",
};

function metricValue(person: PersonInsight, metric: PeopleMetric): number {
  return metric === "cost" ? person.cost || 0 : person[metric];
}

function percent(value: number | undefined): string {
  return value === undefined ? "–" : `${Math.round(value * 100)}%`;
}

function roundTo(value: number | null | undefined, digits = 4): number | undefined {
  if (value === null || value === undefined || !Number.isFinite(value)) return undefined;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
