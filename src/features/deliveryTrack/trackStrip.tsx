// The delivery track in the Details box: one line of stages from Shaped to Done, what is next, and a button that runs
// the next step's one-click action in the side panel. It reads on its own, so a failure here leaves the rest of the box.
import * as React from "react";
import { AdoProject, workItemUrl } from "../../platform/ado";
import { IconCheck } from "../../chat/icons";
import { MessageKey, t } from "../../i18n";
import type { RollupItem } from "../../lib/rollup";
import { friendlyError } from "../../chat/friendlyError";
import { loadTrack, LoadedTrack, MAX_TRACK_ITEMS } from "./loadTrack";
import { deliveryTrack, Stage, StageId, Track, TrackInput, TrackTests } from "./track";

const LABELS: Record<StageId, MessageKey> = {
  shaped: "dtrackShaped",
  refined: "dtrackRefined",
  estimated: "dtrackEstimated",
  testsReady: "dtrackTestsReady",
  inProgress: "dtrackInProgress",
  inReview: "dtrackInReview",
  deployed: "dtrackDeployed",
  tested: "dtrackTested",
  done: "dtrackDone",
};

const HINTS: Record<StageId, MessageKey> = {
  shaped: "dtrackShapedHint",
  refined: "dtrackRefinedHint",
  estimated: "dtrackEstimatedHint",
  testsReady: "dtrackTestsReadyHint",
  inProgress: "dtrackInProgressHint",
  inReview: "dtrackInReviewHint",
  deployed: "dtrackDeployedHint",
  tested: "dtrackTestedHint",
  done: "dtrackDoneHint",
};

export const stageLabel = (id: StageId) => t(LABELS[id]);

function stageTitle(stage: Stage): string {
  const count =
    stage.status === "unknown" ? t("dtrackUnknown") : stage.total > 1 ? t("dtrackCount", { done: stage.done, total: stage.total }) : "";
  return [t(HINTS[stage.id]), count].filter(Boolean).join(" · ");
}

export function TrackStrip({
  project,
  track,
  capped,
  actionLabel,
  onAction,
}: {
  project: AdoProject;
  track: Track;
  capped?: boolean;
  /** The next step's button, when its action is on for this project. */
  actionLabel?: string;
  onAction?: () => void;
}): React.JSX.Element {
  const next = track.stages.find((stage) => stage.id === track.next);
  return (
    <div className="dtrack">
      <div className="rollup-head">
        <strong>{t("dtrackTitle")}</strong>
        <span>
          {next
            ? `${t("dtrackNext", { stage: stageLabel(next.id) })}${next.total > 1 ? ` · ${t("dtrackCount", { done: next.done, total: next.total })}` : ""}`
            : t("dtrackAllDone")}
        </span>
      </div>
      <ol className="dtrack-stages">
        {track.stages.map((stage) => (
          <li
            key={stage.id}
            className={`dtrack-stage dtrack-${stage.status}${stage.id === track.next ? " dtrack-next" : ""}`}
            title={stageTitle(stage)}
          >
            {stage.status === "done" ? <IconCheck size={11} /> : <i className="dtrack-dot" aria-hidden="true" />}
            <span>{stageLabel(stage.id)}</span>
            {stage.status === "partial" && stage.total > 1 && (
              <small>
                {stage.done}/{stage.total}
              </small>
            )}
          </li>
        ))}
      </ol>
      {next && next.missing.length > 0 && next.total > 1 && (
        <small className="tex-legend dtrack-missing">
          {t("dtrackMissing", { ids: "" })}
          {next.missing.map((id, index) => (
            <React.Fragment key={id}>
              {index > 0 && ", "}
              <a href={workItemUrl(project, id)} target="_blank" rel="noreferrer">
                #{id}
              </a>
            </React.Fragment>
          ))}
        </small>
      )}
      {capped && <small className="tex-legend">{t("dtrackCapped", { count: MAX_TRACK_ITEMS })}</small>}
      {actionLabel && onAction && (
        <div className="box-actions">
          <button type="button" className="btn box-action" onClick={onAction}>
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}

type Loaded = { key: string; data?: LoadedTrack; error?: string };

/**
 * Loads the track for the item and shows it. `tests` arrives from the Tests strip when it has read the item's test
 * points; until then (or when the tracker is off) Tested shows as unknown and isn't offered as the next step.
 */
export function TrackSection({
  project,
  id,
  level,
  below,
  tests,
  actionFor,
  onAction,
}: {
  project: AdoProject;
  id: number;
  level: TrackInput["level"];
  below: readonly RollupItem[];
  tests?: TrackTests;
  /** The label of the Studio action with this id when it is on for this project and fits the item, or undefined. */
  actionFor: (actionId: string) => string | undefined;
  onAction: (actionId: string) => void;
}): React.JSX.Element | null {
  const [loaded, setLoaded] = React.useState<Loaded>();
  const key = `${id}|${level}|${below.length}`;
  React.useEffect(() => {
    let active = true;
    loadTrack(project, id, level, below)
      .then((data) => active && setLoaded({ key, data }))
      .catch((reason: unknown) => active && setLoaded({ key, error: plainError(reason) }));
    return () => {
      active = false;
    };
    // The rollup's items only change with the item, which the key covers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, key]);
  if (!loaded || loaded.key !== key) return <span className="spinner" />;
  if (loaded.error) return <p className="box-note">{t("dtrackLoadFailed", { error: loaded.error })}</p>;
  const track = deliveryTrack({ ...loaded.data!.input, ...(tests ? { tests } : {}) });
  const label = track.action ? actionFor(track.action) : undefined;
  return (
    <TrackStrip
      project={project}
      track={track}
      capped={loaded.data!.capped}
      actionLabel={label}
      onAction={track.action ? () => onAction(track.action!) : undefined}
    />
  );
}

function plainError(reason: unknown): string {
  const friendly = friendlyError(reason);
  return friendly.key ? t(friendly.key) : friendly.text;
}
