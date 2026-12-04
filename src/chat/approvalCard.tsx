import * as React from "react";
import { FileChange } from "../platform/ado";
import { toolLabel } from "../assistant/agent";
import { assessRisk, Risk } from "../assistant/guardrails";
import { readFileChanges, readNewItems } from "../assistant/tools/shared";
import { voteLabel } from "../assistant/tools/definitions/pullRequests";
import { htmlToText, ToolArgs } from "../assistant/toolkit";
import { LinksContext } from "./cards";
import { ChatImage } from "../assistant/chatClient";
import { PendingAction } from "../assistant/conversations";
import { IconComment, IconEdit } from "./icons";
import { Markdown } from "./markdown";
import { MessageKey, t } from "../i18n";
import { errorText } from "../lib/errors";
import { plannedPi } from "../features/safe/definitions";
import { plannedSecurityBugs } from "../features/security/definitions";
import { ParameterTable } from "../features/coverage/cardsCoverage";
import { ImageStrip } from "./turns";

interface ApprovalCardProps {
  action: PendingAction;
  index: number;
  total: number;
  busy: boolean;
  images: ChatImage[];
  fieldNames: ReadonlyMap<string, string>;
  /** High-risk changes need the confirmation word typed before Approve works. */
  confirmHighRisk: boolean;
  /** What the model read before proposing this change, as labels. */
  basedOn: string[];
  /** Why this person can't approve it under the project's safety settings. */
  blocked?: "off" | "managers";
  /** The changes waiting behind this one; with two or more, the card offers to decide them all at once. */
  queue?: PendingAction[];
  onDecide: (approve: boolean, args?: ToolArgs) => void;
  onDecideAll?: (approve: boolean) => void;
}

