import * as SDK from "azure-devops-extension-sdk";
import { CommonServiceIds } from "./hostServices";
import { configurationOrNothing } from "./sdkConfiguration";
import { ownContribution } from "./contributions";

/** The work item or pull request the chat was opened from. */
export interface AgentFocus {
  kind: "workitem" | "pullrequest";
  id: number;
  /** Short description such as "Bug 123: Login fails" or "!42 Add login (repo Web)". */
  label?: string;
  /** The work item type, such as "User Story"; work items only. */
  type?: string;
}

export type HostMode =
  "hub" | "team" | "quality" | "settings" | "workitem" | "panel" | "box" | "pullrequest" | "boards" | "widget" | "widget-config";

const MODES: HostMode[] = ["team", "quality", "settings", "workitem", "panel", "box", "pullrequest", "boards", "widget", "widget-config"];

export const HOST_MODE: HostMode = (() => {
  const mode = document.body.dataset.mode as HostMode | undefined;
  return mode && MODES.includes(mode) ? mode : "hub";
})();

/** The chat runs inside a work item form page, the side panel opened from the Details box, or a pull request tab. */
export const EMBEDDED = HOST_MODE === "workitem" || HOST_MODE === "panel" || HOST_MODE === "pullrequest";

/** The chat is about one work item: its StrideAI tab, or the side panel opened from its Details box. */
export const ON_WORK_ITEM = HOST_MODE === "workitem" || HOST_MODE === "panel";

/** The full StrideAI page (Chat or Team hub): sidebar, Workbench, Desk. */
export const IS_HUB = HOST_MODE === "hub" || HOST_MODE === "team" || HOST_MODE === "quality";

// Minimal shapes of the host services, so the REST client modules are not bundled.
interface WorkItemFormService {
  getId(): Promise<number>;
  isNew(): Promise<boolean>;
  getFieldValues(fields: string[]): Promise<Record<string, unknown>>;
  addWorkItemRelations(relations: { rel: string; url: string; attributes?: Record<string, unknown> }[]): Promise<void>;
}

interface HostNavigationService {
  getPageRoute(): Promise<{ routeValues?: Record<string, string> }>;
}

/** One-line, length-limited description of the focused item for the prompt and header. */
export function focusLabel(text: string): string | undefined {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean ? (clean.length > 120 ? `${clean.slice(0, 119)}…` : clean) : undefined;
}

/** Reports the work item shown in the form, and again whenever the form switches, saves, or reloads. New, unsaved items report undefined. */
export function watchWorkItemForm(onChange: (focus: AgentFocus | undefined) => void): void {
  let latest = 0;
  const report = async () => {
    const call = ++latest;
    let focus: AgentFocus | undefined;
    try {
      const form = await SDK.getService<WorkItemFormService>("ms.vss-work-web.work-item-form");
      if (!(await form.isNew())) {
        const id = await form.getId();
        const values = await form.getFieldValues(["System.WorkItemType", "System.Title"]).catch(() => ({}) as Record<string, unknown>);
        const type = typeof values["System.WorkItemType"] === "string" ? values["System.WorkItemType"] : "";
        focus = {
          kind: "workitem",
          id,
          label: focusLabel(`${type} ${id}: ${values["System.Title"] || ""}`),
          ...(type ? { type } : {}),
        };
      }
    } catch {
      focus = undefined;
    }
    if (call === latest) onChange(focus);
  };
  SDK.register(SDK.getContributionId(), () => ({
    onLoaded: () => void report(),
    onSaved: () => void report(),
    onRefreshed: () => void report(),
    onReset: () => void report(),
    onUnloaded: () => undefined,
    onFieldChanged: () => undefined,
  }));
  void report();
}

/**
 * Adds a link to the work item open in the form, without saving: it shows among the item's links and the person saves
 * the item to keep it, or discards it. `url` is the linked item's API address.
 */
export async function addLinkToOpenForm(rel: string, url: string): Promise<void> {
  const form = await SDK.getService<WorkItemFormService>("ms.vss-work-web.work-item-form");
  await form.addWorkItemRelations([{ rel, url, attributes: {} }]);
}

/** The pull request shown by the pull request page, from the tab configuration or the page route. */
export async function currentPullRequestId(): Promise<number | undefined> {
  const config = (SDK.getConfiguration() || {}) as { pullRequestId?: unknown };
  let id = Number(config.pullRequestId);
  if (!Number.isSafeInteger(id) || id < 1) {
    try {
      const navigation = await SDK.getService<HostNavigationService>(CommonServiceIds.HostNavigationService);
      const route = await navigation.getPageRoute();
      id = Number(route.routeValues?.parameters ?? route.routeValues?.pullRequestId);
    } catch {
      id = NaN;
    }
  }
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

/** What the Details box hands the side panel: the item, and the action to run on it at once. */
export interface PanelStart {
  workItemId: number;
  type?: string;
  title?: string;
  action?: string;
}

/** The side panel's work item and action, from the configuration the Details box opened it with. */
export function panelStart(): PanelStart | undefined {
  const configuration = configurationOrNothing();
  if (configuration === undefined) return undefined;
  const config = (configuration || {}) as Partial<Record<keyof PanelStart, unknown>>;
  const id = Number(config.workItemId);
  if (!Number.isSafeInteger(id) || id < 1) return undefined;
  const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined);
  const type = text(config.type, 120);
  const title = text(config.title, 300);
  const action = text(config.action, 60);
  return {
    workItemId: id,
    ...(type ? { type } : {}),
    ...(title ? { title } : {}),
    ...(action && /^[a-zA-Z]+$/.test(action) ? { action } : {}),
  };
}

interface PageLayoutService {
  openPanel(contributionId: string, options: { title?: string; size?: number; configuration?: unknown; lightDismiss?: boolean }): void;
  openCustomDialog(contributionId: string, options: { title?: string; configuration?: unknown; lightDismiss?: boolean }): void;
  openMessageDialog(message: string, options?: { title?: string; showCancel?: boolean }): void;
}

/** Opens the StrideAI chat in a large side panel over the work item form, running `start.action` on it. */
export async function openWorkItemPanel(start: PanelStart, title: string): Promise<void> {
  const layout = await SDK.getService<PageLayoutService>(CommonServiceIds.HostPageLayoutService);
  layout.openPanel(ownContribution("work-item-panel"), {
    title,
    size: 2,
    configuration: start,
    lightDismiss: false,
  });
}

/** Opens one of StrideAI's small pages as a dialog over the host page, handing it `configuration`. */
export async function openOwnDialog(name: string, title: string, configuration: unknown): Promise<void> {
  const layout = await SDK.getService<PageLayoutService>(CommonServiceIds.HostPageLayoutService);
  layout.openCustomDialog(ownContribution(name), { title, configuration, lightDismiss: true });
}

/** Opens one of StrideAI's small pages in a large side panel over the host page, handing it `configuration`. */
export async function openOwnPanel(name: string, title: string, configuration: unknown): Promise<void> {
  const layout = await SDK.getService<PageLayoutService>(CommonServiceIds.HostPageLayoutService);
  layout.openPanel(ownContribution(name), { title, size: 2, configuration, lightDismiss: true });
}

/** Says one thing in the host's own message box, for pages that have nowhere of their own to say it. */
export async function showHostMessage(title: string, message: string): Promise<void> {
  const layout = await SDK.getService<PageLayoutService>(CommonServiceIds.HostPageLayoutService);
  layout.openMessageDialog(message, { title, showCancel: false });
}
