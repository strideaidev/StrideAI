// The delivery track in the Details box: one line of stages from Shaped to Done, each ticked only with a record from
// Azure DevOps behind it. Opening a stage shows that proof (what, who, when, link), what is missing, or why it can't
// be told. What is next, and a button that runs the next step's one-click action in the side panel. It reads on its
// own, so a failure here leaves the rest of the box.
import * as React from "react";
import { AdoProject, workItemUrl } from "../../platform/ado";
import { IconCheck } from "../../chat/icons";
import { getLanguage, MessageKey, t } from "../../i18n";
import type { RollupItem } from "../../lib/rollup";
import { friendlyError } from "../../chat/friendlyError";
import { datePoints, loadTrack, LoadedTrack, MAX_TRACK_ITEMS } from "./loadTrack";
import { DELIVERY_STAGES, deliveryTrack, Proof, READY_STAGES, Stage, StageId, Track, TrackInput, TrackTests, UnknownReason } from "./track";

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

/** What to do to reach each stage. */
const HOWS: Record<StageId, MessageKey> = {
  shaped: "dtrackHowShaped",
  refined: "dtrackHowRefined",
  estimated: "dtrackHowEstimated",
  testsReady: "dtrackHowTestsReady",
  inProgress: "dtrackHowInProgress",
  inReview: "dtrackHowInReview",
  deployed: "dtrackHowDeployed",
  tested: "dtrackHowTested",
  done: "dtrackHowDone",
};

const REASONS: Record<UnknownReason, MessageKey> = {
  access: "dtrackWhyAccess",
  noSizeField: "dtrackWhySize",
  tests: "dtrackWhyTests",
  history: "dtrackWhyHistory",
};

/** The most proof lines shown under one stage. */
const PROOF_SHOWN = 12;

export const stageLabel = (id: StageId) => t(LABELS[id]);

function stageTitle(stage: Stage): string {
  const count =
    stage.status === "unknown" ? t("dtrackUnknown") : stage.total > 1 ? t("dtrackCount", { done: stage.done, total: stage.total }) : "";
  return [t(HINTS[stage.id]), count].filter(Boolean).join(" · ");
}

function day(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(getLanguage(), { year: "numeric", month: "short", day: "numeric" });
}

/** What the record says, in the person's language. */
export function proofText(proof: Proof): string {
  switch (proof.key) {
    case "field":
      return t(proof.field === "description" ? "dtrackPfDescription" : proof.field === "criteria" ? "dtrackPfCriteria" : "dtrackPfRepro");
    case "size":
      return t("dtrackPfSize", { value: proof.value });
    case "testCase":
      return `${t("dtrackPfTestCase", { id: proof.id })}${proof.title ? `: ${proof.title}` : ""}`;
    case "moved":
      return t(proof.created ? "dtrackPfCreated" : "dtrackPfMoved", { state: proof.state });
    case "branch":
      return t("dtrackPfBranch", { name: proof.name });
    case "commit":
      return t("dtrackPfCommit", { id: proof.id });
    case "pr": {
      const what =
        proof.status === "completed"
          ? t("dtrackPfPrMerged", { id: proof.id, branch: proof.target })
          : proof.status === "abandoned"
            ? t("dtrackPfPrAbandoned", { id: proof.id })
            : proof.draft
              ? t("dtrackPfPrDraft", { id: proof.id })
              : t("dtrackPfPrOpen", { id: proof.id });
      return `${what}: ${proof.title}`;
    }
    case "deploy":
      return `${t("dtrackPfDeployed", { environment: proof.environment })} (${proof.source})`;
    case "tests":
      return t("dtrackPfTests", { passed: proof.passed, total: proof.total });
    case "prLinked":
      return t("dtrackPfPrLinked", { id: proof.id });
    case "staleTests":
      return proof.since
        ? t("dtrackPfStale", { count: proof.count, date: day(proof.since) })
        : t("dtrackPfNotDeployed", { count: proof.count });
    case "undatedTests":
      return t("dtrackPfUndated", { count: proof.count });
    case "heldTests":
      return t("dtrackPfHeldTests", { count: proof.count });
    case "board":
      return t("dtrackPfBoard", { column: proof.column });
  }
}

function ProofLine({ project, proof, showItem }: { project: AdoProject; proof: Proof; showItem: boolean }): React.JSX.Element {
  const text = proofText(proof);
  const meta = [proof.by, day(proof.at)].filter(Boolean).join(" · ");
  return (
    <li>
      {showItem && proof.item && (
        <>
          <a href={workItemUrl(project, proof.item)} target="_blank" rel="noreferrer">
            #{proof.item}
          </a>{" "}
        </>
      )}
      {proof.url ? (
        <a href={proof.url} target="_blank" rel="noreferrer">
          {text}
        </a>
      ) : (
        text
      )}
      {proof.key === "tests" &&
        proof.runs.map((run) => (
          <React.Fragment key={run.id}>
            {" · "}
            {run.url ? (
              <a href={run.url} target="_blank" rel="noreferrer">
                {t("dtrackPfRun", { id: run.id })}
              </a>
            ) : (
              t("dtrackPfRun", { id: run.id })
            )}
          </React.Fragment>
        ))}
      {meta && <span className="dtrack-meta"> · {meta}</span>}
    </li>
  );
}

