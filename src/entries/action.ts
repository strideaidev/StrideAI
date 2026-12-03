// The StrideAI entries in the context menus of backlogs, boards, query results, and the query tree. Nothing runs here:
// each entry opens the StrideAI hub with the picked items (or the query) and the action, where the normal agent loop,
// cards, and approvals take over. No model call, no data read, until the person is on the StrideAI page. Quick sums is
// the one entry that stays on the page: it opens a small dialog that adds up the picked items.
import * as SDK from "azure-devops-extension-sdk";
import { CommonServiceIds } from "../platform/hostServices";
import { hubUrl, WORKBENCH_ACTION_IDS } from "../platform/deepLink";
import { initializeAdo } from "../platform/ado/core";
import { savedSwitchOn } from "../platform/ado/projectSettings";
import { openOwnDialog } from "../platform/host";
import { sumsMenuLabel } from "../features/quickSums/menuLabel";
import { SUMS_LIMIT } from "../features/quickSums/sums";

interface ActionContext {
  workItemIds?: number[];
  workItemId?: number;
  id?: number;
  ids?: number[];
  query?: { id?: string; name?: string };
  queryId?: string;
}

interface MenuItem {
  id: string;
  text: string;
  title?: string;
  icon?: string;
  separator?: boolean;
  childItems?: MenuItem[];
  action?: (context: ActionContext) => void;
}

const LABELS: Record<(typeof WORKBENCH_ACTION_IDS)[number], string> = {
  health: "Health check",
  improve: "Improve",
  criteria: "Acceptance criteria",
  translate: "Translate",
  digest: "Digest",
  duplicates: "Find duplicates",
};

/** The picked items; Workbench takes 60 at a time, Quick sums a whole page of a backlog. */
function pickedIds(context: ActionContext, limit = 60): number[] {
  const list = context.workItemIds || context.ids || (context.workItemId ? [context.workItemId] : context.id ? [context.id] : []);
  return [...new Set(list.map(Number).filter((id) => id > 0 && Number.isSafeInteger(id)))].slice(0, limit);
}

let sumsOn: Promise<boolean> | undefined;
/** Whether Quick sums is turned on for the project, asked once per page; off when that can't be read. */
function quickSumsOn(): Promise<boolean> {
  sumsOn ??= initializeAdo()
    .then((project) => savedSwitchOn(project, "quickSums"))
    .catch(() => false);
  return sumsOn;
}

function culture(): string {
  try {
    return SDK.getPageContext().globalization.culture;
  } catch {
    return "";
  }
}

async function open(link: { ids?: number[]; query?: string; action?: string }): Promise<void> {
  const web = SDK.getWebContext();
  const project = web?.project?.name;
  const navigation = await SDK.getService<{ navigate(url: string): void }>(CommonServiceIds.HostNavigationService);
  const host = SDK.getHost();
  const collection = (host as { uri?: string }).uri || `${location.origin}/${host.name}/`;
  if (!project) return;
  navigation.navigate(hubUrl(collection, project, link));
}

SDK.init({ loaded: false });
void SDK.ready().then(() => {
  const register = (id: string, items: (context: ActionContext) => MenuItem[] | Promise<MenuItem[]>) =>
    SDK.register(id, () => ({ getMenuItems: (context: ActionContext) => items(context) }));

  register("strideai-item-menu", async (context) => {
    const ids = pickedIds(context);
    if (!ids.length) return [];
    const count = ids.length === 1 ? "this item" : `these ${ids.length} items`;
    const sums = sumsMenuLabel(culture());
    // One more than the dialog counts, so it can say when the selection was cut.
    const all = pickedIds(context, SUMS_LIMIT + 1);
    return [
      {
        id: "strideai-menu",
        text: "StrideAI",
        title: `Run StrideAI on ${count}`,
        childItems: [
          ...WORKBENCH_ACTION_IDS.map((action) => ({
            id: `strideai-${action}`,
            text: LABELS[action],
            action: () => void open({ ids, action }),
          })),
          { id: "strideai-sep", text: "", separator: true },
          { id: "strideai-workbench", text: "Open in Workbench…", action: () => void open({ ids }) },
          ...((await quickSumsOn())
            ? [{ id: "strideai-sums", text: sums, action: () => void openOwnDialog("sums-dialog", sums, { ids: all }) }]
            : []),
        ],
      },
    ];
  });

  register("strideai-query-menu", (context) => {
    const query = context.query?.id || context.queryId;
    if (!query) return [];
    return [
      {
        id: "strideai-query",
        text: "Open in StrideAI Workbench",
        title: "Run one StrideAI action on every item of this query",
        action: () => void open({ query }),
      },
    ];
  });

  SDK.notifyLoadSucceeded();
});
