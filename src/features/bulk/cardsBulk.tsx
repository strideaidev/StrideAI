import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, rows } from "../../chat/cards";
import { IconCheck, IconEdit } from "../../chat/icons";
import { t } from "../../i18n";
import { BulkChange, summarizeChanges } from "./bulk";
import { APPLY_BULK, REVIEW_BULK } from "./toolsBulk";

export const bulkCards: CardModule = {
  tools: [REVIEW_BULK, APPLY_BULK],
  render: (name, data) =>
    name === REVIEW_BULK && Array.isArray(data.changes) ? (
      <BulkReviewCard data={data} />
    ) : name === APPLY_BULK && typeof data.updated === "number" ? (
      <BulkDoneCard data={data} />
    ) : null,
};

interface ReviewRow extends BulkChange {
  title: string;
  url: string;
  before: Record<string, unknown>;
  currentTags: string;
}

const short = (value: unknown, max = 80) => {
  const text =
    value === undefined || value === null || value === ""
      ? ""
      : typeof value === "string"
        ? value.replace(/\s+/g, " ")
        : JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};
const fieldName = (field: string) => field.split(".").pop() || field;

function BulkReviewCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const initial = rows<ReviewRow>(data.changes).map((change) => ({
    ...change,
    fields: change.fields && typeof change.fields === "object" ? change.fields : {},
  }));
  const issues = rows<string>(data.issues);
  const mayChange = (data.mayChange || { fields: [], comments: false, tags: false }) as {
    fields: string[];
    comments: boolean;
    tags: boolean;
  };
  const [changes, setChanges] = React.useState(initial);
  const [included, setIncluded] = React.useState<Record<number, boolean>>(() =>
    Object.fromEntries(initial.map((change) => [change.id, !change.skipped])),
  );
  const [open, setOpen] = React.useState<number>();
  const [proposed, setProposed] = React.useState(false);
  const selected = changes.filter((change) => included[change.id] && !change.skipped);
  const summary = summarizeChanges(selected);
  const update = (id: number, patch: Partial<ReviewRow>) =>
    setChanges(changes.map((change) => (change.id === id ? { ...change, ...patch } : change)));
  const apply = () => {
    if (!actions?.propose || !selected.length) return;
    actions.propose(APPLY_BULK, {
      summary: t("bulkSummaryLine", { count: selected.length, instruction: short(data.instruction, 60) }),
      changes: selected.map(({ id, fields, comment, addTags, removeTags }) => ({
        id,
        fields,
        ...(comment ? { comment } : {}),
        ...(addTags?.length ? { addTags } : {}),
        ...(removeTags?.length ? { removeTags } : {}),
      })),
    });
    setProposed(true);
  };
  return (
    <Card icon={<IconEdit size={16} />} title={t("bulkReviewTitle", { count: changes.length })} meta={short(data.instruction, 90)}>
      <div className="intake-summary">
        <span>{t("bulkSelected", { count: selected.length, total: changes.length })}</span>
        <span>{t("bulkKinds", { fields: summary.fieldChanges, comments: summary.comments, tags: summary.tagChanges })}</span>
        <span className="spacer" />
        <button
          type="button"
          className="link-button"
          onClick={() => setIncluded(Object.fromEntries(changes.map((change) => [change.id, !change.skipped])))}
        >
          {t("intakeSelectAll")}
        </button>
        <button type="button" className="link-button" onClick={() => setIncluded({})}>
          {t("intakeSelectNone")}
        </button>
      </div>
      {issues.length > 0 && (
        <ul className="intake-issues">
          {issues.map((issue, index) => (
            <li key={index}>{issue}</li>
          ))}
        </ul>
      )}
      <table className="bulk-table">
        <thead>
          <tr>
            <th />
            <th>{t("bulkItem")}</th>
            <th>{t("bulkChange")}</th>
            <th>{t("bulkReason")}</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((change) => {
            const expanded = open === change.id;
            return (
              <React.Fragment key={change.id}>
                <tr className={change.skipped ? "skipped" : included[change.id] ? "" : "off"}>
                  <td>
                    <input
                      type="checkbox"
                      checked={!!included[change.id] && !change.skipped}
                      disabled={proposed || !!change.skipped}
                      aria-label={t("intakeInclude", { title: change.title })}
                      onChange={(event) => setIncluded({ ...included, [change.id]: event.target.checked })}
                    />
                  </td>
                  <td>
                    <ExternalLink href={change.url}>#{change.id}</ExternalLink> {short(change.title, 50)}
                  </td>
                  <td>
                    {change.skipped ? (
                      <em className="muted">{t("bulkNoChange")}</em>
                    ) : (
                      <ul className="bulk-diff">
                        {Object.entries(change.fields || {}).map(([field, value]) => (
                          <li key={field}>
                            <b>{fieldName(field)}</b>: <s>{short(change.before?.[field], 40) || "—"}</s> → {short(value, 60)}
                          </li>
                        ))}
                        {change.comment && (
                          <li>
                            <b>{t("bulkComment")}</b>: {short(change.comment, 80)}
                          </li>
                        )}
                        {(change.addTags?.length || change.removeTags?.length) && (
                          <li>
                            <b>{t("bulkTags")}</b>: {change.addTags?.map((tag) => `+${tag}`).join(" ")}{" "}
                            {change.removeTags?.map((tag) => `−${tag}`).join(" ")}
                          </li>
                        )}
                      </ul>
                    )}
                  </td>
                  <td className="muted">
                    {short(change.reason, 90)}
                    {!change.skipped && !proposed && (
                      <button type="button" className="link-button" onClick={() => setOpen(expanded ? undefined : change.id)}>
                        {expanded ? t("intakeCollapse") : t("healthEdit")}
                      </button>
                    )}
                  </td>
                </tr>
                {expanded && !change.skipped && (
                  <tr className="bulk-edit">
                    <td />
                    <td colSpan={3}>
                      {Object.entries(change.fields || {}).map(([field, value]) => (
                        <div className="field" key={field}>
                          <label htmlFor={`bulk-${change.id}-${field}`}>{fieldName(field)}</label>
                          {typeof value === "string" && value.length > 60 ? (
                            <textarea
                              id={`bulk-${change.id}-${field}`}
                              className="input"
                              rows={4}
                              value={value}
                              onChange={(event) => update(change.id, { fields: { ...change.fields, [field]: event.target.value } })}
                            />
                          ) : (
                            <input
                              id={`bulk-${change.id}-${field}`}
                              className="input"
                              value={String(value ?? "")}
                              onChange={(event) =>
                                update(change.id, {
                                  fields: {
                                    ...change.fields,
                                    [field]: typeof value === "number" ? Number(event.target.value) : event.target.value,
                                  },
                                })
                              }
                            />
                          )}
                        </div>
                      ))}
                      {mayChange.comments && (
                        <div className="field">
                          <label htmlFor={`bulk-${change.id}-comment`}>{t("bulkComment")}</label>
                          <textarea
                            id={`bulk-${change.id}-comment`}
                            className="input"
                            rows={3}
                            value={change.comment || ""}
                            onChange={(event) => update(change.id, { comment: event.target.value || undefined })}
                          />
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
      {actions && !proposed && (
        <div className="intake-actions">
          <button type="button" className="btn btn-primary" disabled={!selected.length || !actions.propose} onClick={apply}>
            <IconCheck size={14} />
            {t("bulkApply", { count: selected.length })}
          </button>
          <span className="hint">{t("bulkApplyHint")}</span>
        </div>
      )}
      {proposed && <p className="hint">{t("intakeProposed")}</p>}
    </Card>
  );
}

function BulkDoneCard({ data }: { data: Dict }): React.JSX.Element {
  const items = rows<{ id: number; url: string; fields: number; comment: boolean; tags: boolean }>(data.items);
  const failed = rows<{ id: number; error: string }>(data.failed);
  return (
    <Card icon={<IconCheck size={16} />} title={t("bulkDoneTitle", { count: Number(data.updated) || 0 })} meta={String(data.summary || "")}>
      <p className="diagram-links">
        {items.map((item, index) => (
          <React.Fragment key={item.id}>
            {index ? ", " : ""}
            <ExternalLink href={item.url}>#{item.id}</ExternalLink>
          </React.Fragment>
        ))}
      </p>
      {failed.length > 0 && (
        <ul className="intake-issues">
          {failed.map((item) => (
            <li key={item.id}>
              #{item.id}: {item.error}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
