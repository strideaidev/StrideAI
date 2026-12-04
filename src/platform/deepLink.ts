// Deep links into the StrideAI hub, used by the context menus on backlogs, boards, and queries:
//   ?ids=4312,4313&action=health      run a Workbench action on these items
//   ?ids=4312,4313                    open the Workbench with these items picked
//   ?query=<saved query id>           open the Workbench on a saved query
//   ?ids=4312&action=backlogDoc       show the upload card that adds a document's items under this Epic or Feature
// and by the Goal tab of a sprint:
//   ?goal=<team id>.<sprint id>       draft that team's goal for that sprint
import * as SDK from "azure-devops-extension-sdk";
import { CommonServiceIds } from "./hostServices";

export interface DeepLink {
  ids?: number[];
  query?: string;
  action?: string;
  /** A team's sprint, as the team's and the sprint's IDs joined by a dot. */
  goal?: string;
  /** The item a document's new items go under: the chat start shows the upload card for it. */
  upload?: number;
}

interface NavigationService {
  getQueryParams(): Promise<Record<string, string>>;
  setQueryParams(params: Record<string, string>): void;
  navigate(url: string): void;
}

export const WORKBENCH_ACTION_IDS = ["health", "improve", "criteria", "translate", "digest", "duplicates"] as const;
/** The action of "Add from a document": it takes one item and never opens the Workbench. */
export const UPLOAD_ACTION = "backlogDoc";

/** The parameters, cleaned: at most 60 positive IDs, a GUID for the query, a known action, two GUIDs for a goal. */
export function parseDeepLink(params: Record<string, string | undefined>): DeepLink | undefined {
  const ids = [...new Set(String(params.ids || "").match(/\d+/g) || [])]
    .map(Number)
    .filter((id) => id > 0 && Number.isSafeInteger(id))
    .slice(0, 60);
  const query = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(params.query || ""))
    ? String(params.query)
    : undefined;
  const action = (WORKBENCH_ACTION_IDS as readonly string[]).includes(String(params.action || "")) ? String(params.action) : undefined;
  const guid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  const goal = new RegExp(`^${guid}\\.${guid}$`, "i").test(String(params.goal || "")) ? String(params.goal).toLowerCase() : undefined;
  if (params.action === UPLOAD_ACTION) return ids.length ? { upload: ids[0] } : undefined;
  if (!ids.length && !query && !goal) return undefined;
  return { ...(ids.length ? { ids } : {}), ...(query ? { query } : {}), ...(action ? { action } : {}), ...(goal ? { goal } : {}) };
}

/** Reads and clears the hub's deep link, so a reload doesn't run the action twice. */
export async function takeDeepLink(): Promise<DeepLink | undefined> {
  try {
    const navigation = await SDK.getService<NavigationService>(CommonServiceIds.HostNavigationService);
    const params = await navigation.getQueryParams();
    const link = parseDeepLink(params || {});
    // The host only changes the parameters it is given, and an empty value is how one is taken out of the address.
    if (link) navigation.setQueryParams({ ids: "", query: "", action: "", goal: "" });
    return link;
  } catch {
    return undefined;
  }
}

/** The hub's address with a deep link; contribution IDs start with the extension ID (strideai or strideai-free-dev). */
export function hubUrl(collectionUri: string, projectName: string, link: DeepLink): string {
  const context = SDK.getExtensionContext() as { id: string; extensionId?: string };
  const extension = context.extensionId || context.id.split(".").pop() || "strideai";
  const params = new URLSearchParams();
  if (link.ids?.length) params.set("ids", link.ids.join(","));
  if (link.query) params.set("query", link.query);
  if (link.action) params.set("action", link.action);
  if (link.goal) params.set("goal", link.goal);
  if (link.upload) {
    params.set("ids", String(link.upload));
    params.set("action", UPLOAD_ACTION);
  }
  return `${collectionUri.replace(/\/?$/, "/")}${encodeURIComponent(projectName)}/_apps/hub/${context.id}.${extension}-work-item-hub?${params}`;
}
