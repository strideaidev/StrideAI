import * as React from "react";
import { AdoProject, createWorkItem } from "../../platform/ado";
import { loadRequest, loadRequests, requestIdFor, saveRequest, UsageRequest } from "./governance";
import { getLanguage, t } from "../../i18n";
import { IconAlert, IconClose, IconUsers } from "../../chat/icons";
import { friendlyText } from "../../chat/friendlyError";
import { SharedSettings, teamKey, UsageLimit, withExtra } from "../../settings/settingsStore";
import { formatMoney, formatTokens, loadUsage, monthKey, priceLookup } from "../usage/usage";
import { BudgetAlert, budgetAlerts } from "../usage/usageInsights";

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
export const shortDate = (at: number) => new Date(at).toLocaleDateString(getLanguage(), { month: "short", day: "numeric" });
export function amountText(amount: UsageLimit, currency: string): string {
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
