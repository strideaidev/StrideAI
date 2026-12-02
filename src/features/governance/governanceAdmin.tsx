// The administrators' side of governance, shown only in Settings: requests for more usage and the activity log.
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { AdoProject, workItemUrl } from "../../platform/ado";
import { saveFile, toCsv } from "../../lib/files";
import { ActivityRow, loadActivity, loadRequests, saveRequest, suggestedExtra, UsageRequest } from "./governance";
import { getLanguage, t } from "../../i18n";
import { IconDownload, IconExternal } from "../../chat/icons";
import { friendlyText } from "../../chat/friendlyError";
import {
  ACTION_KINDS,
  ActionKind,
  addExtra,
  limitFor,
  saveSharedSection,
  SharedSettings,
  teamKey,
  UsageLimit,
  withExtra,
} from "../../settings/settingsStore";
import { monthKey } from "../usage/usage";
import { ACTION_LABELS } from "../usage/usageInsights";
import { amountText, shortDate } from "./governanceUi";

interface RequestsCardProps {
  project: AdoProject;
  shared: SharedSettings;
  onApproved: (shared: SharedSettings) => void;
}

/** Requests for more this month: approve an amount for this month only, or decline. */
export function RequestsCard({ project, shared, onApproved }: RequestsCardProps): React.JSX.Element | null {
  const month = monthKey();
  const [requests, setRequests] = React.useState<UsageRequest[]>();
  const [amounts, setAmounts] = React.useState<Record<string, { cost: string; tokens: string }>>({});
  const [busy, setBusy] = React.useState<string>();
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let active = true;
    void loadRequests(project.id, month).then((loaded) => {
      if (active) setRequests(loaded);
    });
    return () => {
      active = false;
    };
  }, [project.id, month]);

  if (!requests?.length) return null;
  const limitOf = (request: UsageRequest): UsageLimit | undefined =>
    request.teamId
      ? withExtra(shared.limits.teams[request.teamId], shared.extraLimits[teamKey(request.teamId)], month)
      : withExtra(limitFor(shared.limits, request.userId), shared.extraLimits[request.userId], month);
  const draftOf = (request: UsageRequest) => {
    const suggested = suggestedExtra(limitOf(request));
    return (
      amounts[request.id] || {
        cost: suggested.cost ? String(suggested.cost) : "",
        tokens: suggested.tokens ? String(suggested.tokens) : "",
      }
    );
  };
  const amountOf = (request: UsageRequest): UsageLimit => {
    const draft = draftOf(request);
    const limit = limitOf(request);
    const cost = limit?.cost ? Number(draft.cost) : NaN;
    const tokens = limit?.tokens ? Math.round(Number(draft.tokens)) : NaN;
    return { ...(cost > 0 ? { cost } : {}), ...(tokens > 0 ? { tokens } : {}) };
  };
  const decide = async (request: UsageRequest, approve: boolean) => {
    const amount = amountOf(request);
    setBusy(request.id);
    setError("");
    try {
      const user = SDK.getUser();
      const decided = {
        ...request,
        status: approve ? ("approved" as const) : ("declined" as const),
        decidedBy: user.displayName || user.name,
        decidedAt: Date.now(),
        ...(approve ? { extra: amount } : {}),
      };
      if (approve) {
        const key = request.teamId ? teamKey(request.teamId) : request.userId;
        const next = await saveSharedSection(project, (latest) => ({
          ...latest,
          extraLimits: addExtra(latest.extraLimits, key, amount, month),
        }));
        onApproved(next);
      }
      const saved = await saveRequest(project.id, decided, month);
      setRequests((current) => (current || []).map((item) => (item.id === saved.id ? saved : item)));
    } catch (decideError) {
      setError(
        decideError instanceof Error && decideError.message.startsWith("Only Project Administrators")
          ? t("errAdminOnly")
          : friendlyText(decideError),
      );
    } finally {
      setBusy(undefined);
    }
  };
  const open = requests.filter((request) => request.status === "open");
  const decided = requests.filter((request) => request.status !== "open");
  return (
    <section className="card requests-card">
      <h2>
        {t("requestsTitle")}
        {open.length > 0 && <span className="count-badge">{open.length}</span>}
      </h2>
      <p className="hint">{t("requestsHint")}</p>
      {error && (
        <p className="status error" role="alert">
          {error}
        </p>
      )}
      {open.map((request) => {
        const limit = limitOf(request);
        const draft = draftOf(request);
        const amount = amountOf(request);
        const setDraft = (patch: Partial<{ cost: string; tokens: string }>) =>
          setAmounts((current) => ({ ...current, [request.id]: { ...draftOf(request), ...patch } }));
        return (
          <div className="request-row" key={request.id}>
            <div className="request-who">
              <strong>{request.userName}</strong>
              {request.teamName && <span className="type-badge">{t("requestForTeam", { team: request.teamName })}</span>}
              <span className="hint">
                {shortDate(request.at)} · {request.usage}
              </span>
              {request.workItemId && (
                <a href={workItemUrl(project, request.workItemId)} target="_blank" rel="noreferrer">
                  #{request.workItemId} <IconExternal size={12} />
                </a>
              )}
            </div>
            <p className="request-reason">{request.reason}</p>
            {limit ? (
              <div className="request-amounts">
                <span>{t("requestAdd")}</span>
                {limit.cost !== undefined && (
                  <label>
                    <span className="sr-only">{t("requestAddCost")}</span>
                    <span aria-hidden="true">{shared.currency}</span>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="any"
                      value={draft.cost}
                      aria-label={t("requestAddCost")}
                      onChange={(event) => setDraft({ cost: event.target.value })}
                    />
                  </label>
                )}
                {limit.tokens !== undefined && (
                  <label>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="1000"
                      value={draft.tokens}
                      aria-label={t("requestAddTokens")}
                      onChange={(event) => setDraft({ tokens: event.target.value })}
                    />
                    <span>{t("tokensWord")}</span>
                  </label>
                )}
                <span className="hint">{t("requestThisMonth")}</span>
              </div>
            ) : (
              <p className="hint">{t("requestNoLimit")}</p>
            )}
            <div className="request-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!!busy || !(amount.cost || amount.tokens)}
                onClick={() => void decide(request, true)}
              >
                {t("requestApprove")}
              </button>
              <button type="button" className="btn" disabled={!!busy} onClick={() => void decide(request, false)}>
                {t("requestDecline")}
              </button>
            </div>
          </div>
        );
      })}
      {decided.length > 0 && (
        <ul className="request-history">
          {decided.map((request) => (
            <li key={request.id}>
              <strong>{request.userName}</strong>
              {request.teamName ? ` (${request.teamName})` : ""}:{" "}
              {request.status === "approved"
                ? t("requestApprovedBy", { amount: amountText(request.extra || {}, shared.currency), name: request.decidedBy || "" })
                : t("requestDeclinedBy", { name: request.decidedBy || "" })}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const OTHER_KIND = "other";

interface ActivityTabProps {
  project: AdoProject;
  userId: string;
  /** Administrators see everyone's changes; others see their own. */
  isAdmin: boolean;
}

/** Every change StrideAI made in Azure DevOps after someone approved it, with filters and CSV. */
export function ActivityTab({ project, userId, isAdmin }: ActivityTabProps): React.JSX.Element {
  const now = new Date();
  const months = Array.from({ length: 12 }, (_, index) => monthKey(new Date(now.getFullYear(), now.getMonth() - index, 1)));
  const [month, setMonth] = React.useState(months[0]);
  const [loadedRows, setLoadedRows] = React.useState<{ key: string; rows: ActivityRow[] }>();
  const rowsKey = `${project.id}|${month}|${isAdmin}|${userId}`;
  const rows = loadedRows?.key === rowsKey ? loadedRows.rows : undefined;
  const [person, setPerson] = React.useState("");
  const [kind, setKind] = React.useState("");
  const [search, setSearch] = React.useState("");

  React.useEffect(() => {
    let active = true;
    const key = `${project.id}|${month}|${isAdmin}|${userId}`;
    void loadActivity(project.id, month).then((loaded) => {
      if (active) setLoadedRows({ key, rows: isAdmin ? loaded : loaded.filter((row) => row.userId === userId) });
    });
    return () => {
      active = false;
    };
  }, [project.id, month, isAdmin, userId]);

  const monthName = (key: string) =>
    new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString(getLanguage(), { month: "long", year: "numeric" });
  const kindLabel = (value?: ActionKind) => (value ? t(ACTION_LABELS[value]) : t("activityOther"));
  const people = [...new Map((rows || []).map((row) => [row.userId, row.userName])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], getLanguage()),
  );
  const query = search.trim().toLocaleLowerCase(getLanguage());
  const shown = (rows || []).filter(
    (row) =>
      (!person || row.userId === person) &&
      (!kind || (kind === OTHER_KIND ? !row.kind : row.kind === kind)) &&
      (!query ||
        [row.label, row.chat || "", row.userName, ...row.targets.map((target) => target.label)].some((value) =>
          value.toLocaleLowerCase(getLanguage()).includes(query),
        )),
  );
  const when = (at: number) =>
    new Date(at).toLocaleString(getLanguage(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

  const download = () => {
    const header = [
      t("activityWhen"),
      t("activityWho"),
      t("activityWhat"),
      t("activityKind"),
      t("activityCount"),
      t("activityItems"),
      t("activityLinks"),
      t("activityChat"),
    ];
    const body = shown.map((row) => [
      new Date(row.at).toISOString(),
      row.userName,
      `${row.label}${row.partial ? ` (${t("activityPartial")})` : ""}`,
      kindLabel(row.kind),
      row.count,
      row.targets.map((target) => target.label).join("; "),
      row.targets.flatMap((target) => (target.url ? [target.url] : [])).join(" "),
      row.chat || "",
    ]);
    saveFile(new Blob([toCsv([header, ...body])], { type: "text/csv;charset=utf-8" }), `strideai-activity-${month}.csv`);
  };

  return (
    <section className="card activity-card">
      <h2>{t(isAdmin ? "activityTitle" : "activityTitleMine")}</h2>
      <p className="hint">{t(isAdmin ? "activityHint" : "activityHintMine")}</p>
      <div className="activity-filters">
        <select className="input" value={month} aria-label={t("activityMonth")} onChange={(event) => setMonth(event.target.value)}>
          {months.map((key) => (
            <option key={key} value={key}>
              {monthName(key)}
            </option>
          ))}
        </select>
        {isAdmin && (
          <select className="input" value={person} aria-label={t("activityWho")} onChange={(event) => setPerson(event.target.value)}>
            <option value="">{t("activityEveryone")}</option>
            {people.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        <select className="input" value={kind} aria-label={t("activityKind")} onChange={(event) => setKind(event.target.value)}>
          <option value="">{t("activityAllKinds")}</option>
          {ACTION_KINDS.map((item) => (
            <option key={item} value={item}>
              {t(ACTION_LABELS[item])}
            </option>
          ))}
          <option value={OTHER_KIND}>{t("activityOther")}</option>
        </select>
        <input
          className="input"
          type="search"
          value={search}
          placeholder={t("activitySearch")}
          aria-label={t("activitySearch")}
          onChange={(event) => setSearch(event.target.value)}
        />
        <span className="spacer" />
        <button type="button" className="btn" disabled={!shown.length} onClick={download}>
          <IconDownload size={14} />
          {t("activityCsv")}
        </button>
      </div>
      {!rows ? (
        <p className="hint">
          <span className="spinner" /> {t("loading")}
        </p>
      ) : !shown.length ? (
        <p className="hint activity-empty">{rows.length ? t("activityNoMatch") : t("activityEmpty", { month: monthName(month) })}</p>
      ) : (
        <div className="usage-table-wrap">
          <table className="usage-table activity-table">
            <thead>
              <tr>
                <th>{t("activityWhen")}</th>
                {isAdmin && <th>{t("activityWho")}</th>}
                <th>{t("activityWhat")}</th>
                <th>{t("activityItems")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row, index) => (
                <tr key={`${row.userId}-${row.at}-${index}`}>
                  <td className="nowrap">{when(row.at)}</td>
                  {isAdmin && <td>{row.userName}</td>}
                  <td>
                    <span className="activity-kind">{kindLabel(row.kind)}</span>
                    <div>
                      {row.label}
                      {row.partial && <span className="type-badge warning">{t("activityPartial")}</span>}
                    </div>
                    {row.chat && <small className="hint">{t("activityFromChat", { chat: row.chat })}</small>}
                  </td>
                  <td>
                    <ul className="activity-targets">
                      {row.targets.slice(0, 5).map((target) => (
                        <li key={target.label}>
                          {target.url ? (
                            <a href={target.url} target="_blank" rel="noreferrer">
                              {target.label}
                            </a>
                          ) : (
                            target.label
                          )}
                        </li>
                      ))}
                      {row.targets.length > 5 && <li className="hint">{t("activityMore", { count: row.targets.length - 5 })}</li>}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="info-note">{t("activityNote")}</p>
    </section>
  );
}