function ItemLinks({ project, ids }: { project: AdoProject; ids: readonly number[] }): React.JSX.Element {
  return (
    <>
      {ids.map((id, index) => (
        <React.Fragment key={id}>
          {index > 0 && ", "}
          <a href={workItemUrl(project, id)} target="_blank" rel="noreferrer">
            #{id}
          </a>
        </React.Fragment>
      ))}
    </>
  );
}

/** The records behind one stage, or what is missing, or why it can't be told. */
function StageProof({
  project,
  stage,
  many,
  notStarted,
}: {
  project: AdoProject;
  stage: Stage;
  many: boolean;
  /** The work hasn't started by its state, so delivery stages can't count yet. */
  notStarted: boolean;
}): React.JSX.Element {
  const shown = stage.proofs.slice(0, PROOF_SHOWN);
  const held = (stage.held || []).slice(0, PROOF_SHOWN);
  return (
    <ul className="dtrack-proof" id={`dtrack-proof-${stage.id}`}>
      <li className="dtrack-meta">{t(HINTS[stage.id])}</li>
      {notStarted && DELIVERY_STAGES.includes(stage.id) && stage.status !== "done" && (
        <li className="dtrack-meta">{t("dtrackDeliveryRule")}</li>
      )}
      {(stage.status === "open" || stage.status === "partial") && <li className="dtrack-how">{t(HOWS[stage.id])}</li>}
      {stage.status === "unknown" && <li>{t(stage.reason ? REASONS[stage.reason] : "dtrackUnknown")}</li>}
      {stage.status === "partial" && stage.reason && <li>{t("dtrackSomeUnknown", { why: t(REASONS[stage.reason]) })}</li>}
      {shown.map((proof, index) => (
        <ProofLine key={index} project={project} proof={proof} showItem={many} />
      ))}
      {stage.proofs.length > shown.length && (
        <li className="dtrack-meta">{t("dtrackMore", { count: stage.proofs.length - shown.length })}</li>
      )}
      {stage.status === "open" && !stage.proofs.length && <li>{t("dtrackNoRecord")}</li>}
      {many && stage.missing.length > 0 && (
        <li>
          {t("dtrackMissing", { ids: "" })}
          <ItemLinks project={project} ids={stage.missing} />
        </li>
      )}
      {held.length > 0 && <li className="dtrack-warn">{t("dtrackHeld")}</li>}
      {held.map((proof, index) => (
        <ProofLine key={`held-${index}`} project={project} proof={proof} showItem={many} />
      ))}
      {(stage.context || []).slice(0, PROOF_SHOWN).map((proof, index) => (
        <ProofLine key={`context-${index}`} project={project} proof={proof} showItem={many} />
      ))}
    </ul>
  );
}

/** Where the item stands by its state: "New since 24 Nov 2026 · not started". */
export function stateLine(track: Track): string {
  const state = track.state ? (track.stateAt ? t("dtrackStateSince", { state: track.state, date: day(track.stateAt) }) : track.state) : "";
  const phase =
    track.phase === "done"
      ? t("dtrackPhaseDone")
      : track.started
        ? t("dtrackStartedCount", { count: track.started.count, total: track.started.total })
        : track.phase === "started"
          ? t("dtrackPhaseStarted")
          : t("dtrackPhaseNotStarted");
  // "Done since …" already says it; the phase word would repeat it.
  return [state, track.phase === "done" && state ? "" : phase].filter(Boolean).join(" · ");
}

/** One plain sentence on what is missing next, in its group: "Ready to start: 3 of 4. Missing: Tests ready." */
function nextLine(track: Track): string {
  const next = track.stages.find((stage) => stage.id === track.next);
  if (!next) return "";
  if (READY_STAGES.includes(next.id)) {
    const done = track.stages.filter((stage) => READY_STAGES.includes(stage.id) && stage.status === "done").length;
    return t("dtrackReadyMissing", { done, total: READY_STAGES.length, stage: stageLabel(next.id) });
  }
  return t("dtrackDeliveryWaiting", { stage: stageLabel(next.id) });
}

