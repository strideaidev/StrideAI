// The Tests strip in the Details box: reads the item's test points (no history, so it stays quick) and opens the full
// view in the side panel. A failure here only hides the strip's numbers; the rest of the box keeps working.
import * as React from "react";
import { AdoProject } from "../../platform/ado";
import { friendlyError } from "../../chat/friendlyError";
import { t } from "../../i18n";
import { ExecutionStrip } from "./executionStrip";
import { loadExecution } from "./loadExecution";
import { buildReport, ExecutionReport } from "./report";
import type { ExecPoint } from "./execution";

type Loaded = { id: number; report?: ExecutionReport; error?: string };

export function TestsSection({
  project,
  id,
  onOpen,
  onRun,
  onReport,
}: {
  project: AdoProject;
  id: number;
  onOpen: () => void;
  onRun?: () => void;
  /** Hands the report to the rest of the box, so the delivery track doesn't read the same test points again. */
  /** The report, and every test point it read (the report shows only some). */
  onReport?: (id: number, report: ExecutionReport, points: readonly ExecPoint[]) => void;
}): React.JSX.Element | null {
  const [loaded, setLoaded] = React.useState<Loaded>();
  const reported = React.useRef(onReport);
  React.useEffect(() => {
    reported.current = onReport;
  });
  React.useEffect(() => {
    let active = true;
    loadExecution(project, { kind: "items", ids: [id] })
      .then((data) => {
        if (!active) return;
        const report = buildReport(data);
        setLoaded({ id, report });
        reported.current?.(id, report, data.points);
      })
      .catch((reason: unknown) => active && setLoaded({ id, error: plainError(reason) }));
    return () => {
      active = false;
    };
  }, [project, id]);
  if (!loaded || loaded.id !== id) return <span className="spinner" />;
  if (loaded.error) return <p className="box-note">{t("texLoadFailed", { error: loaded.error })}</p>;
  const report = loaded.report!;
  // Nothing to say about a task or an item with no tests and no stories below it.
  if (!report.testCases && !report.untested.length) return null;
  return <ExecutionStrip report={report} onOpen={onOpen} onRun={onRun} />;
}

/** The error as one plain sentence for the box. */
function plainError(reason: unknown): string {
  const friendly = friendlyError(reason);
  return friendly.key ? t(friendly.key) : friendly.text;
}
