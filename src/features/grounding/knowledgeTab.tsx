import * as React from "react";
import { ErrorNote } from "../../chat/errorNote";
import { t } from "../../i18n";
import type { AdoProject } from "../../platform/ado";
import { IconRetry } from "../../chat/icons";
import { errorText } from "../../lib/errors";
import { supportsEmbeddings, type ModelTarget } from "../../assistant/chatClient";
import type { Connection } from "../../settings/settingsStore";
import { WikiIndexCard } from "../wikiSearch/wikiIndexCard";
import { GroundingSettings } from "./grounding";
import { SourceIndex, sourceIndex } from "./sources";
import { ProductKnowledgeCard } from "../productKnowledge/knowledgeCard";

/** Settings → Knowledge: which wiki pages and repository folders ground the answers, and the model behind AI wiki search. */
export function KnowledgeTab({
  project,
  grounding,
  connections = [],
  embedding,
  canManage,
  onChange,
}: {
  project: AdoProject;
  grounding: GroundingSettings;
  /** The project's model connections, to pick the one that embeds. */
  connections?: Connection[];
  /** The embedding model as this person would call it, for the index status; undefined when none is ready. */
  embedding?: ModelTarget;
  canManage: boolean;
  onChange: (grounding: GroundingSettings) => void;
}): React.JSX.Element {
  const [wikiText, setWikiText] = React.useState(grounding.wikiPaths.join("\n"));
  const [repoText, setRepoText] = React.useState(grounding.repoFolders.map((folder) => `${folder.repository}:${folder.path}`).join("\n"));
  const [index, setIndex] = React.useState<SourceIndex>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const commit = () =>
    onChange({
      ...grounding,
      wikiPaths: wikiText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      repoFolders: repoText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [repository, ...rest] = line.split(":");
          return { repository: repository.trim(), path: rest.join(":").trim() || "/" };
        }),
    });
  const test = async () => {
    setBusy(true);
    setError("");
    try {
      setIndex(await sourceIndex(project, grounding, true));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  const embeddable = connections.filter((connection) => supportsEmbeddings(connection.provider));
  const chosenConnection = grounding.embedding?.connectionId || "";
  const [embeddingModel, setEmbeddingModel] = React.useState(grounding.embedding?.model || "");
  const setEmbedding = (connectionId: string, model: string) => {
    const next = { ...grounding };
    if (connectionId && model.trim()) next.embedding = { connectionId, model: model.trim() };
    else delete next.embedding;
    onChange(next);
  };
  return (
    <>
      <section className="card">
        <h2>{t("wikiSearchTitle")}</h2>
        <p className="hint">{t("wikiSearchHint")}</p>
        <div className="field-row">
          <div className="field">
            <label htmlFor="embedding-connection">{t("wikiSearchConnection")}</label>
            <select
              id="embedding-connection"
              className="input"
              disabled={!canManage}
              value={embeddable.some((connection) => connection.id === chosenConnection) ? chosenConnection : ""}
              onChange={(event) => setEmbedding(event.target.value, embeddingModel)}
            >
              <option value="">{t("wikiSearchNoEmbedding")}</option>
              {embeddable.map((connection) => (
                <option key={connection.id} value={connection.id}>
                  {connection.name || connection.provider}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="embedding-model">{t("wikiSearchModel")}</label>
            <input
              id="embedding-model"
              className="input"
              disabled={!canManage || !chosenConnection}
              placeholder="text-embedding-3-small"
              value={embeddingModel}
              onChange={(event) => setEmbeddingModel(event.target.value)}
              onBlur={() => setEmbedding(chosenConnection, embeddingModel)}
            />
            <small className="hint">{t("wikiSearchModelHint")}</small>
          </div>
        </div>
        <WikiIndexCard project={project} embedding={embedding} />
      </section>
      <section className="card">
        <h2>{t("knowledgeTitle")}</h2>
        <p className="hint">{t("knowledgeHint")}</p>
        <label className="check">
          <input
            type="checkbox"
            checked={grounding.enabled}
            disabled={!canManage}
            onChange={(event) => onChange({ ...grounding, enabled: event.target.checked })}
          />
          <span>
            <strong>{t("knowledgeEnabled")}</strong>
            <small>{t("knowledgeEnabledHint")}</small>
          </span>
        </label>
        <div className="field">
          <label htmlFor="knowledge-wiki">{t("knowledgeWiki")}</label>
          <textarea
            id="knowledge-wiki"
            className="input"
            rows={3}
            disabled={!canManage}
            placeholder={"/Architecture\n/Process/Definition of Done"}
            value={wikiText}
            onChange={(event) => setWikiText(event.target.value)}
            onBlur={commit}
          />
        </div>
        <div className="field">
          <label htmlFor="knowledge-repos">{t("knowledgeRepos")}</label>
          <textarea
            id="knowledge-repos"
            className="input"
            rows={3}
            disabled={!canManage}
            placeholder={"web:/docs\nplatform:/adr"}
            value={repoText}
            onChange={(event) => setRepoText(event.target.value)}
            onBlur={commit}
          />
          <small className="hint">{t("knowledgeReposHint")}</small>
        </div>
        <div className="teammate-actions">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || (!grounding.wikiPaths.length && !grounding.repoFolders.length)}
            onClick={() => void test()}
          >
            <IconRetry size={14} />
            {busy ? t("loading") : t("knowledgeTest")}
          </button>
          {index && (
            <span className="hint">{t("knowledgeIndexed", { documents: index.documents.length, passages: index.chunks.length })}</span>
          )}
        </div>
        {error && <ErrorNote error={error} />}
        {index && index.issues.length > 0 && (
          <ul className="teammate-issues">
            {index.issues.map((issue, position) => (
              <li key={position}>{issue}</li>
            ))}
          </ul>
        )}
        {index && index.documents.length > 0 && (
          <ul className="teammate-issues">
            {index.documents.slice(0, 30).map((document) => (
              <li key={document.id}>
                <code>{document.title}</code> · {document.chars.toLocaleString()} {t("knowledgeChars")}
              </li>
            ))}
            {index.documents.length > 30 && <li>+{index.documents.length - 30}</li>}
          </ul>
        )}
      </section>
      <ProductKnowledgeCard
        project={project}
        products={grounding.products}
        canManage={canManage}
        onChange={(products) => onChange({ ...grounding, products })}
      />
    </>
  );
}
