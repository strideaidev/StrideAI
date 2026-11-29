import type { ToolModule } from "../../assistant/toolkit";
import { TOOLS as quality } from "../quality/definitions";
import { DEFINITIONS as delivery } from "../delivery/definitions";
import { TOOLS as portfolio } from "../portfolio/definitions";

function lazy(tools: ToolModule["tools"], load: () => Promise<ToolModule>, writeTools?: ToolModule["writeTools"]): ToolModule {
  return {
    tools,
    writeTools,
    label: (name) => tools.find((tool) => tool.function.name === name)?.function.description,
    run: async (ctx, name, args) => (await load()).run(ctx, name, args),
  };
}

export const qualityTools = lazy(quality, async () => (await import("../quality/toolsQuality")).qualityTools, {
  review_test_cases: "tests",
  sign_off_feature: "tests",
});
export const deliveryTools = lazy(delivery, async () => (await import("../delivery/toolsDelivery")).deliveryTools);
export const portfolioTools = lazy(portfolio, async () => (await import("../portfolio/toolsPortfolio")).portfolioTools);
