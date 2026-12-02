// The chat cards of Backlog design: the size check before a large design, the design's summary with the button that
// opens the designer, and the results of creating and undoing.
import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, rows } from "../../chat/cards";
import { IconAlert, IconBoard, IconCheck, IconRetry, IconTrash } from "../../chat/icons";
import { tb, useBacklogTexts } from "./texts";
import { AppEnvContext } from "../../platform/appEnv";
import { BacklogDesigner, roleLabel } from "./designer";
import { ROLES, Role } from "./model";
import { CREATE_BACKLOG, DESIGN_BACKLOG, RECYCLE_BACKLOG } from "./toolsBacklogDesign";

export const backlogDesignCards: CardModule = {
  tools: [DESIGN_BACKLOG, CREATE_BACKLOG, RECYCLE_BACKLOG],
  render: (name, data, collapsed) =>
    name === DESIGN_BACKLOG && data.needsConfirmation ? (
      <ConfirmCard data={data} />
    ) : name === DESIGN_BACKLOG && typeof data.draftId === "string" ? (
      <DesignCard data={data} collapsed={collapsed} />
    ) : name === CREATE_BACKLOG && (Array.isArray(data.created) || data.refused) ? (
      <CreatedCard data={data} />
    ) : name === RECYCLE_BACKLOG && typeof data.moved === "number" ? (
      <RecycledCard data={data} />
    ) : null,
};

function ConfirmCard({ data }: { data: Dict }): React.JSX.Element {
  useBacklogTexts();
  const actions = React.useContext(CardActionsContext);
  const [started, setStarted] = React.useState(false);
  return (
    <Card icon={<IconBoard size={16} />} title={tb("backlogConfirmTitle")} meta={String(data.source || "")}>
      <div className="bd-card">
        <p>{tb("backlogConfirmText", { chars: Number(data.chars || 0).toLocaleString(), calls: Number(data.estimate || 0) })}</p>
        {actions?.run && !started && (
          <div className="intake-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setStarted(true);
                actions.run?.(DESIGN_BACKLOG, (data.args as Dict) || {});
              }}
            >
              <IconCheck size={14} />
              {tb("backlogConfirmGo")}
            </button>
          </div>
        )}
        {started && <p className="hint">{tb("backlogConfirmStarted")}</p>}
      </div>
    </Card>
  );
}

function DesignCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  useBacklogTexts();
  const env = React.useContext(AppEnvContext);
  const [open, setOpen] = React.useState(false);
  const byRole = (data.byRole || {}) as Partial<Record<Role, number>>;
  const types = (data.types || {}) as Partial<Record<Role, string>>;
  const fields = (data.fields || {}) as { total?: number; filled?: number; people?: number };
  const attention = Number(data.attention || 0);
  const questions = rows<string>(data.openQuestions);
  const outline = rows<{ role: Role; title: string }>(data.outline);
  const reimport = data.reimport as { unchanged?: number; changed?: number } | undefined;
  const share = fields.total ? Math.round(((fields.filled || 0) / fields.total) * 100) : undefined;
  return (
    <Card icon={<IconBoard size={16} />} title={tb("backlogCardTitle")} meta={String(data.source || "")} collapsed={collapsed}>
      <div className="bd-card">
        <div className="bd-card-counts">
          {ROLES.filter((role) => byRole[role]).map((role) => (
            <span key={role} className="chip">
              <b>{byRole[role]}</b> {types[role] || roleLabel(role)}
            </span>
          ))}
        </div>
        <p className="hint">
          {[
            share !== undefined ? tb("backlogCardFields", { share }) : "",
            fields.people ? tb("backlogCardPeople", { count: fields.people }) : "",
            data.team ? tb("backlogCardTeam", { team: String(data.team) }) : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {reimport && (reimport.unchanged || reimport.changed) ? (
          <p className="bd-note" role="note">
            <IconAlert size={13} /> {tb("backlogCardReimport", { unchanged: reimport.unchanged || 0, changed: reimport.changed || 0 })}
          </p>
        ) : null}
        {attention > 0 && (
          <p className="bd-note" role="note">
            <IconAlert size={13} /> {tb("backlogCardAttention", { count: attention })}
          </p>
        )}
        {outline.length > 0 && (
          <ul className="bd-card-outline">
            {outline.slice(0, 12).map((entry, index) => (
              <li key={index} className={entry.role}>
                {entry.title}
              </li>
            ))}
            {outline.length > 12 && <li className="hint">{tb("backlogCardMore", { count: outline.length - 12 })}</li>}
          </ul>
        )}
        {questions.length > 0 && (
          <details className="bd-questions">
            <summary>{tb("backlogOpenQuestions", { count: questions.length })}</summary>
            <ul>
              {questions.map((question) => (
                <li key={question}>{question}</li>
              ))}
            </ul>
          </details>
        )}
        {env && (
          <div className="intake-actions">
            <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
              <IconBoard size={14} />
              {tb("backlogOpenDesigner")}
            </button>
            <span className="hint">{tb("backlogCardHint")}</span>
          </div>
        )}
        {open && <BacklogDesigner draftId={String(data.draftId)} onClose={() => setOpen(false)} />}
      </div>
    </Card>
  );
}

interface CreatedRow {
  id: number;
  type: string;
  title: string;
  url: string;
  updated?: boolean;
}

function CreatedCard({ data }: { data: Dict }): React.JSX.Element {
  useBacklogTexts();
  const actions = React.useContext(CardActionsContext);
  const env = React.useContext(AppEnvContext);
  const [open, setOpen] = React.useState(false);
  const created = rows<CreatedRow>(data.created);
  const refused = rows<{ ref: string; title: string; problems: string }>(data.refused);
  const draftId = typeof data.draftId === "string" ? data.draftId : "";
  const fresh = created.filter((row) => !row.updated);
  const remaining = Number(data.remaining || 0);
  const failed = typeof data.problem === "string" ? data.problem : "";
  const title = refused.length
    ? tb("backlogRefusedTitle", { count: refused.length })
    : failed
      ? tb("backlogStoppedTitle", { count: created.length })
      : tb("backlogCreatedTitle", { count: fresh.length });
  return (
    <Card icon={refused.length || failed ? <IconAlert size={16} /> : <IconCheck size={16} />} title={title}>
      <div className="bd-card">
        {failed && <p className="error-block">{failed}</p>}
        {refused.length > 0 && (
          <ul className="intake-issues">
            {refused.map((row) => (
              <li key={row.ref}>
                <strong>{row.title}</strong>: {row.problems}
              </li>
            ))}
          </ul>
        )}
        {created.length > 0 && (
          <ul className="bd-created-list">
            {created.slice(0, 60).map((row) => (
              <li key={row.id}>
                <a href={row.url} target="_blank" rel="noopener noreferrer">
                  #{row.id}
                </a>{" "}
                <span className="hint">{row.type}</span> {row.title}
                {row.updated && <span className="bd-pill changed">{tb("backlogUpdatedPill")}</span>}
              </li>
            ))}
            {created.length > 60 && <li className="hint">{tb("backlogCardMore", { count: created.length - 60 })}</li>}
          </ul>
        )}
        {(data.linkFailures as unknown[] | undefined)?.length ? <p className="hint">{tb("backlogLinkFailures")}</p> : null}
        {actions?.propose && draftId && (
          <div className="intake-actions">
            {refused.length > 0 && env && (
              <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
                {tb("backlogFixInDesigner")}
              </button>
            )}
            {remaining > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => actions.propose?.(CREATE_BACKLOG, { draftId, title: tb("backlogTheRest") })}
              >
                <IconRetry size={14} />
                {tb("backlogRetryRest", { count: remaining })}
              </button>
            )}
            {fresh.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() =>
                  actions.propose?.(RECYCLE_BACKLOG, { draftId, ids: fresh.map((row) => row.id), title: tb("backlogUndoTitle") })
                }
              >
                <IconTrash size={14} />
                {tb("backlogUndoAll", { count: fresh.length })}
              </button>
            )}
          </div>
        )}
        {open && <BacklogDesigner draftId={draftId} onClose={() => setOpen(false)} />}
      </div>
    </Card>
  );
}

function RecycledCard({ data }: { data: Dict }): React.JSX.Element {
  useBacklogTexts();
  const moved = Number(data.moved || 0);
  const failed = rows<{ id: number; error: string }>(data.failed);
  return (
    <Card icon={<IconTrash size={16} />} title={tb("backlogRecycledTitle", { count: moved })}>
      <div className="bd-card">
        <p className="hint">{tb("backlogRecycledHint")}</p>
        {failed.length > 0 && (
          <ul className="intake-issues">
            {failed.map((row) => (
              <li key={row.id}>
                #{row.id}: {row.error}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
