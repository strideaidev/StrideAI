import * as React from "react";
import type { AdoProject } from "../../platform/ado";
import { t } from "../../i18n";
import { errorText } from "../../lib/errors";
import type { Teammate } from "../teammates/spec";
import { dutyKey, DutyRun, isDue } from "./desk";
import { claimRun, finishRun } from "./deskStore";
import { DeskEntry, deskEntries } from "./deskPanel";
import { prepareDuty } from "./runDuty";
import { useDeskRuns } from "./useDeskRuns";

/** Starts a desk chat with the duty's prompt and returns its id, or undefined when the chat could not start. */
export type DeskSend = (prompt: string, options: { title: string; teammate: string }) => string | undefined;

/**
 * Desk: due duties of teammates run in this browser, one at a time, while the chat is idle, and only for a person who
 * turned that on (`auto`): duties come from files anyone with repository access can change, and they use this person's key.
 */
export function useDesk(options: {
  project: AdoProject | undefined;
  teammates: readonly Teammate[];
  busy: boolean;
  auto: boolean;
  runner: string;
  send: React.RefObject<DeskSend>;
}): { runs: Record<string, DutyRun>; entries: DeskEntry[]; runDuty: (entry: DeskEntry, force: boolean) => Promise<void> } {
  const { project, teammates, busy, auto, runner, send } = options;
  const deskRuns = useDeskRuns(project, teammates);
  const runDuty = React.useCallback(
    async (entry: DeskEntry, force: boolean) => {
      if (!project) return;
      const key = dutyKey(entry.teammate.id, entry.duty);
      if (!force && !isDue(entry.duty, deskRuns.runs[key])) return;
      if (!(await claimRun(project.id, key, runner))) return;
      deskRuns.refresh();
      try {
        const prepared = await prepareDuty(project, entry.duty);
        if (!prepared) {
          await finishRun(project.id, key, { items: 0 });
          return;
        }
        const title = t("deskChatTitle", { teammate: entry.teammate.name, task: entry.duty.task.slice(0, 50) });
        const conversationId = send.current(prepared.prompt, { title, teammate: entry.teammate.id });
        await finishRun(project.id, key, { items: prepared.ids.length, ...(conversationId ? { conversationId } : {}) });
      } catch (error) {
        await finishRun(project.id, key, { error: errorText(error).slice(0, 200) });
      } finally {
        deskRuns.refresh();
      }
    },
    [project, deskRuns, runner, send],
  );
  const entries = React.useMemo(() => deskEntries(deskRuns.teammates, deskRuns.runs), [deskRuns.teammates, deskRuns.runs]);
  React.useEffect(() => {
    if (!auto || busy || !deskRuns.loaded) return;
    const due = entries.find((entry) => isDue(entry.duty, entry.run));
    if (due) void runDuty(due, false);
  }, [auto, busy, deskRuns.loaded, deskRuns.tick, entries, runDuty]);
  return { runs: deskRuns.runs, entries, runDuty };
}
