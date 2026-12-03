// A tool module whose definitions load with the page and whose code loads the first time one of its tools runs, so a
// page's first download carries only what the model needs to see.
import type { ToolModule } from "./toolkit";

/** What the model (and through it the person) hears when a tool's code cannot be downloaded. */
export const TOOL_CODE_UNAVAILABLE =
  "This tool could not run because part of StrideAI failed to download. Nothing was changed. " +
  "Tell the user to check the connection to Azure DevOps and try again, and to reload the page if it keeps happening.";

const RETRY_AFTER_MS = 1500;

/**
 * A download that fails is tried once more after a short pause. If that fails too the tool answers with a clear
 * error instead of hanging, and the failure is not kept: the next call downloads again.
 */
export function lazyToolModule(
  definitions: Omit<ToolModule, "run">,
  load: () => Promise<ToolModule>,
  retryAfterMs = RETRY_AFTER_MS,
): ToolModule {
  let loading: Promise<ToolModule> | undefined;
  const code = () =>
    (loading ??= load()
      .catch(async () => {
        await new Promise((resolve) => setTimeout(resolve, retryAfterMs));
        return load();
      })
      .catch(() => {
        loading = undefined;
        throw new Error(TOOL_CODE_UNAVAILABLE);
      }));
  return {
    ...definitions,
    run: async (ctx, name, args) => (await code()).run(ctx, name, args),
  };
}
