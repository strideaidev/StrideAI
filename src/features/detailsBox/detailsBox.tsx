// The StrideAI box on the Details tab of a work item: how far the items below it have come, and three one-click actions
// that open the chat in a side panel, and with Sprint goals on, the goal of the item's sprint. With Checklists on it
// shows the item's checklist lines to tick, and with Similar items on its parent and the items most like it. Ticks live
// in StrideAI's own data; a link to a duplicate goes into the open form and is saved only with the item. Every other
// change still goes through the approval card in the panel.
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { AdoProject, initializeAdo } from "../../platform/ado";
import { AgentFocus, openWorkItemPanel, watchWorkItemForm } from "../../platform/host";
import { detectLanguage, getLanguage, loadLanguage, t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { levelOf } from "../../lib/backlogLevels";
import { loadSettings } from "../../settings/settingsStore";
import { FeatureSettings, featureOn } from "../switchboard/features";
import { actionOn, actionsForLevel, boxKind, isBugType, STUDIO_ACTIONS, StudioAction } from "../studio/actions";
import { loadRollup, LoadedRollup } from "./loadRollup";
import { RollupBar } from "./rollupBar";
import { TestsSection } from "../testExecution/testsSection";
import { BoxButtons, shownBoxActions, shownMoreActions } from "./boxButtons";
import type { ExecutionReport } from "../testExecution/report";
import type { ExecPoint } from "../testExecution/execution";
import { lastLook, noteVisit } from "../deliveryTrack/catchUp";
import { TrackSection } from "../deliveryTrack/trackStrip";
import type { TrackInput, TrackTests } from "../deliveryTrack/track";
import { finishStart, markStart } from "../../platform/startTimes";

// Sprint goals is off unless turned on, so its line and its words load only for projects that use it.
const GoalLine = React.lazy(() =>
  import(/* webpackChunkName: "goal-line" */ "../sprintGoals/goalLine").then((module) => ({ default: module.GoalLine })),
);

// Checklists and Similar items are off unless turned on, so their sections and words load only for projects that use them.
const ChecklistSection = React.lazy(() => import(/* webpackChunkName: "box-checklist" */ "../checklists/checklistSection"));
const RelatedSection = React.lazy(() => import(/* webpackChunkName: "box-related" */ "../related/relatedSection"));

// Notify me is off unless turned on, so Follow below and its words load only for projects that use it.
const FollowBelow = React.lazy(() => import(/* webpackChunkName: "follow-below" */ "../alerts/followBelow"));

/** The rollup of one item; anything for another item means the current one is still loading. */
type Rollup = { id: number; state: "ready"; data: LoadedRollup } | { id: number; state: "error"; message: string };

export function DetailsBox(): React.JSX.Element {
  const [project, setProject] = React.useState<AdoProject>();
  const [features, setFeatures] = React.useState<FeatureSettings>();
  const [focus, setFocus] = React.useState<AgentFocus>();
  const [ready, setReady] = React.useState(false);
  const [failed, setFailed] = React.useState("");
  const [loaded, setLoaded] = React.useState<Rollup>();
  const [tests, setTests] = React.useState<{ id: number; tests: TrackTests }>();
  const [visit, setVisit] = React.useState<{ id: number; since?: number }>();
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    SDK.ready()
      .then(async () => {
        const adoProject = await initializeAdo();
        const loaded = await loadSettings(adoProject);
        await loadLanguage(loaded.uiLanguage || detectLanguage()).catch(() => undefined);
        markStart("language");
        setProject(adoProject);
        setFeatures(loaded.shared.features);
        watchWorkItemForm(setFocus);
        setReady(true);
        finishStart("details box");
        SDK.notifyLoadSucceeded();
      })
      .catch((reason: unknown) => {
        setFailed(errorText(reason));
        setReady(true);
        SDK.notifyLoadSucceeded();
      });
  }, []);

  React.useEffect(() => {
    if (!project || !focus || !features?.detailsBox) return;
    let active = true;
    const id = focus.id;
    loadRollup(project, id, focus.type || "")
      .then((data) => active && setLoaded({ id, state: "ready", data }))
      .catch((reason: unknown) => active && setLoaded({ id, state: "error", message: errorText(reason) }));
    return () => {
      active = false;
    };
  }, [project, focus, features?.detailsBox]);

  // Each opening of the item is a visit; Catch me up shows what changed since the one before.
  React.useEffect(() => {
    if (!project || !focus || !features?.detailsBox) return;
    const now = Date.now();
    const visit = { id: focus.id, since: lastLook(noteVisit(project.id, SDK.getUser().id, focus.id, now), now) };
    let active = true;
    void Promise.resolve().then(() => active && setVisit(visit));
    return () => {
      active = false;
    };
  }, [project, focus, features?.detailsBox]);

  const onReport = React.useCallback((id: number, report: ExecutionReport, all: readonly ExecPoint[]) => {
    // Test points that couldn't be read leave Tested unknown rather than "no tests".
    if (report.access.points !== "ok" && !all.length) return;
    const points = all
      .filter((point) => point.outcome !== "notApplicable")
      .map((point) => ({
        pointId: point.id,
        testCaseId: point.testCaseId,
        passed: point.outcome === "passed",
        ...(point.lastRunId ? { runId: point.lastRunId } : {}),
      }));
    setTests({ id, tests: { points } });
  }, []);

  // The form gives the group the height it asks for; ask again whenever the content's height changes, including when a
  // part that loads on its own (the Tests strip) grows, so nothing is cut off at the bottom.
  React.useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let last = 0;
    const fit = () => {
      const height = root.offsetHeight;
      if (height && height !== last) {
        last = height;
        SDK.resize(undefined, height + 4);
      }
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  const rollup = loaded && focus && loaded.id === focus.id ? loaded : undefined;
  const level =
    rollup?.state === "ready" && focus
      ? boxKind(levelOf(rollup.data.levels, focus.type)?.kind, focus.type, rollup.data.bugType)
      : undefined;
  const actions = shownBoxActions(features, level, !!focus && !!rollup);
  const more = shownMoreActions(features, level, !!focus && !!rollup);
  const studioAction = (id: string) => STUDIO_ACTIONS.find((action) => action.id === id);
  // A Bug is tracked like a Story, whatever backlog level it sits on.
  const trackLevel: TrackInput["level"] | undefined =
    level === "portfolio" ? "portfolio" : level === "requirement" || level === "bug" ? "requirement" : undefined;
  const below =
    rollup?.state === "ready"
      ? rollup.data.items.filter(
          (item) => levelOf(rollup.data.levels, item.type)?.kind === "requirement" || isBugType(item.type, rollup.data.bugType),
        )
      : [];
  const actionFor = (id: string) => {
    const action = studioAction(id);
    if (!action || !features?.studio || !actionOn(features, action)) return undefined;
    return actionsForLevel([action], level === "bug" ? "requirement" : level === "unknown" ? undefined : level, level === "bug").length
      ? t(action.label)
      : undefined;
  };
  const checklistAction = studioAction("checklist");
  const checklistCheck = checklistAction && features?.studio && actionOn(features, checklistAction) ? checklistAction : undefined;
  const catchUp = studioAction("catchUp");
  const showCatchUp =
    !!catchUp && !!features?.studio && actionOn(features, catchUp) && visit?.id === focus?.id && visit?.since !== undefined;
  const open = (action: StudioAction) => {
    if (!focus) return;
    const title = focus.label?.replace(/^[^:]*:\s*/, "") || "";
    void openWorkItemPanel(
      { workItemId: focus.id, ...(focus.type ? { type: focus.type } : {}), ...(title ? { title } : {}), action: action.id },
      `${t(action.label)} · #${focus.id}`,
    );
  };

  let body: React.ReactNode;
  if (!ready) body = <span className="spinner" />;
  else if (failed) body = <p className="box-note">{failed}</p>;
  else if (!features?.detailsBox) body = <p className="box-note">{t("boxOff")}</p>;
  else if (!focus) body = <p className="box-note">{t("boxNew")}</p>;
  else
    body = (
      <>
        {!rollup && <span className="spinner" />}
        {rollup?.state === "error" && <p className="box-note">{t("boxLoadFailed", { error: rollup.message })}</p>}
        {rollup?.state === "ready" &&
          (rollup.data.summary ? (
            <RollupBar summary={rollup.data.summary} capped={rollup.data.capped} />
          ) : (
            // A task is the lowest level and never has items below it, so saying so would only be noise.
            level !== "task" && <p className="box-note">{t("boxNoChildren")}</p>
          ))}
        {features?.related && project && (
          <React.Suspense fallback={null}>
            <RelatedSection key={focus.id} project={project} id={focus.id} />
          </React.Suspense>
        )}
        {features?.sprintGoals && project && (
          <React.Suspense fallback={null}>
            <GoalLine project={project} id={focus.id} />
          </React.Suspense>
        )}
        {features?.checklists && project && (
          <React.Suspense fallback={null}>
            <ChecklistSection
              project={project}
              id={focus.id}
              stamp={focus}
              onCheck={checklistCheck ? () => open(checklistCheck) : undefined}
            />
          </React.Suspense>
        )}
        <BoxButtons actions={actions} more={more} onOpen={open} />
        {features?.alerts && project && rollup?.state === "ready" && rollup.data.summary && (
          <React.Suspense fallback={null}>
            <FollowBelow key={focus.id} project={project} id={focus.id} />
          </React.Suspense>
        )}
        {showCatchUp && (
          <button type="button" className="box-link" onClick={() => open(catchUp)}>
            {t("dtrackCatchUpSince", {
              date: new Date(visit!.since!).toLocaleString(getLanguage(), {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }),
            })}
          </button>
        )}
        {features?.deliveryTrack && project && trackLevel && rollup?.state === "ready" && (
          <TrackSection
            project={project}
            id={focus.id}
            level={trackLevel}
            below={trackLevel === "portfolio" ? below : []}
            tests={tests?.id === focus.id ? tests.tests : undefined}
            actionFor={actionFor}
            onAction={(id) => {
              const action = studioAction(id);
              if (action) open(action);
            }}
          />
        )}
        {features?.testTracker && project && (
          <TestsSection
            project={project}
            id={focus.id}
            onReport={onReport}
            onOpen={() => open(STUDIO_ACTIONS.find((action) => action.id === "testExecution")!)}
            onRun={
              features.studio && featureOn(features, "tests")
                ? () => open(STUDIO_ACTIONS.find((action) => action.id === "runTests")!)
                : undefined
            }
          />
        )}
      </>
    );
  return (
    <div className="details-box" ref={rootRef}>
      {body}
    </div>
  );
}
