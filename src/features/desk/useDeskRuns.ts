import * as React from "react";
import type { AdoProject } from "../../platform/ado";
import type { Teammate } from "../teammates/spec";
import { DutyRun } from "./desk";
import { loadRuns } from "./deskStore";

const POLL_MS = 60_000;

/** The duty runs of the project, refreshed every minute while the page is visible and on demand; only for teammates with duties. */
export function useDeskRuns(
  project: AdoProject | undefined,
  teammates: readonly Teammate[],
): { teammates: Teammate[]; runs: Record<string, DutyRun>; loaded: boolean; tick: number; refresh: () => void } {
  const withDuties = React.useMemo(() => teammates.filter((teammate) => teammate.duties.length), [teammates]);
  const [state, setState] = React.useState<{ runs: Record<string, DutyRun>; loaded: boolean; tick: number }>({
    runs: {},
    loaded: false,
    tick: 0,
  });
  const [round, setRound] = React.useState(0);
  const refresh = React.useCallback(() => setRound((value) => value + 1), []);
  const active = !!project && withDuties.length > 0;
  React.useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    const load = () =>
      loadRuns(project.id)
        .then((runs) => {
          if (!cancelled) setState((current) => ({ runs, loaded: true, tick: current.tick + 1 }));
        })
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "hidden") void load();
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [active, project, round]);
  return { teammates: withDuties, runs: state.runs, loaded: state.loaded && active, tick: state.tick, refresh };
}
