import * as React from "react";
import {
  cost,
  formatTokens,
  limitStatus,
  limitUsageText,
  loadUsage,
  monthKey,
  PersonTotals,
  personTotals,
  priceLookup,
  summarizeUsage,
  teamTotals,
  UsageDocument,
} from "../features/usage/usage";
import { getLanguage, t } from "../i18n";
import { AdoProject, listMyTeams } from "../platform/ado";
import {
  limitFor,
  limitTeamFor,
  ModelOption,
  modelRef,
  PersonLimit,
  SharedSettings,
  teamKey,
  UsageLimit,
  UsageLimits,
  withExtra,
} from "./settingsStore";
import { meter, positiveNumber } from "./limitWidgets";
import { TeamLimits } from "./teamLimits";

interface UsageCardProps {
  project: AdoProject;
  userId: string;
  isAdmin: boolean;
  options: ModelOption[];
  shared: SharedSettings;
  /** Work item types, for the type of work item created with each request. */
  types?: string[];
  currency: string;
  onCurrency?: (currency: string) => void;
  onPrice?: (ref: string, field: "inputPrice" | "outputPrice", value: number | undefined) => void;
  onLimits?: (limits: UsageLimits) => void;
}

/** Tokens and estimated cost per model and per person; administrators see the whole project and set monthly limits. */
export function UsageCard({
  project,
  userId,
  isAdmin,
  options,
  shared,
  types,
  currency,
  onCurrency,
  onPrice,
  onLimits,
}: UsageCardProps): React.JSX.Element {
  const thisMonth = monthKey();
  const lastMonth = monthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1));
  const [month, setMonth] = React.useState(thisMonth);
  const [editing, setEditing] = React.useState<string>();
  const [loadedUsage, setLoadedUsage] = React.useState<{ key: string; docs: UsageDocument[] }>();
  const usageKey = `${project.id}|${month}`;
  const docs = loadedUsage?.key === usageKey ? loadedUsage.docs : undefined;
  React.useEffect(() => {
    let active = true;
    void loadUsage(project.id, month).then((loaded) => {
      if (active) setLoadedUsage({ key: `${project.id}|${month}`, docs: loaded });
    });
    return () => {
      active = false;
    };
  }, [project.id, month]);

  const [myTeamIds, setMyTeamIds] = React.useState<string[]>([]);
  const hasTeamLimits = Object.keys(shared.limits.teams).length > 0;
  React.useEffect(() => {
    if (isAdmin || !hasTeamLimits) return undefined;
    let active = true;
    listMyTeams(project)
      .then((teams) => {
        if (active) setMyTeamIds(teams.map((team) => team.id));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [project, isAdmin, hasTeamLimits]);

  const priceOf = (ref: string) => {
    for (const connection of shared.connections) {
      const model = connection.models.find((entry) => modelRef(connection.id, entry.id) === ref);
      if (model) return model;
    }
    return undefined;
  };
  const used = summarizeUsage((docs || []).filter((doc) => isAdmin || doc.userId === userId));
  const rows = [
    ...options.map(
      (option) =>
        used.find((row) => row.ref === option.ref) || { ref: option.ref, label: option.label, answers: 0, input: 0, output: 0, people: 0 },
    ),
    ...used.filter((row) => !options.some((option) => option.ref === row.ref)),
  ];
  const format = (value: number, digits = 0) => new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: digits }).format(value);
  const money = (value: number | undefined) =>
    value === undefined
      ? "–"
      : `${currency}${new Intl.NumberFormat(getLanguage(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;
  const rowCost = (row: { ref: string; input: number; output: number }) => cost(row.input, row.output, priceOf(row.ref));
  const total = rows.reduce((sum, row) => sum + (rowCost(row) || 0), 0);
  const anyPrice = rows.some((row) => rowCost(row) !== undefined);
  const advanced = options.find((option) => option.tier === "smart" && cost(1_000_000, 1_000_000, priceOf(option.ref)) !== undefined);
  const saved = advanced
    ? rows.reduce((sum, row) => {
        const input = row.autoFastInput || 0;
        const output = row.autoFastOutput || 0;
        if (!input && !output) return sum;
        return sum + ((cost(input, output, priceOf(advanced.ref)) || 0) - (cost(input, output, priceOf(row.ref)) || 0));
      }, 0)
    : 0;
  const autoAnswers = rows.reduce((sum, row) => sum + (row.autoFastAnswers || 0), 0);
  const people = new Set((docs || []).filter((doc) => isAdmin || doc.userId === userId).map((doc) => doc.userId)).size;

  const limits = shared.limits;
  const prices = priceLookup(shared);
  const tokensWord = t("tokensWord");
  const limitText = (limit?: UsageLimit) =>
    !limit
      ? "–"
      : [limit.cost ? money(limit.cost) : "", limit.tokens ? `${formatTokens(limit.tokens)} ${tokensWord}` : ""]
          .filter(Boolean)
          .join(" · ");
  const visibleDocs = (docs || []).filter((doc) => isAdmin || doc.userId === userId);
  const personRows: PersonTotals[] = [
    ...visibleDocs.map((doc) => personTotals(doc, prices)),
    ...(isAdmin ? Object.entries(limits.people) : [])
      .filter(([id]) => !visibleDocs.some((doc) => doc.userId === id))
      .map(([id, person]): PersonTotals => ({ userId: id, userName: person.name, answers: 0, tokens: 0, partialCost: false })),
  ].sort((a, b) => (b.cost || 0) - (a.cost || 0) || b.tokens - a.tokens);
  const myRow = personRows.find((row) => row.userId === userId) || { tokens: 0, cost: 0 };
  const myLimit = withExtra(limitFor(limits, userId), shared.extraLimits[userId], month);
  const myStatus = limitStatus(myRow, myLimit);
  const myTeamId = limitTeamFor(limits, userId, myTeamIds);
  const myTeam = myTeamId ? withExtra(limits.teams[myTeamId], shared.extraLimits[teamKey(myTeamId)], month) : undefined;
  const ownDoc = (docs || []).find((doc) => doc.userId === userId);
  const myTeamTotals = myTeamId ? teamTotals(docs || [], myTeamId, prices, ownDoc && { ...ownDoc, teamId: myTeamId }) : undefined;
  const myTeamStatus = myTeam && myTeamTotals ? limitStatus(myTeamTotals, myTeam) : undefined;
  const anyModelPrice = options.some((option) => cost(1, 1, priceOf(option.ref)) !== undefined);
  const anyCostLimit =
    !!limits.everyone.cost || [...Object.values(limits.people), ...Object.values(limits.teams)].some((limit) => limit.cost);
  const setLimits = (patch: Partial<UsageLimits>) => onLimits?.({ ...limits, ...patch });
  const setPerson = (row: PersonTotals, patch: Partial<PersonLimit> | null) => {
    const next = { ...limits.people };
    if (patch === null) delete next[row.userId];
    else next[row.userId] = { ...next[row.userId], ...patch, name: row.userName || next[row.userId]?.name || row.userId };
    setLimits({ people: next });
  };
  const priceInput = (row: { ref: string }, field: "inputPrice" | "outputPrice") => {
    const model = priceOf(row.ref);
    if (!model || !onPrice) return null;
    return (
      <input
        className="input price-input"
        type="number"
        min="0"
        step="0.01"
        inputMode="decimal"
        value={model[field] ?? ""}
        aria-label={t(field === "inputPrice" ? "priceIn" : "priceOut")}
        onChange={(event) => onPrice(row.ref, field, event.target.value === "" ? undefined : Math.max(0, Number(event.target.value)))}
      />
    );
  };

  return (
    <section className="card">
      <h2>{t(isAdmin ? "usageTitle" : "usageMineTitle")}</h2>
      <p className="hint">{t(isAdmin ? "usageHint" : "usageMineHint")}</p>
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
        {onCurrency && (
          <label className="currency-field">
            {t("usageCurrency")}
            <input className="input" value={currency} maxLength={4} onChange={(event) => onCurrency(event.target.value)} />
          </label>
        )}
      </div>
      {!docs ? (
        <p className="hint">{t("loading")}</p>
      ) : (
        <>
          <div className="usage-table-wrap">
            <table className="usage-table">
              <thead>
                <tr>
                  <th>{t("modelPicker")}</th>
                  <th>{t("usageAnswers")}</th>
                  <th>{t("usageTokensIn")}</th>
                  <th>{t("usageTokensOut")}</th>
                  <th>{t("usageCost")}</th>
                  {onPrice && <th>{t("priceIn")}</th>}
                  {onPrice && <th>{t("priceOut")}</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.ref}>
                    <td>
                      {row.label}
                      {row.estimated ? (
                        <span className="muted-inline" title={t("usageEstimated")}>
                          {" "}
                          ~
                        </span>
                      ) : null}
                    </td>
                    <td>{format(row.answers)}</td>
                    <td>{format(row.input)}</td>
                    <td>{format(row.output)}</td>
                    <td>{money(rowCost(row))}</td>
                    {onPrice && <td>{priceInput(row, "inputPrice")}</td>}
                    {onPrice && <td>{priceInput(row, "outputPrice")}</td>}
                  </tr>
                ))}
              </tbody>
              {anyPrice && (
                <tfoot>
                  <tr>
                    <td colSpan={4}>{t("usageTotal")}</td>
                    <td>{money(total)}</td>
                    {onPrice && <td colSpan={2} />}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {autoAnswers > 0 && (
            <p className="info-note">
              {saved > 0 && advanced
                ? t("usageSaved", { count: autoAnswers, amount: money(saved), model: advanced.label })
                : t("usageAutoCount", { count: autoAnswers })}
            </p>
          )}
          {rows.some((row) => row.estimated) && <p className="hint">~ {t("usageEstimated")}</p>}

          {!isAdmin && month === thisMonth && myLimit && myStatus && (
            <div className="my-limit">
              <span>{t("usageMyLimit")}</span>
              <span className="muted-inline">{limitUsageText(myRow, myLimit, currency, tokensWord)}</span>
              {meter(myStatus.ratio)}
            </div>
          )}
          {!isAdmin && month === thisMonth && myTeam && myTeamTotals && myTeamStatus && (
            <div className="my-limit">
              <span>{t("myTeamLimit", { team: myTeam.name })}</span>
              <span className="muted-inline">{limitUsageText(myTeamTotals, myTeam, currency, tokensWord)}</span>
              {meter(myTeamStatus.ratio)}
            </div>
          )}

          {isAdmin && (
            <>
              <h3 className="subheading">{t("usageByPerson")}</h3>
              {personRows.length ? (
                <div className="usage-table-wrap">
                  <table className="usage-table people-table">
                    <thead>
                      <tr>
                        <th>{t("usagePerson")}</th>
                        <th>{t("usageAnswers")}</th>
                        <th>{t("usageTokens")}</th>
                        <th>{t("usageCost")}</th>
                        <th>{t("usageLimit")}</th>
                        <th>{t("usageUsed")}</th>
                        {onLimits && <th />}
                      </tr>
                    </thead>
                    <tbody>
                      {personRows.map((row) => {
                        const own = limits.people[row.userId];
                        const extra = shared.extraLimits[row.userId]?.month === month ? shared.extraLimits[row.userId] : undefined;
                        const limit = withExtra(limitFor(limits, row.userId), extra, month);
                        const status = limitStatus(row, limit);
                        const usesDefault = !!limit && !own?.cost && !own?.tokens;
                        return (
                          <React.Fragment key={row.userId}>
                            <tr className={status?.reached ? "over" : undefined}>
                              <td>{row.userName || row.userId}</td>
                              <td>{format(row.answers)}</td>
                              <td>{formatTokens(row.tokens)}</td>
                              <td>
                                {row.cost === undefined ? "–" : money(row.cost)}
                                {row.partialCost ? (
                                  <span className="muted-inline" title={t("usagePartialCost")}>
                                    {" "}
                                    ~
                                  </span>
                                ) : null}
                              </td>
                              <td>
                                {own?.exempt ? t("limitNone") : limitText(limit)}
                                {usesDefault ? <span className="muted-inline"> · {t("limitDefaultTag")}</span> : null}
                                {extra && limit && !own?.exempt ? (
                                  <span className="muted-inline"> · {t("limitExtraTag", { amount: limitText(extra) })}</span>
                                ) : null}
                              </td>
                              <td>{status ? meter(status.ratio) : "–"}</td>
                              {onLimits && (
                                <td>
                                  <button
                                    type="button"
                                    className="link-button"
                                    onClick={() => setEditing(editing === row.userId ? undefined : row.userId)}
                                  >
                                    {editing === row.userId ? t("limitDone") : t("limitChange")}
                                  </button>
                                </td>
                              )}
                            </tr>
                            {onLimits && editing === row.userId && (
                              <tr className="limit-editor">
                                <td colSpan={7}>
                                  <div className="limit-editor-fields">
                                    <label>
                                      {t("limitCostLabel", { currency })}
                                      <input
                                        className="input"
                                        type="number"
                                        min="0"
                                        step="1"
                                        inputMode="decimal"
                                        value={own?.cost ?? ""}
                                        disabled={own?.exempt}
                                        placeholder={limits.everyone.cost ? String(limits.everyone.cost) : t("limitNone")}
                                        onChange={(event) => setPerson(row, { cost: positiveNumber(event.target.value) })}
                                      />
                                    </label>
                                    <label>
                                      {t("limitTokensLabel")}
                                      <input
                                        className="input"
                                        type="number"
                                        min="0"
                                        step="100000"
                                        inputMode="numeric"
                                        value={own?.tokens ?? ""}
                                        disabled={own?.exempt}
                                        placeholder={limits.everyone.tokens ? String(limits.everyone.tokens) : t("limitNone")}
                                        onChange={(event) => setPerson(row, { tokens: positiveNumber(event.target.value) })}
                                      />
                                    </label>
                                    <label className="check">
                                      <input
                                        type="checkbox"
                                        checked={!!own?.exempt}
                                        onChange={(event) => setPerson(row, { exempt: event.target.checked || undefined })}
                                      />
                                      <span>{t("limitExempt")}</span>
                                    </label>
                                    {own && (
                                      <button type="button" className="link-button subtle" onClick={() => setPerson(row, null)}>
                                        {t("limitUseDefault")}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="hint">{t("usageNobody")}</p>
              )}
            </>
          )}

          {onLimits && (
            <>
              <h3 className="subheading">{t("limitsTitle")}</h3>
              <p className="hint">{t("limitsHint")}</p>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="limit-cost">{t("limitCostLabel", { currency })}</label>
                  <input
                    id="limit-cost"
                    className="input"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="decimal"
                    value={limits.everyone.cost ?? ""}
                    placeholder={t("limitNone")}
                    onChange={(event) => setLimits({ everyone: { ...limits.everyone, cost: positiveNumber(event.target.value) } })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="limit-tokens">{t("limitTokensLabel")}</label>
                  <input
                    id="limit-tokens"
                    className="input"
                    type="number"
                    min="0"
                    step="100000"
                    inputMode="numeric"
                    value={limits.everyone.tokens ?? ""}
                    placeholder={t("limitNone")}
                    onChange={(event) => setLimits({ everyone: { ...limits.everyone, tokens: positiveNumber(event.target.value) } })}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="limit-action">{t("limitAction")}</label>
                <select
                  id="limit-action"
                  className="input"
                  value={limits.action}
                  onChange={(event) => setLimits({ action: event.target.value === "stop" ? "stop" : "fast" })}
                >
                  <option value="fast">{t("limitActionFast")}</option>
                  <option value="stop">{t("limitActionStop")}</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="request-type">{t("requestTypeLabel")}</label>
                <select
                  id="request-type"
                  className="input"
                  value={limits.requestType || ""}
                  onChange={(event) => setLimits({ requestType: event.target.value || undefined })}
                >
                  <option value="">{t("requestTypeNone")}</option>
                  {[...new Set([...(types || []), ...(limits.requestType ? [limits.requestType] : [])])].map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
                <small className="hint">{t("requestTypeHint")}</small>
              </div>
              {anyCostLimit && !anyModelPrice && <p className="hint warning-text">{t("limitsNeedPrices")}</p>}
              <TeamLimits
                project={project}
                limits={limits}
                extraLimits={shared.extraLimits}
                month={month}
                docs={visibleDocs}
                priceOf={prices}
                currency={currency}
                money={money}
                limitText={limitText}
                onChange={setLimits}
              />
              <p className="info-note">{t("limitsEnforcement")}</p>
            </>
          )}
          {isAdmin && (
            <p className="hint">
              {t("usagePeople", { count: people })} {t("usagePrivacy")}
            </p>
          )}
          {onPrice && <p className="hint">{t("usagePriceHint")}</p>}
        </>
      )}
    </section>
  );
}
