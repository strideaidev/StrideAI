import * as React from "react";
import { SKILL_IDS } from "../../assistant/skills";
import { IconExternal, IconPlus, IconSpark, IconTeammate } from "../../chat/icons";
import { InlineText } from "../../chat/markdown";
import { t } from "../../i18n";
import { safeHref } from "../../lib/safeUrl";
import { errorText } from "../../lib/errors";
import { AdoProject, writeWikiPage } from "../../platform/ado";
import type { TeammateSettings } from "../../settings/settingsStore";
import type { DutyRun } from "../desk/desk";
import { dutyKey } from "../desk/desk";
import { LIBRARY_SOURCE } from "../teammates/libraryStore";
import { projectWikiOf, WIKI_SOURCE, wikiPagePathFor } from "../teammates/loader";
import { Playbook, slugId, Teammate, TeammateLibrary } from "../teammates/spec";
import { ROLE_TEMPLATES, RoleTemplate, teammatePage } from "./templates";

const SKILL_LABEL: Record<string, string> = {
  sprints: "Sprints",
  estimation: "Estimation",
  safe: "SAFe",
  backlog: "Backlog",
  charts: "Charts",
  documents: "Documents",
  queries: "Queries",
  tests: "Tests",
  pullrequests: "Pull requests",
  code: "Code",
  pipelines: "Pipelines",
  wiki: "Wiki",
  security: "Security",
  screenshots: "Screenshots",
  intake: "Intake",
  visualize: "Diagrams",
  bulk: "Bulk",
  discovery: "Discovery",
};

function sourceLabel(teammate: { source: Teammate["source"] }): string {
  if (teammate.source.repository === WIKI_SOURCE) return t("teamSourceWiki");
  if (teammate.source.repository === LIBRARY_SOURCE) return t("teamSourceSettings");
  return t("teamSourceRepo", { name: teammate.source.repository });
}

export interface TeamPageProps {
  project: AdoProject;
  library: TeammateLibrary;
  /** Some sources are still being read, so more teammates may come. */
  loading: boolean;
  settings: TeammateSettings;
  runs: Record<string, DutyRun>;
  busy: boolean;
  onChat: (teammateId: string) => void;
  onRunDuties: (teammate: Teammate) => void;
  onOpenSettings: () => void;
  onSaved: () => void;
}

