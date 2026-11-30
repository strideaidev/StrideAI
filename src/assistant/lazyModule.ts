// A tool module whose definitions load with the page and whose code loads the first time one of its tools runs, so a
// page's first download carries only what the model needs to see.
import type { ToolModule } from "./toolkit";

export function lazyToolModule(definitions: Omit<ToolModule, "run">, load: () => Promise<ToolModule>): ToolModule {
  let loading: Promise<ToolModule> | undefined;
  return {
    ...definitions,
    run: async (ctx, name, args) => (await (loading ??= load())).run(ctx, name, args),
  };
}
