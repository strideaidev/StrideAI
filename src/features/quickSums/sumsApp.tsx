// The Quick sums dialog: the totals of the work items picked on a backlog, a board or a query result, and how far they
// have come. It opens from the StrideAI context menu, reads a handful of fields and changes nothing; no AI is involved.
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { initializeAdo } from "../../platform/ado";
import { configurationOrNothing } from "../../platform/sdkConfiguration";
import { detectLanguage, getLanguage, setLanguage } from "../../i18n";
import { errorText } from "../../lib/errors";
import { loadSettings } from "../../settings/settingsStore";
import { loadSums, LoadedSums } from "./loadSums";
import { StateGroup, SUMS_LIMIT } from "./sums";
import { st } from "./text";
import { finishStart } from "../../platform/startTimes";

type View = { state: "loading" } | { state: "note"; text: string } | { state: "ready"; data: LoadedSums };

/** The work item IDs the menu handed over. */
export function selectedIds(configuration: unknown): number[] {
  const ids = (configuration as { ids?: unknown } | undefined)?.ids;
  return Array.isArray(ids) ? [...new Set(ids.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))] : [];
}

const BAR_CLASS: Record<StateGroup, string> = { done: "rollup-done", inProgress: "rollup-active", notStarted: "rollup-new", removed: "" };

function Sums({ data }: { data: LoadedSums }): React.JSX.Element {
  const { sums } = data;
  const counted = sums.count - sums.removed;
  const share = (value: number) => (counted ? `${(value / counted) * 100}%` : "0%");
  const number = (value: number) => value.toLocaleString(getLanguage(), { maximumFractionDigits: 2 });
  const legend = sums.states.map((entry) => `${entry.state} ${entry.count}`).join(" · ");
  return (
    <>
      <div className="rollup">
        <div className="rollup-head">
          <strong>{st("percentDone", { percent: sums.percentDone })}</strong>
          <span>
            {st("doneItems", { done: sums.done, total: counted })}
            {sums.percentHours !== undefined && (
              <span title={st("hoursHow")}>{` · ${st("hoursDone", { percent: sums.percentHours })}`}</span>
            )}
          </span>
        </div>
        <div className="rollup-bar" role="img" aria-label={legend}>
          <span className="rollup-done" style={{ width: share(sums.done) }} />
          <span className="rollup-active" style={{ width: share(sums.inProgress) }} />
          <span className="rollup-new" style={{ width: share(sums.notStarted) }} />
        </div>
        <small className="rollup-legend sums-legend">
          {sums.states.map((entry) => (
            <span key={entry.state}>
              <i className={`sums-dot ${BAR_CLASS[entry.group]}`} />
              {`${entry.state} ${entry.count}`}
            </span>
          ))}
        </small>
      </div>
      {sums.totals.length ? (
        <table className="usage-table">
          <thead>
            <tr>
              <th>{st("colField")}</th>
              <th>{st("colTotal")}</th>
              <th>{st("colItems")}</th>
            </tr>
          </thead>
          <tbody>
            {sums.totals.map((total) => (
              <tr key={total.field}>
                <td>{data.names[total.field] || total.field}</td>
                <td>
                  <strong>{number(total.total)}</strong>
                </td>
                <td>{total.items}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="box-note">{st("noNumbers")}</p>
      )}
      {sums.removed > 0 && <p className="box-note">{st("removed", { count: sums.removed })}</p>}
      {data.capped && <p className="box-note">{st("capped", { count: SUMS_LIMIT })}</p>}
      {data.missing > 0 && <p className="box-note">{st("missing", { count: data.missing })}</p>}
    </>
  );
}

export function SumsApp(): React.JSX.Element {
  const [view, setView] = React.useState<View>({ state: "loading" });
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    SDK.ready()
      .then(async () => {
        const project = await initializeAdo();
        const settings = await loadSettings(project);
        setLanguage(settings.uiLanguage || detectLanguage());
        finishStart("sums");
        SDK.notifyLoadSucceeded();
        const ids = selectedIds(configurationOrNothing());
        if (!settings.shared.features.quickSums) setView({ state: "note", text: st("off") });
        else if (!ids.length) setView({ state: "note", text: st("none") });
        else {
          const data = await loadSums(project, ids);
          setView(data.sums.count ? { state: "ready", data } : { state: "note", text: st("missing", { count: data.missing }) });
        }
      })
      .catch((reason: unknown) => {
        setView({ state: "note", text: st("failed", { error: errorText(reason) }) });
        SDK.notifyLoadSucceeded();
      });
  }, []);

  // The dialog takes the height it is asked for; ask again whenever the content's height changes.
  React.useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    let last = 0;
    const observer = new ResizeObserver(() => {
      const height = root.offsetHeight;
      if (height && height !== last) {
        last = height;
        SDK.resize(undefined, height);
      }
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="details-box sums" ref={rootRef}>
      {view.state === "loading" && <span className="spinner" />}
      {view.state === "note" && <p className="box-note">{view.text}</p>}
      {view.state === "ready" && <Sums data={view.data} />}
    </div>
  );
}