/** The AI teammates page: what a teammate is, every teammate as a card, where it comes from, and a form that writes a new one into the wiki. */
export function TeamPage({
  project,
  library,
  loading,
  settings,
  runs,
  busy,
  onChat,
  onRunDuties,
  onOpenSettings,
  onSaved,
}: TeamPageProps): React.JSX.Element {
  const [creating, setCreating] = React.useState(false);
  // The explanation stays open while there are no teammates yet; after that it is as the person left it.
  const [what, setWhat] = React.useState<boolean>();
  const whatOpen = what ?? (!loading && library.teammates.length === 0);
  const root = settings.wikiRoot;
  const repos = !settings.enabled ? t("teamReposOff") : settings.repositories.length ? settings.repositories.join(", ") : t("teamReposAll");
  return (
    <div className="team-page">
      <header className="team-head">
        <IconTeammate size={20} />
        <div className="grow">
          <h1>{t("teamTitle")}</h1>
          <p className="hint">{t("teamHint")}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setCreating(!creating)} aria-expanded={creating}>
          <IconPlus size={14} />
          {t("teamNew")}
        </button>
      </header>
      {creating && (
        <NewTeammateForm
          project={project}
          settings={settings}
          existing={library.teammates.map((teammate) => teammate.id)}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            onSaved();
          }}
        />
      )}
      <details className="card team-what" open={whatOpen}>
        <summary
          onClick={(event) => {
            event.preventDefault();
            setWhat(!whatOpen);
          }}
        >
          {t("teamWhatTitle")}
        </summary>
        <p>{t("teamWhatBody")}</p>
        <ul>
          <li>{t("teamWhatNotPerson")}</li>
          <li>{t("teamWhatAccess")}</li>
          <li>{t("teamWhatApproval")}</li>
          <li>{t("teamWhatDuties")}</li>
        </ul>
      </details>
      {loading && (
        <p className="hint" role="status">
          <span className="spinner tiny" /> {t("teamLoading")}
        </p>
      )}
      <div className="team-grid">
        {library.teammates.map((teammate) => {
          const duties = teammate.duties;
          const lastRun = duties
            .map((duty) => runs[dutyKey(teammate.id, duty)])
            .filter((run): run is DutyRun => !!run)
            .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
          const editHref = safeHref(teammate.source.url);
          return (
            <article className="team-card" key={teammate.id}>
              <div className="team-card-head">
                <span className="team-avatar" aria-hidden="true">
                  <IconSpark size={16} />
                </span>
                <div className="grow">
                  <strong>
                    {teammate.name}
                    <span className="ai-mark" title={t("teammateNotPerson")}>
                      {t("aiMark")}
                    </span>
                  </strong>
                  <small className="muted">{sourceLabel(teammate)}</small>
                </div>
              </div>
              <p>{teammate.description || teammate.instructions.split("\n")[0].slice(0, 140)}</p>
              {teammate.skills.length > 0 && (
                <div className="team-skills">
                  {teammate.skills.map((skill) => (
                    <span className="chip small" key={skill}>
                      {SKILL_LABEL[skill] || skill}
                    </span>
                  ))}
                </div>
              )}
              <small className="muted">
                {duties.length ? t("teamDutiesCount", { count: duties.length }) : t("teamNoDuties")}
                {lastRun ? ` · ${t("deskLastRun", { when: new Date(lastRun.startedAt).toLocaleString(), by: lastRun.by })}` : ""}
              </small>
              <div className="team-actions">
                <button type="button" className="btn btn-small btn-primary" disabled={busy} onClick={() => onChat(teammate.id)}>
                  {t("teamChat")}
                </button>
                {duties.length > 0 && (
                  <button type="button" className="btn btn-small" disabled={busy} onClick={() => onRunDuties(teammate)}>
                    {t("teamRunDuties")}
                  </button>
                )}
                {editHref ? (
                  <a className="btn btn-small btn-ghost" href={editHref} target="_blank" rel="noopener noreferrer">
                    {t("teamEdit")} <IconExternal size={12} />
                  </a>
                ) : teammate.source.repository === LIBRARY_SOURCE ? (
                  <button type="button" className="btn btn-small btn-ghost" onClick={onOpenSettings}>
                    {t("teamEditInSettings")}
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
      {library.playbooks.length > 0 && (
        <section className="card team-playbooks">
          <h2>{t("teamPlaybooks")}</h2>
          <p className="hint">{t("teamPlaybooksHint", { root })}</p>
          <ul className="lens-list">
            {library.playbooks.map((playbook: Playbook) => (
              <li className="lens-row team-playbook" key={playbook.id}>
                <span className="team-playbook-text">
                  <strong>
                    {playbook.name} <code>{playbook.id}</code>
                  </strong>
                  <small>{playbook.description}</small>
                  <small className="muted">{sourceLabel(playbook)}</small>
                </span>
                {safeHref(playbook.source.url) && (
                  <a className="link-button" href={safeHref(playbook.source.url)} target="_blank" rel="noopener noreferrer">
                    {t("teamEdit")}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="card team-sources">
        <h2>{t("teamSourcesTitle")}</h2>
        <ol>
          <li>{t("teamSourcesSettings")}</li>
          <li>{settings.wiki ? t("teamSourcesWiki", { root }) : t("teamWikiOff")}</li>
          <li>
            <InlineText text={t("teamSourcesRepos", { repos })} />
          </li>
        </ol>
        {library.issues.length > 0 && (
          <button type="button" className="link-button" onClick={onOpenSettings}>
            {t("teamIssues", { count: library.issues.length })}
          </button>
        )}
      </section>
    </div>
  );
}

function NewTeammateForm({
  project,
  settings,
  existing,
  onClose,
  onSaved,
}: {
  project: AdoProject;
  settings: TeammateSettings;
  existing: string[];
  onClose: () => void;
  onSaved: () => void;
}): React.JSX.Element {
  const [templateId, setTemplateId] = React.useState(ROLE_TEMPLATES[0].id);
  const template = ROLE_TEMPLATES.find((entry) => entry.id === templateId) || ROLE_TEMPLATES[0];
  const [fields, setFields] = React.useState(() => fromTemplate(template));
  const [status, setStatus] = React.useState<{ text: string; error?: boolean; url?: string }>();
  const [saving, setSaving] = React.useState(false);
  const pick = (next: RoleTemplate) => {
    setTemplateId(next.id);
    setFields(fromTemplate(next));
  };
  const id = slugId(fields.name);
  const duplicate = !!id && existing.includes(id);
  const save = async () => {
    setSaving(true);
    setStatus(undefined);
    try {
      const wiki = await projectWikiOf(project);
      if (!wiki) throw new Error(t("teamWikiMissing"));
      const saved = await writeWikiPage(
        project,
        wiki,
        wikiPagePathFor(settings.wikiRoot, "agent", fields.name),
        teammatePage({
          ...fields,
          duties: fields.duties
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean),
        }),
      );
      setStatus({ text: t("teamSaved", { name: fields.name.trim() }), url: saved.remoteUrl });
      onSaved();
    } catch (error) {
      setStatus({ text: t("teamSaveProblem", { error: errorText(error) }), error: true });
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="card team-new">
      <p className="hint">{t("teamNewHint")}</p>
      {!settings.wiki && <p className="error-text">{t("teamWikiOff")}</p>}
      <div className="preset-row" role="group" aria-label={t("teamTemplate")}>
        <span className="hint">{t("teamTemplate")}</span>
        {ROLE_TEMPLATES.map((entry) => (
          <button type="button" key={entry.id} className={`chip ${entry.id === templateId ? "on" : ""}`} onClick={() => pick(entry)}>
            {t(entry.name)}
          </button>
        ))}
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="team-name">{t("teamName")}</label>
          <input
            id="team-name"
            className="input"
            value={fields.name}
            maxLength={60}
            onChange={(event) => setFields({ ...fields, name: event.target.value })}
          />
          {duplicate ? (
            <small className="error-text">{t("teamDuplicate", { id })}</small>
          ) : (
            <small className="hint">{t("teamNameHint")}</small>
          )}
        </div>
        <div className="field grow">
          <label htmlFor="team-description">{t("teamDescription")}</label>
          <input
            id="team-description"
            className="input"
            value={fields.description}
            maxLength={200}
            onChange={(event) => setFields({ ...fields, description: event.target.value })}
          />
        </div>
      </div>
      <div className="field">
        <span className="hint">{t("teamSkills")}</span>
        <div className="team-skills">
          {SKILL_IDS.map((skill) => (
            <label className={`chip ${fields.skills.includes(skill) ? "on" : ""}`} key={skill}>
              <input
                type="checkbox"
                className="visually-hidden"
                checked={fields.skills.includes(skill)}
                onChange={(event) =>
                  setFields({
                    ...fields,
                    skills: event.target.checked ? [...fields.skills, skill] : fields.skills.filter((item) => item !== skill),
                  })
                }
              />
              {SKILL_LABEL[skill] || skill}
            </label>
          ))}
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={fields.readOnly} onChange={(event) => setFields({ ...fields, readOnly: event.target.checked })} />
        <span>{t("teamReadOnly")}</span>
      </label>
      <div className="field">
        <label htmlFor="team-instructions">{t("teamInstructions")}</label>
        <textarea
          id="team-instructions"
          className="input"
          rows={7}
          value={fields.instructions}
          onChange={(event) => setFields({ ...fields, instructions: event.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor="team-duties">{t("teamDuties")}</label>
        <textarea
          id="team-duties"
          className="input"
          rows={3}
          value={fields.duties}
          onChange={(event) => setFields({ ...fields, duties: event.target.value })}
        />
      </div>
      <div className="intake-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={saving || !settings.wiki || !id || duplicate || fields.instructions.trim().length < 10}
          onClick={() => void save()}
        >
          {saving ? t("docPreparing") : t("teamSave")}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          {t("pinCancel")}
        </button>
        {status && (
          <span className={status.error ? "error-text" : "hint"} role={status.error ? "alert" : "status"}>
            {status.text}{" "}
            {safeHref(status.url) && (
              <a href={safeHref(status.url)} target="_blank" rel="noopener noreferrer">
                {t("docOpen")}
              </a>
            )}
          </span>
        )}
      </div>
    </section>
  );
}

function fromTemplate(template: RoleTemplate) {
  return {
    name: template.id === "custom" ? "" : t(template.name),
    description: template.id === "custom" ? "" : t(template.description),
    skills: [...template.skills],
    readOnly: template.readOnly,
    instructions: template.instructions,
    duties: template.duties.join("\n"),
  };
}
