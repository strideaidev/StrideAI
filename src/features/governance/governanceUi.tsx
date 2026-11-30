import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { AdoProject, createWorkItem, workItemUrl } from "../../platform/ado";
import { saveFile, toCsv } from "../../chat/charts";
import {
  ActivityRow,
  loadActivity,
  loadRequest,
  loadRequests,
  requestIdFor,
  saveRequest,
  suggestedExtra,
  UsageRequest,
} from "./governance";
import { getLanguage, t } from "../../i18n";
import { IconAlert, IconClose, IconDownload, IconExternal, IconUsers } from "../../chat/icons";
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
import { formatMoney, formatTokens, loadUsage, monthKey, priceLookup } from "../usage/usage";
import { ACTION_LABELS, BudgetAlert, budgetAlerts } from "../usage/usageInsights";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const shortDate = (at: number) => new Date(at).toLocaleDateString(getLanguage(), { month: "short", day: "numeric" });
function amountText(amount: UsageLimit, currency: string): string {
  return [amount.cost ? formatMoney(amount.cost, currency) : "", amount.tokens ? `${formatTokens(amount.tokens)} ${t("tokensWord")}` : ""]
    .filter(Boolean)
    .join(" · ");
}

interface RequestMoreProps {
  project: AdoProject;
  userId: string;
  userName: string;
  /** Set when the team's limit is the one reached. */
  team?: { id: string; name: string };
  /** Usage against the limit, such as "$20.00 / $20.00". */
  usage: string;
  /** Work item type to create with the request, when administrators chose one. */
  requestType?: string;
  /** Called when an administrator approves while this page is open, so the new limit can be read. */
  onApproved: () => void;
}

/** "Ask for more" under the limit message, and what became of the request. */
export function RequestMore({
  project,
  userId,
  userName,
  team,
  usage,
  requestType,
  onApproved,
}: RequestMoreProps): React.JSX.Element | null {
  const id = requestIdFor(userId, team?.id);
  // undefined while loading, null when this month has no request.
  const [request, setRequest] = React.useState<UsageRequest | null>();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const notifyApproved = React.useEffectEvent(() => onApproved());

  React.useEffect(() => {
    let active = true;
    let wasOpen = false;
    const load = () =>
      loadRequest(project.id, id).then((found) => {
        if (!active) return;
        setRequest(found || null);
        if (wasOpen && found?.status === "approved") notifyApproved();
        wasOpen = found?.status === "open";
      });
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [project.id, id]);

  const submit = async () => {
    const text = reason.trim();
    if (!text || busy) return;
    setBusy(true);
    setError("");
    try {
      let workItemId: number | undefined;
      if (requestType) {
        const item = await createWorkItem(project, {
          type: requestType,
          fields: {
            "System.Title": t("requestItemTitle", { name: userName }),
            "System.Description": `<p>${escapeHtml(text)}</p><p>${escapeHtml(usage)}</p>`,
            "System.Tags": "StrideAI",
          },
        }).catch(() => undefined);
        workItemId = item?.id;
      }
      const saved = await saveRequest(project.id, {
        id,
        userId,
        userName,
        ...(team ? { teamId: team.id, teamName: team.name } : {}),
        reason: text,
        usage,
        at: Date.now(),
        status: "open",
        ...(workItemId ? { workItemId } : {}),
      });
      setRequest(saved);
      setOpen(false);
      setReason("");
    } catch (reasonError) {
      setError(friendlyText(reasonError));
    } finally {
      setBusy(false);
    }
  };

  if (request === undefined) return null;
  if (request?.status === "open") {
    return (
      <p className="request-state">
        {t(team ? "requestSentTeam" : "requestSent", { date: shortDate(request.at), team: team?.name || "" })}
      </p>
    );
  }
  if (open) {
    return (
      <div className="request-form">
        <label htmlFor="request-reason">{t(team ? "requestReasonTeam" : "requestReason", { team: team?.name || "" })}</label>
        <textarea
          id="request-reason"
          className="textarea"
          rows={2}
          maxLength={500}
          value={reason}
          placeholder={t("requestReasonPlaceholder")}
          onChange={(event) => setReason(event.target.value)}
          autoFocus
        />
        {error && (
          <span className="status error" role="alert">
            {error}
          </span>
        )}
        <div className="request-actions">
          <button type="button" className="btn btn-primary" disabled={!reason.trim() || busy} onClick={() => void submit()}>
            {t("requestSend")}
          </button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setOpen(false)}>
            {t("requestCancel")}
          </button>
        </div>
      </div>
    );
  }
  return (
    <p className="request-state">
      {request?.status === "declined" && <span>{t("requestDeclined", { name: request.decidedBy || "" })} </span>}
      <button type="button" className="link-button" onClick={() => setOpen(true)}>
        {t(request ? "requestAgain" : "requestMore")}
      </button>
    </p>
  );
}

