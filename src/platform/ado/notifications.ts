// Personal notification subscriptions (vso.notification_write): the person's own email alerts, sent by Azure DevOps.
// StrideAI marks every alert it creates with ALERT_PREFIX at the start of its description and only ever turns off, turns
// on or removes alerts that carry it; subscriptions the person or their admins made are never touched.
import { AdoProject, collectionUrl, JSON_HEADERS, request } from "./core";

export const ALERT_PREFIX = "StrideAI: ";
/** At most this many StrideAI alerts per person, follows not counted, so nobody drowns in email. */
export const MAX_ALERTS = 25;
/** At most this many items followed in one go. */
export const MAX_FOLLOWS = 50;

export interface AlertClause {
  logicalOperator?: "And" | "Or";
  fieldName: string;
  operator: string;
  value: string;
}

/** An alert on an Azure DevOps event, narrowed by clauses; groups bracket clauses (1-based, inclusive). */
export interface ExpressionAlert {
  kind: "expression";
  description: string;
  eventType: string;
  clauses: AlertClause[];
  groups?: { start: number; end: number }[];
}

/** Following one work item, the same as its Follow button. */
export interface FollowAlert {
  kind: "follow";
  description: string;
  workItemId: number;
}

export type AlertDefinition = ExpressionAlert | FollowAlert;

export interface Alert {
  id: string;
  /** The description without the StrideAI mark. */
  title: string;
  enabled: boolean;
  follow: boolean;
  /** Where the person edits it in Azure DevOps. */
  editUrl?: string;
}

interface Subscription {
  id: string;
  description?: string;
  status?: string;
  filter?: { type?: string; artifactId?: string };
  _links?: { edit?: { href?: string | null } };
}

function subscriptionsApi(project: AdoProject, path = ""): string {
  return `${collectionUrl(project)}_apis/notification/subscriptions${path}`;
}

export function isStrideAlert(subscription: { description?: string }): boolean {
  return (subscription.description || "").startsWith(ALERT_PREFIX);
}

function toAlert(subscription: Subscription): Alert {
  return {
    id: subscription.id,
    title: (subscription.description || "").slice(ALERT_PREFIX.length),
    enabled: (subscription.status || "enabled").toLowerCase().startsWith("enabled"),
    follow: subscription.filter?.type === "Artifact",
    ...(subscription._links?.edit?.href ? { editUrl: subscription._links.edit.href } : {}),
  };
}

/** The request body Azure DevOps takes for a new subscription; the person is the subscriber and email the channel. */
export function subscriptionBody(project: AdoProject, alert: AlertDefinition): Record<string, unknown> {
  const description = `${ALERT_PREFIX}${alert.description}`.slice(0, 250);
  if (alert.kind === "follow") {
    return {
      description,
      filter: { type: "Artifact", artifactType: "WorkItem", artifactId: String(alert.workItemId) },
      channel: { type: "User" },
    };
  }
  return {
    description,
    filter: {
      type: "Expression",
      eventType: alert.eventType,
      criteria: {
        clauses: alert.clauses.map((clause, index) => ({
          ...(index > 0 ? { logicalOperator: clause.logicalOperator || "And" } : {}),
          fieldName: clause.fieldName,
          operator: clause.operator,
          value: clause.value,
          index: index + 1,
        })),
        groups: (alert.groups || []).map((group) => ({ start: group.start, end: group.end, level: 0 })),
        maxGroupLevel: 0,
      },
    },
    scope: { id: project.id },
    channel: { type: "User" },
  };
}

/** The alerts StrideAI made for the signed-in person, newest first. */
export async function listMyAlerts(project: AdoProject): Promise<Alert[]> {
  const result = await request<{ value?: Subscription[] }>(subscriptionsApi(project, "?api-version=7.1"));
  return (result.value || [])
    .filter(isStrideAlert)
    .map(toAlert)
    .sort((a, b) => Number(b.id) - Number(a.id) || b.id.localeCompare(a.id));
}

export async function createAlert(project: AdoProject, alert: AlertDefinition): Promise<Alert> {
  const created = await request<Subscription>(subscriptionsApi(project, "?api-version=7.1"), {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(subscriptionBody(project, alert)),
  });
  return toAlert(created);
}

/** Reads the subscription again and refuses unless StrideAI made it. */
async function ownAlert(project: AdoProject, id: string): Promise<Subscription> {
  if (!/^[\w.-]{1,80}$/.test(id)) throw new Error("That is not an alert ID.");
  const subscription = await request<Subscription>(subscriptionsApi(project, `/${encodeURIComponent(id)}?api-version=7.1`));
  if (!isStrideAlert(subscription))
    throw new Error("StrideAI only changes alerts it created. Change this one in your Azure DevOps notification settings.");
  return subscription;
}

export async function setAlertEnabled(project: AdoProject, id: string, enabled: boolean): Promise<Alert> {
  await ownAlert(project, id);
  const updated = await request<Subscription>(subscriptionsApi(project, `/${encodeURIComponent(id)}?api-version=7.1`), {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify({ status: enabled ? "enabled" : "disabled" }),
  });
  return toAlert(updated);
}

export async function removeAlert(project: AdoProject, id: string): Promise<void> {
  await ownAlert(project, id);
  await request(subscriptionsApi(project, `/${encodeURIComponent(id)}?api-version=7.1`), { method: "DELETE" });
}
