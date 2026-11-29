import * as React from "react";
import { t } from "../../i18n";
import type { AdoProject } from "../../platform/ado";
import type { TeammateSettings } from "../../settings/settingsStore";
import { IconRetry } from "../../chat/icons";
import { KNOWN_NAMES, libraryChanged, useTeammates } from "./useTeammates";
import { LibraryEditor } from "./libraryEditor";
import { AGENTS_FOLDER, PLAYBOOKS_FOLDER, Playbook, Teammate } from "./spec";

const EXAMPLE = `---
name: Product Owner
description: Keeps the backlog valuable and ready
tools: read-only
skills: [backlog, sprints]
---
You help the team keep a healthy backlog.
- Ask what outcome a request serves before writing stories.
- Write acceptance criteria as testable statements.`;

/** Settings → Teammates: where the agent.md and skill.md files come from and what was loaded. */
export function TeammatesTab({
  project,
  userName,
  settings,
  canManage,
  onChange,
}: {
  project: AdoProject;
  userName: string;
  settings: TeammateSettings;
  canManage: boolean;
  onChange: (settings: TeammateSettings) => void;
}): React.JSX.Element {
  const { library, files, loading, error, reload } = useTeammates(project, settings);
  const saved = settings.repositories.join("\n");
  const [repositoriesText, setRepositoriesText] = React.useState(saved);
  const [seen, setSeen] = React.useState(saved);
  // Saved or reloaded settings replace the text; typing in between keeps it.
  if (seen !== saved) {
    setSeen(saved);
    setRepositoriesText(saved);
  }
  const commitRepositories = () =>
    onChange({
      ...settings,
      repositories: [
        ...new Set(
          repositoriesText
            .split(/[\n,]/)
            .map((name) => name.trim())
            .filter(Boolean),
        ),
      ],
    });

  return (
    <>
      <LibraryEditor
        project={project}
        userName={userName}
        files={files}
        known={KNOWN_NAMES}
        canManage={canManage}
        onChanged={libraryChanged}
      />

      <section className="card">
        <h2>{t("teammatesWikiTitle")}</h2>
        <p className="hint">{t("teammatesWikiHint", { root: settings.wikiRoot })}</p>
        {canManage && (
          <>
            <label className="check">
              <input type="checkbox" checked={settings.wiki} onChange={(event) => onChange({ ...settings, wiki: event.target.checked })} />
              <span>
                <strong>{t("teammatesWikiEnabled")}</strong>
              </span>
            </label>
            <div className="field">
              <label htmlFor="teammate-wiki-root">{t("teammatesWikiRoot")}</label>
              <input
                id="teammate-wiki-root"
                className="input"
                value={settings.wikiRoot}
                maxLength={200}
                onChange={(event) => onChange({ ...settings, wikiRoot: `/${event.target.value.replace(/^\/+/, "")}` })}
              />
            </div>
          </>
        )}
        <p className="hint">{t("teammatesOrder")}</p>
      </section>

      <section className="card">
        <h2>{t("teammatesRepoTitle")}</h2>
        <p className="hint">{t("teammatesRepoHintNew")}</p>
        <p className="hint">
          <code>{`${AGENTS_FOLDER}/<name>/agent.md`}</code> · <code>{`${PLAYBOOKS_FOLDER}/<name>/skill.md`}</code>
        </p>
        {canManage && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(event) => onChange({ ...settings, enabled: event.target.checked })}
              />
              <span>
                <strong>{t("teammatesEnabled")}</strong>
                <small>{t("teammatesEnabledHint")}</small>
              </span>
            </label>
            <div className="field">
              <label htmlFor="teammate-repos">{t("teammatesRepos")}</label>
              <textarea
                id="teammate-repos"
                className="input"
                rows={3}
                placeholder={t("teammatesReposPlaceholder")}
                value={repositoriesText}
                onChange={(event) => setRepositoriesText(event.target.value)}
                onBlur={commitRepositories}
              />
              <small className="hint">{t("teammatesReposHint")}</small>
            </div>
          </>
        )}
        <div className="teammate-actions">
          <button type="button" className="btn btn-ghost" disabled={loading} onClick={reload}>
            <IconRetry size={14} />
            {loading ? t("loading") : t("teammatesReload")}
          </button>
          <span className="hint">
            {library.sources.length
              ? t("teammatesSources", {
                  count: library.sources.length,
                  files: library.sources.reduce((sum, source) => sum + source.files, 0),
                })
              : loading
                ? ""
                : t("teammatesNoFiles")}
          </span>
        </div>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="card">
        <h2>{t("teammatesLoaded", { count: library.teammates.length })}</h2>
        {library.teammates.length ? (
          <div className="teammate-list">{library.teammates.map((teammate) => teammateItem(teammate))}</div>
        ) : (
          <p className="hint">{t("teammatesEmpty")}</p>
        )}
      </section>

      <section className="card">
        <h2>{t("playbooksLoaded", { count: library.playbooks.length })}</h2>
        <p className="hint">{t("playbooksHint")}</p>
        {library.playbooks.length ? (
          <div className="teammate-list">{library.playbooks.map((playbook) => playbookItem(playbook))}</div>
        ) : (
          <p className="hint">{t("playbooksEmpty")}</p>
        )}
      </section>

      {library.issues.length > 0 && (
        <section className="card">
          <h2>{t("teammatesIssues", { count: library.issues.length })}</h2>
          <ul className="teammate-issues">
            {library.issues.map((issue, index) => (
              <li key={index}>
                <code>
                  {issue.repository}
                  {issue.path}
                </code>
                : {issue.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>{t("teammatesStartTitle")}</h2>
        <p className="hint">{t("teammatesStartHint")}</p>
        <pre className="teammate-example">
          <code>{EXAMPLE}</code>
        </pre>
        <ul className="teammate-fields">
          <li>{t("teammatesFieldName")}</li>
          <li>{t("teammatesFieldTools")}</li>
          <li>{t("teammatesFieldSkills")}</li>
          <li>{t("teammatesFieldMatch")}</li>
        </ul>
      </section>
    </>
  );
}

function teammateItem(teammate: Teammate): React.JSX.Element {
  return (
    <div className="teammate-item" key={teammate.id}>
      <strong>{teammate.name}</strong>
      <small>{teammate.tools ? t("teammateLimitedTools", { count: teammate.tools.length }) : t("teammateAllTools")}</small>
      {teammate.description && <small>{teammate.description}</small>}
      <span className="teammate-source">
        {teammate.source.repository}
        {teammate.source.path} @ {teammate.source.commit.slice(0, 8)}
      </span>
      {teammate.skills.length > 0 && (
        <span className="teammate-tags">
          {teammate.skills.map((skill) => (
            <em key={skill}>{skill}</em>
          ))}
        </span>
      )}
    </div>
  );
}

function playbookItem(playbook: Playbook): React.JSX.Element {
  return (
    <div className="teammate-item" key={playbook.id}>
      <strong>{playbook.name}</strong>
      <small>
        <code>playbook:{playbook.id}</code>
      </small>
      {playbook.description && <small>{playbook.description}</small>}
      <span className="teammate-source">
        {playbook.source.repository}
        {playbook.source.path} @ {playbook.source.commit.slice(0, 8)}
      </span>
      {(playbook.tools?.length || playbook.match) && (
        <span className="teammate-tags">
          {playbook.match && <em>{t("playbookAutoLoads")}</em>}
          {playbook.tools?.map((tool) => (
            <em key={tool}>{tool}</em>
          ))}
        </span>
      )}
    </div>
  );
}
