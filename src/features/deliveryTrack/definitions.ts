// Catch me up and Delivery as the model sees them: two read-only tools. The reads and the card load only when it runs.
import { defineTool } from "../../assistant/chatClient";
import type { ToolDefinition } from "../../assistant/chatClient";
import type { ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";

export const CATCH_ME_UP = "catch_me_up";
export const GET_DELIVERY = "get_delivery";

export const CATCH_UP_TOOLS: ToolDefinition[] = [
  defineTool(
    CATCH_ME_UP,
    "What changed on a work item since the person last looked at it (StrideAI remembers their visits in this browser), or since a date: changed fields with their old and new values and who changed them, new comments, added or removed links, pull requests opened or completed, builds that finished, and the items below it that changed. Without an earlier visit it covers the last 7 days. Use it for catch me up, what changed, what did I miss, what's new on an item. Read only; the card lists the changes, so only point out the two or three that matter.",
    {
      id: { type: "integer", description: "The work item." },
      since: {
        type: "string",
        description: "Optional: a date (YYYY-MM-DD) or a number of days such as '3d'. Leave out for the last visit.",
      },
    },
    ["id"],
  ),
  defineTool(
    GET_DELIVERY,
    "Where a work item's change was delivered: its linked pull requests (open, merged or abandoned, with target branch and dates), the builds that ran with it (linked, or else the first run on the target branch after the merge), and the environments its pipeline stages and classic releases reached (for example Dev, Test, Production), with dates, ending in one line such as 'merged to main on 28 Nov, in Test since 29 Nov, not yet in Production'. A Feature or Epic shows each Story and Bug below it against the environments. Works on Bugs: use it for fix status, was it deployed, where is it, which environment, is the fix live, delivery status. Read only; the card shows the details, so say only where it is and what is missing.",
    { id: { type: "integer", description: "The work item: a Bug, Story, Feature or Epic." } },
    ["id"],
  ),
];

export const catchUpTools: ToolModule = {
  tools: CATCH_UP_TOOLS,
  label: (name, args) =>
    name === CATCH_ME_UP
      ? t("catchTool", { id: String(args.id ?? "") })
      : name === GET_DELIVERY
        ? t("dlvTool", { id: String(args.id ?? "") })
        : undefined,
  run: async (ctx, name, args) => {
    if (name === CATCH_ME_UP) return (await import(/* webpackChunkName: "catch-up" */ "./loadCatchUp")).catchUp(ctx, args);
    if (name === GET_DELIVERY) return (await import(/* webpackChunkName: "delivery-status" */ "./loadDelivery")).getDelivery(ctx, args);
    throw new Error(`Unknown tool ${name}.`);
  },
};
