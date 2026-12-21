// The StrideAI entries in the context menus of backlogs, boards, query results, and the query tree. Nothing runs here:
// each entry opens the StrideAI hub with the picked items (or the query) and the action, where the normal agent loop,
// cards, and approvals take over. No model call, no data read, until the person is on the StrideAI page. Quick sums and
// Print cards stay on the page: one opens a small dialog that adds up the picked items, the other a side panel with
// cards to print. The current backlogs,
// boards and query results ask for the menu before they say what is picked, so each entry reads that when it is clicked.
import * as SDK from "azure-devops-extension-sdk";
import { CommonServiceIds } from "../platform/hostServices";
import { hubUrl, WORKBENCH_ACTION_IDS } from "../platform/deepLink";
import { AdoProject, initializeAdo } from "../platform/ado/core";
import { savedSwitchOn } from "../platform/ado/projectSettings";
import { openOwnDialog, openOwnPanel, showHostMessage } from "../platform/host";
import { sumsMenuLabel } from "../features/quickSums/menuLabel";
import { printMenuLabel } from "../features/printCards/menuLabel";
import { PRINT_LIMIT } from "../features/printCards/cards";
import { SUMS_LIMIT } from "../features/quickSums/sums";
import { pickedAtClick, pickedIds, pickedQuery } from "../lib/menuContext";
import { browserMemory, menuSwitch, menuSwitchKey } from "../lib/menuSwitch";

interface MenuItem {
  id: string;
  text: string;
  title?: string;
  icon?: string;
  separator?: boolean;
  childItems?: MenuItem[];
  action?: (context: unknown) => void;
}

const LABELS: Record<(typeof WORKBENCH_ACTION_IDS)[number], string> = {
  health: "Health check",
  improve: "Improve",
  criteria: "Acceptance criteria",
  translate: "Translate",
  digest: "Digest",
  duplicates: "Find duplicates",
};

let project: Promise<AdoProject> | undefined;
/** The project and its collection's real address, asked once per page. */
function currentProject(): Promise<AdoProject> {
  project ??= initializeAdo();
  return project;
}

type MenuSwitchName = "quickSums" | "printCards";
const switches = new Map<MenuSwitchName, () => Promise<boolean>>();
/** Whether a menu feature is turned on for the project: the last known answer at once, read again on every page. */
function switchOn(name: MenuSwitchName): Promise<boolean> {
  let projectId: string | undefined;
  try {
    projectId = SDK.getWebContext().project?.id;
  } catch {
    // Older servers leave the project out of the handshake; the switch is then asked for on each page.
  }
  let answer = switches.get(name);
  if (!answer) {
    answer = menuSwitch(
      () => currentProject().then((ado) => savedSwitchOn(ado, name)),
      browserMemory(menuSwitchKey(projectId, name)),
      undefined,
      true,
    );
    switches.set(name, answer);
  }
  return answer();
}

function culture(): string {
  try {
    return SDK.getPageContext().globalization.culture;
  } catch {
    return "";
  }
}

/**
 * Opens the StrideAI hub on the picked items. The address comes from Azure DevOps itself: this menu's own page is served
 * from the extension's file host, so its location says nothing about the organization.
 */
async function open(link: { ids?: number[]; query?: string; action?: string; upload?: number }): Promise<void> {
  const ado = await currentProject();
  const navigation = await SDK.getService<{ navigate(url: string): void }>(CommonServiceIds.HostNavigationService);
  navigation.navigate(hubUrl(ado.collectionUri, ado.name, link));
}

SDK.init({ loaded: false });
void SDK.ready().then(() => {
  const register = (id: string, items: (context: unknown) => MenuItem[] | Promise<MenuItem[]>) =>
    SDK.register(id, () => ({ getMenuItems: (context: unknown) => items(context) }));

  // Asked as soon as the menu's page is there, so the answer is fresh by the time an entry is clicked.
  void switchOn("quickSums");
  void switchOn("printCards");

  register("strideai-item-menu", async (shown) => {
    const known = pickedIds(shown).length;
    const count = known === 1 ? "this item" : known ? `these ${known} items` : "the selected items";
    const sums = sumsMenuLabel(culture());
    const print = printMenuLabel(culture());
    const [sumsOn, printOn] = await Promise.all([switchOn("quickSums"), switchOn("printCards")]);
    const run = (action?: string) => (clicked: unknown) => {
      const picked = pickedAtClick(clicked, shown);
      if (picked.length) void open({ ids: picked, ...(action ? { action } : {}) });
    };
    return [
      {
        id: "strideai-menu",
        text: "StrideAI",
        title: `Run StrideAI on ${count}`,
        childItems: [
          ...WORKBENCH_ACTION_IDS.map((action) => ({ id: `strideai-${action}`, text: LABELS[action], action: run(action) })),
          { id: "strideai-sep", text: "", separator: true },
          { id: "strideai-workbench", text: "Open in Workbench…", action: run() },
          {
            id: "strideai-backlog-doc",
            text: "Add from a document…",
            title: "Upload a document and design the items under this Epic or Feature",
            action: (clicked: unknown) => {
              const [first] = pickedAtClick(clicked, shown);
              if (first) void open({ upload: first });
            },
          },
          ...(sumsOn
            ? [
                {
                  id: "strideai-sums",
                  text: sums,
                  // One more than the dialog counts, so it can say when the selection was cut.
                  action: (clicked: unknown) =>
                    void openOwnDialog("sums-dialog", sums, { ids: pickedAtClick(clicked, shown, SUMS_LIMIT + 1) }),
                },
              ]
            : []),
          ...(printOn
            ? [
                {
                  id: "strideai-print",
                  text: print,
                  // One more than the panel shows, so it can say when the selection was cut.
                  action: (clicked: unknown) =>
                    void openOwnPanel("print-panel", print, { ids: pickedAtClick(clicked, shown, PRINT_LIMIT + 1) }),
                },
              ]
            : []),
        ],
      },
    ];
  });

  register("strideai-query-menu", (shown) => [
    {
      id: "strideai-query",
      text: "Open in StrideAI Workbench",
      title: "Run one StrideAI action on every item of this query",
      action: (clicked: unknown) => {
        const query = pickedQuery(clicked) || pickedQuery(shown);
        if (query) void open({ query });
        // The tree's menu is the same for folders, and the page only says which was picked at the click.
        else void showHostMessage("StrideAI", "The Workbench opens one query. Pick a query instead of a folder.");
      },
    },
  ]);

  SDK.notifyLoadSucceeded();
});