export function ApprovalCard({
  action,
  index,
  total,
  busy,
  images,
  fieldNames,
  confirmHighRisk,
  basedOn,
  blocked,
  queue = [],
  onDecide,
  onDecideAll,
}: ApprovalCardProps): React.JSX.Element {
  const links = React.useContext(LinksContext);
  const risk = React.useMemo(() => assessRisk(action.name, action.args), [action.name, action.args]);
  const [typed, setTyped] = React.useState("");
  const word = t("riskConfirmWord");
  const queueHighRisk = React.useMemo(
    () => confirmHighRisk && queue.some((entry) => assessRisk(entry.name, entry.args).level === "high"),
    [confirmHighRisk, queue],
  );
  const needsWord = confirmHighRisk && risk.level === "high";
  const typedWord = [word.toLowerCase(), "confirm"].includes(typed.trim().toLowerCase());
  const confirmed = !needsWord || typedWord;
  // Approve all covers every waiting change, so the word is needed when any of them is high risk.
  const confirmedAll = (!needsWord && !queueHighRisk) || typedWord;
  const canDecideAll = !!onDecideAll && queue.length > 0 && queue.every((entry) => !isEditableTool(entry.name));
  const [editing, setEditing] = React.useState(false);
  const isWiki = action.name === "save_wiki_page";
  const isPrDescription = action.name === "update_pull_request_description";
  const textKey = isWiki ? "content" : isPrDescription ? "description" : "text";
  const [text, setText] = React.useState(String(action.args[textKey] ?? ""));
  const proposedFolder = String(action.args.folder ?? "").trim() || "My Queries";
  const [folder, setFolder] = React.useState(proposedFolder);

  const value = (key: string) => String(action.args[key] ?? "").trim();
  const isComment = action.name === "add_work_item_comment" || action.name === "add_pull_request_comment";
  const editable = isComment || isWiki || isPrDescription;
  const isDecision = action.name === "decide_pipeline_approval" || action.name === "decide_release_approval";
  const isNegative =
    (isDecision && action.args.decision === "reject") ||
    (action.name === "vote_pull_request" && action.args.vote === "reject") ||
    action.name === "cancel_pipeline_run";
  let title: string;
  let verb: string;
  let body: React.JSX.Element;
  if (isComment) {
    if (action.name === "add_pull_request_comment") {
      const location = value("path")
        ? ` · ${t("prCommentOnLine", { file: value("path").split("/").pop() || value("path"), line: value("line") || "–" })}`
        : "";
      title = `${t("prCommentTitle", { id: value("id") })}${location}`;
    } else {
      title = t("commentTitle", { id: value("id") });
    }
    verb = t("postComment");
    body = editing ? (
      <textarea
        className="textarea"
        rows={10}
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t("commentText")}
      />
    ) : (
      <div className="approval-preview">
        <Markdown text={text} />
      </div>
    );
  } else if (isPrDescription) {
    title = t("prDescriptionTitle", { id: value("id") });
    verb = t("prDescriptionVerb");
    body = editing ? (
      <textarea
        className="textarea"
        rows={14}
        maxLength={4000}
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t("commentText")}
      />
    ) : (
      <div className="approval-preview">
        <Markdown text={text.replace(/<!--[\s\S]*?-->/g, "")} />
      </div>
    );
  } else if (isWiki) {
    title = t(action.args.mode === "append" ? "wikiAppendTitle" : "wikiSaveTitle", { path: value("path") });
    verb = t("wikiSaveVerb");
    body = editing ? (
      <textarea
        className="textarea"
        rows={14}
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t("commentText")}
      />
    ) : (
      <div className="approval-preview">
        <Markdown text={text} />
      </div>
    );
  } else if (action.name === "commit_changes") {
    title = t("commitTitle", { count: Array.isArray(action.args.changes) ? action.args.changes.length : 0, branch: value("branch") });
    verb = t("commitVerb");
    body = <FileChangesPreview args={action.args} />;
  } else if (action.name === "vote_pull_request") {
    title = t("prVoteTitle", { id: value("id") });
    verb = t("submitVote");
    body = (
      <dl className="approval-fields">
        <dt>{t("vote")}</dt>
        <dd>
          <span className={`vote-badge vote-${value("vote")}`}>{voteLabel(action.args.vote)}</span>
        </dd>
        {value("comment") && (
          <>
            <dt>{t("comment")}</dt>
            <dd className="pre">{value("comment")}</dd>
          </>
        )}
      </dl>
    );
  } else if (isDecision) {
    const pipeline = action.name === "decide_pipeline_approval";
    const approve = action.args.decision === "approve";
    title = t(
      pipeline ? (approve ? "pipelineApproveTitle" : "pipelineRejectTitle") : approve ? "releaseApproveTitle" : "releaseRejectTitle",
      { summary: value("summary") },
    );
    verb = approve ? t("voteApprove") : t("voteReject");
    body = (
      <dl className="approval-fields">
        <dt>{t("approvalIdLabel")}</dt>
        <dd>{value("approvalId")}</dd>
        {value("comment") && (
          <>
            <dt>{t("comment")}</dt>
            <dd className="pre">{value("comment")}</dd>
          </>
        )}
      </dl>
    );
  } else if (action.name === "save_query") {
    const shared = /^shared queries/i.test(folder);
    const choose = (toShared: boolean) =>
      setFolder(
        toShared
          ? /^shared queries/i.test(proposedFolder)
            ? proposedFolder
            : "Shared Queries"
          : /^my queries/i.test(proposedFolder)
            ? proposedFolder
            : "My Queries",
      );
    title = t("saveQueryTitle", { name: value("name") });
    verb = t("saveQueryVerb");
    body = (
      <>
        <div className="choice-group" role="radiogroup" aria-label={t("queryFolder")}>
          <label className={`choice${shared ? " selected" : ""}`}>
            <input type="radio" name={`folder-${action.toolCallId}`} checked={shared} disabled={busy} onChange={() => choose(true)} />
            <span>
              {t("querySharedChoice")}
              <small>{t("querySharedHint")}</small>
            </span>
          </label>
          <label className={`choice${shared ? "" : " selected"}`}>
            <input type="radio" name={`folder-${action.toolCallId}`} checked={!shared} disabled={busy} onChange={() => choose(false)} />
            <span>
              {t("queryMineChoice")}
              <small>{t("queryMineHint")}</small>
            </span>
          </label>
        </div>
        <dl className="approval-fields">
          <dt>{t("queryFolder")}</dt>
          <dd>{folder}</dd>
          <dt>{t("queryText")}</dt>
          <dd className="pre">{value("wiql")}</dd>
        </dl>
      </>
    );
  } else if (action.name === "attach_images_to_work_item") {
    title = toolLabel(action.name, action.args);
    verb = t("verbAttach");
    body = (
      <>
        {images.length ? <ImageStrip images={images} /> : <div className="error-block approval-error">{t("imagesMissing")}</div>}
        {value("comment") && (
          <dl className="approval-fields">
            <dt>{t("comment")}</dt>
            <dd className="pre">{value("comment")}</dd>
          </dl>
        )}
      </>
    );
  } else if (action.name === "reschedule_work_items") {
    const items = (Array.isArray(action.args.items) ? action.args.items : []) as ToolArgs[];
    title = value("summary") || toolLabel(action.name, action.args);
    verb = t("rescheduleVerb");
    body = (
      <table className="usage-table approval-table">
        <thead>
          <tr>
            <th>{t("timelineWorkItem")}</th>
            <th>{t("rescheduleStart")}</th>
            <th>{t("rescheduleTarget")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={index}>
              <td>
                {links ? (
                  <a href={links.workItemUrl(Number(item.id))} target="_blank" rel="noopener noreferrer">
                    #{String(item.id)}
                  </a>
                ) : (
                  `#${String(item.id)}`
                )}
              </td>
              <td>{String(item.start ?? "–")}</td>
              <td>{String(item.target ?? "–")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (action.name === "create_pi") {
    let plan: ReturnType<typeof plannedPi> | undefined;
    let problem = "";
    try {
      plan = plannedPi(action.args);
    } catch (error) {
      problem = errorText(error);
    }
    const teams = (Array.isArray(action.args.teams) ? action.args.teams : []).map(String).filter(Boolean);
    title = t("createPiTitle", { name: plan?.name || value("name") });
    verb = t("createVerb");
    body =
      problem || !plan ? (
        <div className="error-block approval-error">{problem}</div>
      ) : (
        <>
          <dl className="approval-fields">
            <dt>{t("createPiParent")}</dt>
            <dd>{value("parentPath") || t("createPiRoot")}</dd>
            {teams.length > 0 && (
              <>
                <dt>{t("createPiTeams")}</dt>
                <dd>{teams.join(", ")}</dd>
              </>
            )}
          </dl>
          <table className="usage-table approval-table">
            <thead>
              <tr>
                <th>{t("boardSprint")}</th>
                <th>{t("createPiStart")}</th>
                <th>{t("createPiFinish")}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="approval-parent">
                <td>
                  <strong>{plan.name}</strong>
                </td>
                <td>{plan.start}</td>
                <td>{plan.finish}</td>
              </tr>
              {plan.sprints.map((sprint) => (
                <tr key={sprint.name}>
                  <td>{sprint.name}</td>
                  <td>{sprint.start}</td>
                  <td>{sprint.finish}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
  } else if (action.name === "create_security_bugs") {
    let bugs: ReturnType<typeof plannedSecurityBugs> = [];
    let problem = "";
    try {
      bugs = plannedSecurityBugs(action.args);
    } catch (error) {
      problem = errorText(error);
    }
    title = t("secBugsTitle", { count: bugs.length });
    verb = t("createVerb");
    body = problem ? (
      <div className="error-block approval-error">{problem}</div>
    ) : (
      <>
        <table className="usage-table approval-table security-table">
          <thead>
            <tr>
              <th>{t("secSeverity")}</th>
              <th>{t("csvTitle")}</th>
            </tr>
          </thead>
          <tbody>
            {bugs.map((bug) => (
              <tr key={`${bug.repo}-${bug.key}`}>
                <td>
                  <span className={`sev-badge sev-${bug.severity}`}>{t(SEVERITY_LABELS[bug.severity])}</span>
                </td>
                <td className="security-alert">
                  {bug.bugTitle}
                  <small>
                    {[bug.repo, bug.pkg || (bug.file ? `${bug.file}${bug.line ? `:${bug.line}` : ""}` : ""), bug.cve]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="approval-note">{t("secBugsNote")}</p>
      </>
    );
  } else if (action.name === "record_test_results") {
    const results = (Array.isArray(action.args.results) ? action.args.results : []) as ToolArgs[];
    title = toolLabel(action.name, action.args);
    verb = t("verbSaveResults");
    body = (
      <ul className="approval-results">
        {results.slice(0, 60).map((result, index) => (
          <li key={index}>
            <strong>{RESULT_LABELS[String(result.outcome)] ? t(RESULT_LABELS[String(result.outcome)]) : String(result.outcome)}</strong>{" "}
            {String(result.title ?? `#${String(result.pointId)}`)}
            {[result.failedStep, result.comment].filter(Boolean).map((note, line) => (
              <div key={line} className="hint">
                {String(note)}
              </div>
            ))}
          </li>
        ))}
        {results.length > 60 && <li className="hint">{t("approvalQueueMore", { count: results.length - 60 })}</li>}
      </ul>
    );
  } else if (GENERIC_APPROVALS[action.name]) {
    title = toolLabel(action.name, action.args);
    verb = t(GENERIC_APPROVALS[action.name]);
    body = <ArgList args={action.args} />;
  } else if (action.name === "update_work_items") {
    const ids = (Array.isArray(action.args.ids) ? action.args.ids : []).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
    const fields = action.args.fields && typeof action.args.fields === "object" ? (action.args.fields as Record<string, unknown>) : {};
    title = value("summary") || toolLabel(action.name, action.args);
    verb = t("updateManyVerb", { count: ids.length });
    body = (
      <>
        <FieldList fields={fields} className="approval-fields" fieldNames={fieldNames} />
        <div className="approval-ids">
          <span className="approval-ids-label">{t("argWorkItems", { count: ids.length })}</span>
          {ids.map((id) => (
            <a key={id} href={links?.workItemUrl(id)} target="_blank" rel="noopener noreferrer">
              #{id}
            </a>
          ))}
        </div>
      </>
    );
  } else if (action.name === "create_backlog") {
    const counts = (action.args.counts && typeof action.args.counts === "object" ? action.args.counts : {}) as {
      byType?: Record<string, number>;
      created?: number;
      updated?: number;
    };
    const created = Number(counts.created || 0);
    const updated = Number(counts.updated || 0);
    title = t("backlogApproveTitle", { source: value("title") });
    verb = t("backlogApproveVerb", { count: created + updated });
    body = (
      <div className="approval-fields">
        <ul className="bd-approve-list">
          {Object.entries(counts.byType || {}).map(([type, count]) => (
            <li key={type}>
              <strong>{count}</strong> {type}
            </li>
          ))}
          {updated > 0 && <li>{t("backlogApproveUpdates", { count: updated })}</li>}
        </ul>
        <p className="hint">{action.args.applySprints ? t("backlogApproveSprints") : t("backlogApproveNoSprints")}</p>
        <p className="hint">{t("backlogApprovePrecheck")}</p>
      </div>
    );
  } else if (action.name === "recycle_backlog_items") {
    const ids = (Array.isArray(action.args.ids) ? action.args.ids : []).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
    title = t("backlogRecycleApproveTitle", { count: ids.length });
    verb = t("backlogRecycleApproveVerb", { count: ids.length });
    body = (
      <div className="approval-ids">
        <span className="approval-ids-label">{t("backlogRecycleApproveHint")}</span>
        {ids.slice(0, 80).map((id) => (
          <a key={id} href={links?.workItemUrl(id)} target="_blank" rel="noopener noreferrer">
            #{id}
          </a>
        ))}
      </div>
    );
  } else if (action.name === "create_work_items") {
    let items: ReturnType<typeof readNewItems> = [];
    let problem = "";
    try {
      items = readNewItems(action.args);
    } catch (error) {
      problem = errorText(error);
    }
    title = items.length === 1 ? t("createOneTitle", { type: items[0].type }) : t("createManyTitle", { count: items.length });
    verb = items.length === 1 ? t("createVerb") : t("createManyVerb", { count: items.length });
    body = problem ? (
      <div className="error-block approval-error">{problem}</div>
    ) : (
      <NewItemsPreview items={items} fieldNames={fieldNames} />
    );
  } else {
    title = t("updateTitle", { id: value("id") });
    verb = t("updateVerb");
    const fields = action.args.fields && typeof action.args.fields === "object" ? (action.args.fields as Record<string, unknown>) : {};
    body = <FieldList fields={fields} className="approval-fields" fieldNames={fieldNames} />;
  }

  return (
    <div className="approval" role="group" aria-label={t("approvalRequired")}>
      <div className="approval-head">
        <span className="approval-icon">{editable ? <IconComment size={16} /> : <IconEdit size={16} />}</span>
        <div className="approval-titles">
          <div className="approval-title">{title}</div>
          <div className="approval-sub">
            {t("approvalSub")}
            {total > 1 ? t("approvalOf", { index: index + 1, total }) : ""}
          </div>
        </div>
        {editable && (
          <button type="button" className="btn btn-ghost" onClick={() => setEditing(!editing)} disabled={busy}>
            {editing ? t("preview") : t("edit")}
          </button>
        )}
      </div>
      {body}
      <div className={`approval-risk risk-${risk.level}`} role="note">
        <span className="risk-badge">{t(RISK_LABELS[risk.level])}</span>
        <ul>
          {risk.reasons.map((reason) => (
            <li key={reason.key}>{t(reason.key, reason.values)}</li>
          ))}
          {risk.undoable && <li>{t("riskUndoable")}</li>}
          {risk.level !== "low" && basedOn.length > 0 && (
            <li className="risk-based-on">{t("riskBasedOn", { list: basedOn.join(", ") })}</li>
          )}
        </ul>
      </div>
      {blocked && (
        <div className="error-block approval-error" role="alert">
          {t(blocked === "off" ? "riskBlockedOff" : "riskBlockedManagers")}
        </div>
      )}
      {canDecideAll && (
        <div className="approval-queue">
          <div className="approval-queue-title">{t("approvalQueueTitle", { count: queue.length })}</div>
          <ul>
            {queue.slice(0, 8).map((entry) => (
              <li key={entry.toolCallId}>{toolLabel(entry.name, entry.args)}</li>
            ))}
            {queue.length > 8 && <li>{t("approvalQueueMore", { count: queue.length - 8 })}</li>}
          </ul>
        </div>
      )}
      {(needsWord || (canDecideAll && queueHighRisk)) && !blocked && (
        <label className="risk-confirm">
          <span>{t("riskConfirmPrompt", { word })}</span>
          <input
            className="input"
            value={typed}
            autoComplete="off"
            spellCheck={false}
            aria-label={t("riskConfirmPrompt", { word })}
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
      )}
      <div className="approval-actions">
        <button type="button" className="btn" onClick={() => onDecide(false)} disabled={busy}>
          {t("decline")}
        </button>
        <button
          type="button"
          className={`btn ${isNegative ? "btn-danger" : "btn-primary"}`}
          disabled={busy || !!blocked || !confirmed || (editable && !text.trim())}
          onClick={() =>
            onDecide(
              true,
              editable ? { ...action.args, [textKey]: text } : action.name === "save_query" ? { ...action.args, folder } : undefined,
            )
          }
        >
          {busy ? t("working") : verb}
        </button>
        {canDecideAll && (
          <>
            <span className="approval-actions-gap" />
            <button type="button" className="btn" onClick={() => onDecideAll?.(false)} disabled={busy}>
              {t("declineAll", { count: queue.length + 1 })}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !!blocked || !confirmedAll || (editable && !text.trim())}
              onClick={() => onDecideAll?.(true)}
            >
              {busy ? t("working") : t("approveAll", { count: queue.length + 1 })}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Comments and wiki pages are edited on their own card before approval, so they are never approved in a batch. */
function isEditableTool(name: string): boolean {
  return (
    name === "add_work_item_comment" ||
    name === "add_pull_request_comment" ||
    name === "save_wiki_page" ||
    name === "update_pull_request_description"
  );
}

const RISK_LABELS: Record<Risk, MessageKey> = { low: "riskLow", medium: "riskMedium", high: "riskHigh" };

const GENERIC_APPROVALS: Record<string, MessageKey> = {
  create_sprint: "createVerb",
  create_test_plan: "createVerb",
  create_test_suite: "createVerb",
  add_test_cases_to_suite: "verbAdd",
  set_test_outcomes: "verbSaveResults",
  run_pipeline: "verbRun",
  cancel_pipeline_run: "verbCancelRun",
  retry_pipeline_stage: "verbRetry",
  create_branch: "createVerb",
  create_pull_request: "prCreateVerb",
};

const RESULT_LABELS: Record<string, MessageKey> = {
  passed: "trunPass",
  failed: "trunFail",
  blocked: "trunBlock",
  notApplicable: "trunNotApplicable",
};

const SEVERITY_LABELS: Record<string, MessageKey> = { critical: "sevCritical", high: "sevHigh", medium: "sevMedium", low: "sevLow" };

const ARG_LABELS: Record<string, MessageKey> = {
  pipeline: "argPipeline",
  branch: "argBranch",
  parameters: "argParameters",
  variables: "argVariables",
  id: "argId",
  stage: "argStage",
  retryAllJobs: "argRetryAllJobs",
  name: "argName",
  iteration: "argIteration",
  areaPath: "argAreaPath",
  startDate: "argStartDate",
  endDate: "argEndDate",
  finishDate: "argFinishDate",
  description: "argDescription",
  planId: "argPlanId",
  suiteId: "argSuiteId",
  parentSuiteId: "argParentSuiteId",
  type: "argType",
  requirementId: "argRequirementId",
  query: "argQuery",
  testCaseIds: "argTestCaseIds",
  results: "argResults",
  team: "argTeam",
  parentPath: "argParentPath",
  repository: "argRepository",
  source: "argSource",
  target: "argTarget",
  title: "argTitle",
  workItemIds: "argWorkItemIds",
  draft: "argDraft",
  from: "argFrom",
  workItemId: "argWorkItem",
};

function argText(value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => (item && typeof item === "object" ? Object.values(item as Record<string, unknown>).join(" → ") : String(item)))
      .join("\n");
  }
  if (value && typeof value === "object")
    return Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => `${key} = ${String(item)}`)
      .join("\n");
  if (typeof value === "boolean") return value ? t("yes") : t("no");
  return String(value);
}

function ArgList({ args }: { args: ToolArgs }): React.JSX.Element {
  const entries = Object.entries(args).filter(
    ([, value]) =>
      value !== undefined &&
      value !== null &&
      value !== "" &&
      !(typeof value === "object" && !Array.isArray(value) && !Object.keys(value as object).length),
  );
  return (
    <dl className="approval-fields">
      {entries.map(([key, value]) => {
        const text = argText(value);
        return (
          <React.Fragment key={key}>
            <dt>{ARG_LABELS[key] ? t(ARG_LABELS[key]) : key}</dt>
            <dd className={text.includes("\n") || text.length > 80 ? "pre" : undefined}>{text}</dd>
          </React.Fragment>
        );
      })}
    </dl>
  );
}

function fieldLabel(fieldNames: ReadonlyMap<string, string>, referenceName: string): string {
  const known = fieldNames.get(referenceName.toLowerCase());
  if (known) return known;
  const last = referenceName.split(".").pop() || referenceName;
  return last.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function FieldList({
  fields,
  className,
  fieldNames,
}: {
  fields: Record<string, unknown>;
  className: string;
  fieldNames: ReadonlyMap<string, string>;
}): React.JSX.Element {
  const entries = Object.entries(fields).filter(([name]) => name !== "System.Title");
  if (!entries.length) return <></>;
  return (
    <dl className={className}>
      {entries.map(([name, raw]) => {
        const value = typeof raw === "string" ? raw : JSON.stringify(raw);
        // A rich text value is shown as a person reads it in the work item, not as its tags.
        const text = /^\s*<[a-z][\s\S]*>/i.test(value) ? htmlToText(value, 100000) : value;
        return (
          <React.Fragment key={name}>
            <dt title={name}>{fieldLabel(fieldNames, name)}</dt>
            <dd className={text.length > 80 ? "pre" : undefined}>{text.length > 600 ? `${text.slice(0, 600)}…` : text}</dd>
          </React.Fragment>
        );
      })}
    </dl>
  );
}

const CHANGE_LABELS: Record<FileChange["changeType"], MessageKey> = { add: "fileAdd", edit: "fileEdit", delete: "fileDelete" };

function FileChangesPreview({ args }: { args: ToolArgs }): React.JSX.Element {
  let changes: FileChange[] = [];
  let problem = "";
  try {
    changes = readFileChanges(args);
  } catch (error) {
    problem = errorText(error);
  }
  const base = String(args.baseBranch ?? "").trim();
  return (
    <>
      <dl className="approval-fields">
        <dt>{t("argRepository")}</dt>
        <dd>{String(args.repository ?? "")}</dd>
        <dt>{t("argBranch")}</dt>
        <dd>
          {String(args.branch ?? "")}{" "}
          <span className="muted-inline">({t("commitNewBranch", { base: base || t("commitDefaultBase") })})</span>
        </dd>
        <dt>{t("commitMessage")}</dt>
        <dd className="pre">{String(args.message ?? "")}</dd>
      </dl>
      {problem ? (
        <div className="error-block approval-error">{problem}</div>
      ) : (
        <div className="file-changes">
          {changes.map((change) => (
            <details className="file-change" key={change.path}>
              <summary>
                <span className={`change-tag change-${change.changeType}`}>{t(CHANGE_LABELS[change.changeType])}</span>
                <code>{change.path}</code>
                {change.content !== undefined && <small>{t("fileLines", { count: change.content.split(/\r?\n/).length })}</small>}
              </summary>
              {change.content !== undefined && (
                <pre>{change.content.length > 20000 ? `${change.content.slice(0, 20000)}…` : change.content}</pre>
              )}
            </details>
          ))}
        </div>
      )}
    </>
  );
}

function NewItemsPreview({
  items,
  fieldNames,
}: {
  items: ReturnType<typeof readNewItems>;
  fieldNames: ReadonlyMap<string, string>;
}): React.JSX.Element {
  const depth = new Map<string, number>();
  return (
    <div className="approval-items">
      {items.map((item, index) => {
        const level = item.parentRef ? (depth.get(item.parentRef) ?? 0) + 1 : 0;
        if (item.ref) depth.set(item.ref, level);
        return (
          <div className="new-item" key={index} style={level ? { marginLeft: Math.min(level, 4) * 22 } : undefined}>
            <div className="new-item-head">
              <span className="type-badge">{item.type}</span>
              <strong>{item.title}</strong>
            </div>
            {(item.parentId || item.testsId) && (
              <div className="new-item-meta">
                {item.parentId ? <span>{t("childOf", { id: item.parentId })}</span> : null}
                {item.testsId ? <span>{t("testsItem", { id: item.testsId })}</span> : null}
              </div>
            )}
            <FieldList fields={item.fields} className="new-item-fields" fieldNames={fieldNames} />
            {item.steps?.length ? (
              <ol className="test-steps">
                {item.steps.map((step, stepIndex) => (
                  <li key={stepIndex}>
                    {step.sharedStepsId ? (
                      <span>{t("coverageSharedStep", { id: step.sharedStepsId })}</span>
                    ) : (
                      <>
                        <span>{step.action}</span>
                        {step.expected && <em>{t("expected", { text: step.expected })}</em>}
                      </>
                    )}
                  </li>
                ))}
              </ol>
            ) : null}
            {item.parameters ? <ParameterTable parameters={item.parameters} /> : null}
          </div>
        );
      })}
    </div>
  );
}
