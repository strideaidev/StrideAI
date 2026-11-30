import * as SDK from "azure-devops-extension-sdk";
import { CommonServiceIds } from "azure-devops-extension-api";

/** The work item or pull request the chat was opened from. */
export interface AgentFocus {
  kind: "workitem" | "pullrequest";
  id: number;
  /** Short description such as "Bug 123: Login fails" or "!42 Add login (repo Web)". */
  label?: string;
  /** The work item type, such as "User Story"; work items only. */
  type?: string;
}

export type HostMode = "hub" | "team" | "quality" | "settings" | "workitem" | "pullrequest" | "boards" | "widget" | "widget-config";

const MODES: HostMode[] = ["team", "quality", "settings", "workitem", "pullrequest", "boards", "widget", "widget-config"];

export const HOST_MODE: HostMode = (() => {
  const mode = document.body.dataset.mode as HostMode | undefined;
  return mode && MODES.includes(mode) ? mode : "hub";
})();

/** The chat runs inside a work item form page or a pull request tab. */
export const EMBEDDED = HOST_MODE === "workitem" || HOST_MODE === "pullrequest";

/** The full StrideAI page (Chat or Team hub): sidebar, Workbench, Desk. */
export const IS_HUB = HOST_MODE === "hub" || HOST_MODE === "team" || HOST_MODE === "quality";

// Minimal shapes of the host services, so the REST client modules are not bundled.
interface WorkItemFormService {
  getId(): Promise<number>;
  isNew(): Promise<boolean>;
  getFieldValues(fields: string[]): Promise<Record<string, unknown>>;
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