function StageButtons({
  track,
  ids,
  open,
  onToggle,
}: {
  track: Track;
  ids: readonly StageId[];
  open?: StageId;
  onToggle: (id: StageId) => void;
}): React.JSX.Element {
  return (
    <ol className="dtrack-stages">
      {track.stages
        .filter((stage) => ids.includes(stage.id))
        .map((stage) => (
          <li
            key={stage.id}
            className={`dtrack-stage dtrack-${stage.status}${stage.id === track.next ? " dtrack-next" : ""}${stage.id === open ? " dtrack-shown" : ""}`}
            title={stageTitle(stage)}
          >
            <button
              type="button"
              aria-expanded={stage.id === open}
              aria-controls={`dtrack-proof-${stage.id}`}
              onClick={() => onToggle(stage.id)}
            >
              {stage.status === "done" ? <IconCheck size={11} /> : <i className="dtrack-dot" aria-hidden="true" />}
              <span>{stageLabel(stage.id)}</span>
              {stage.status === "partial" && stage.total > 1 && (
                <small>
                  {stage.done}/{stage.total}
                </small>
              )}
            </button>
          </li>
        ))}
    </ol>
  );
}

export function TrackStrip({
  project,
  track,
  capped,
  many,
  actionLabel,
  onAction,
  initialOpen,
}: {
  project: AdoProject;
  track: Track;
  capped?: boolean;
  /** A Feature or Epic: proof lines name the Story or Bug they belong to. */
  many?: boolean;
  /** The next step's button, when its action is on for this project. */
  actionLabel?: string;
  onAction?: () => void;
  /** The stage whose proof shows first (for tests and pictures). */
  initialOpen?: StageId;
}): React.JSX.Element {
  const [open, setOpen] = React.useState<StageId | undefined>(initialOpen);
  const next = track.stages.find((stage) => stage.id === track.next);
  const shown = track.stages.find((stage) => stage.id === open);
  const toggle = (id: StageId) => setOpen((current) => (current === id ? undefined : id));
  const notStarted = track.phase === "notStarted";
  return (
    <div className="dtrack">
      <div className="rollup-head">
        <strong>{t("dtrackTitle")}</strong>
        <span>{stateLine(track)}</span>
      </div>
      {next && (
        <p className="dtrack-next-line">
          {nextLine(track)} <span className="dtrack-meta">{t(HOWS[next.id])}</span>
        </p>
      )}
      {track.heldItems && track.heldItems.length > 0 && (
        <small className="tex-legend dtrack-warn">
          {many || !track.state ? (
            <>
              {t("dtrackHeldItems", { ids: "" })}
              <ItemLinks project={project} ids={track.heldItems} />
            </>
          ) : (
            t("dtrackHeldWarn", { state: track.state })
          )}
        </small>
      )}
      <div className="dtrack-group">
        <small className="dtrack-group-name">{t("dtrackGroupReady")}</small>
        <StageButtons track={track} ids={READY_STAGES} open={open} onToggle={toggle} />
      </div>
      <div className="dtrack-group">
        <small className="dtrack-group-name">{t("dtrackGroupDelivery")}</small>
        <StageButtons track={track} ids={DELIVERY_STAGES} open={open} onToggle={toggle} />
      </div>
      {shown ? (
        <StageProof project={project} stage={shown} many={!!many} notStarted={notStarted} />
      ) : (
        <small className="tex-legend">{t("dtrackOpenHint")}</small>
      )}
      {track.gaps && track.gaps.length > 0 && (
        <small className="tex-legend dtrack-warn">{t("dtrackGaps", { stages: track.gaps.map(stageLabel).join(", ") })}</small>
      )}
      {!shown && next && next.missing.length > 0 && next.total > 1 && (
        <small className="tex-legend dtrack-missing">
          {t("dtrackMissing", { ids: "" })}
          <ItemLinks project={project} ids={next.missing} />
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
 * points; their run dates are read here. Until then (or when the tracker is off) Tested shows as unknown.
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
  const [dated, setDated] = React.useState<{ source: TrackTests; tests: TrackTests }>();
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
  React.useEffect(() => {
    if (!tests) return;
    let active = true;
    datePoints(project, tests.points)
      .then((points) => active && setDated({ source: tests, tests: { points } }))
      .catch(() => active && setDated({ source: tests, tests }));
    return () => {
      active = false;
    };
  }, [project, tests]);
  if (!loaded || loaded.key !== key) return <span className="spinner" />;
  if (loaded.error) return <p className="box-note">{t("dtrackLoadFailed", { error: loaded.error })}</p>;
  // Until the run dates are read, Tested stays unknown rather than counting passes it can't date.
  const ready = tests && dated?.source === tests ? dated.tests : undefined;
  const track = deliveryTrack({ ...loaded.data!.input, ...(ready ? { tests: ready } : {}) });
  const label = track.action ? actionFor(track.action) : undefined;
  return (
    <TrackStrip
      project={project}
      track={track}
      capped={loaded.data!.capped}
      many={level === "portfolio"}
      actionLabel={label}
      onAction={track.action ? () => onAction(track.action!) : undefined}
    />
  );
}

function plainError(reason: unknown): string {
  const friendly = friendlyError(reason);
  return friendly.key ? t(friendly.key) : friendly.text;
}