const DISMISSED = "strideai:dismissed:";

function dismissedKeys(projectId: string, month: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(`${DISMISSED}${projectId}:${month}`) || "[]") as unknown;
    return Array.isArray(saved) ? saved.filter((key): key is string => typeof key === "string") : [];
  } catch {
    return [];
  }
}

/** One sentence about a budget or limit that this month's pace will pass, or has passed. */
export function alertText(alert: BudgetAlert, currency: string, month: string): string {
  const amount = (value: number) => (alert.unit === "cost" ? formatMoney(value, currency) : `${formatTokens(value)} ${t("tokensWord")}`);
  const values = { team: alert.team || "", used: amount(alert.used), forecast: amount(alert.forecast), budget: amount(alert.budget) };
  if (alert.over) return t(alert.team ? "alertTeamOver" : "alertProjectOver", values);
  const date = alert.reachDay
    ? new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, alert.reachDay).toLocaleDateString(getLanguage(), {
        month: "short",
        day: "numeric",
      })
    : "";
  return t(alert.team ? "alertTeamForecast" : "alertProjectForecast", { ...values, date });
}

/** The teams with a limit, raised by anything approved for `month`. */
export function limitedTeams(shared: SharedSettings, month: string): { id: string; name: string; limit: UsageLimit }[] {
  return Object.entries(shared.limits.teams).flatMap(([id, team]) => {
    const limit = withExtra(team, shared.extraLimits[teamKey(id)], month);
    return limit && (limit.cost || limit.tokens) ? [{ id, name: team.name, limit }] : [];
  });
}

interface AdminNoticesProps {
  project: AdoProject;
  shared: SharedSettings;
  onOpen: (tab: "usage" | "insights") => void;
}

/** For StrideAI managers above the chat: requests waiting for them, and budgets this month's pace will pass. */
export function AdminNotices({ project, shared, onOpen }: AdminNoticesProps): React.JSX.Element | null {
  const month = monthKey();
  const [open, setOpen] = React.useState(0);
  const [alerts, setAlerts] = React.useState<BudgetAlert[]>([]);
  const [dismissed, setDismissed] = React.useState(() => dismissedKeys(project.id, month));
  const priceOf = React.useMemo(() => priceLookup(shared), [shared]);

  React.useEffect(() => {
    let active = true;
    void loadRequests(project.id, month).then((requests) => {
      if (active) setOpen(requests.filter((request) => request.status === "open").length);
    });
    void loadUsage(project.id, month).then((docs) => {
      if (!active) return;
      setAlerts(
        budgetAlerts(docs, {
          month,
          elapsed: new Date().getDate(),
          priceOf,
          budget: shared.insights.budget,
          teams: limitedTeams(shared, month),
        }),
      );
    });
    return () => {
      active = false;
    };
  }, [project.id, month, shared, priceOf]);

  const dismiss = (keys: string[]) => {
    const next = [...dismissed, ...keys];
    setDismissed(next);
    try {
      localStorage.setItem(`${DISMISSED}${project.id}:${month}`, JSON.stringify(next));
    } catch {
      // Without storage the notice comes back next time.
    }
  };
  // One line for budgets, however many there are: the worst one, and how many more Insights shows.
  const alertKey = (alert: BudgetAlert) => `${alert.key}-${alert.unit}-${alert.over ? "over" : "pace"}`;
  const shownAlerts = alerts.filter((alert) => !dismissed.includes(alertKey(alert)));
  const more = shownAlerts.length - 1;
  const notices = [
    ...(open && !dismissed.includes(`requests-${open}`)
      ? [
          {
            keys: [`requests-${open}`],
            icon: <IconUsers size={15} />,
            text: t(open === 1 ? "noticeRequestsOne" : "noticeRequests", { count: open }),
            action: t("noticeReview"),
            tab: "usage" as const,
          },
        ]
      : []),
    ...(shownAlerts.length
      ? [
          {
            keys: shownAlerts.map(alertKey),
            icon: <IconAlert size={15} />,
            action: t("noticeInsights"),
            tab: "insights" as const,
            text: `${alertText(shownAlerts[0], shared.currency, month)}${more > 0 ? ` ${t(more === 1 ? "alertsMoreOne" : "alertsMore", { count: more })}` : ""}`,
          },
        ]
      : []),
  ];
  if (!notices.length) return null;
  return (
    <div className="admin-notices">
      {notices.map((notice) => (
        <div className="admin-notice" key={notice.keys.join("+")} role="status">
          {notice.icon}
          <span className="grow">{notice.text}</span>
          <button type="button" className="link-button" onClick={() => onOpen(notice.tab)}>
            {notice.action}
          </button>
          <button
            type="button"
            className="icon-button small"
            aria-label={t("noticeDismiss")}
            title={t("noticeDismiss")}
            onClick={() => dismiss(notice.keys)}
          >
            <IconClose size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}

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
