import * as React from "react";
import type { ModelTarget } from "../../assistant/chatClient";
import { IconRetry } from "../../chat/icons";
import { t } from "../../i18n";
import { errorText } from "../../lib/errors";
import type { AdoProject } from "../../platform/ado";
import { VectorSet, wikiVectors } from "./semantic";
import { BuildProgress, WikiIndex, wikiIndex } from "./wikiIndex";

/** The state of the wiki index in this browser, with a button to build or rebuild it. */
export function WikiIndexCard({ project, embedding }: { project: AdoProject; embedding?: ModelTarget }): React.JSX.Element {
  const [index, setIndex] = React.useState<WikiIndex>();
  const [vectors, setVectors] = React.useState<VectorSet>();
  const [noWiki, setNoWiki] = React.useState(false);
  const [progress, setProgress] = React.useState<{ step: "pages" | "vectors"; done: number; total: number }>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const run = async (fresh: boolean) => {
    setBusy(true);
    setError("");
    setProgress(undefined);
    try {
      const built = await wikiIndex(project, {
        fresh,
        onProgress: (step: BuildProgress) => setProgress({ step: "pages", ...step }),
      });
      setIndex(built);
      setNoWiki(!built);
      if (built && embedding) {
        setVectors(
          await wikiVectors(project, built, embedding, {
            fresh,
            onProgress: (done, total) => setProgress({ step: "vectors", done, total }),
          }),
        );
      } else setVectors(undefined);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
      setProgress(undefined);
    }
  };
  return (
    <div className="wiki-index">
      <div className="teammate-actions">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void run(false)}>
          <IconRetry size={14} />
          {busy ? t("loading") : t("wikiIndexBuild")}
        </button>
        {index && !busy && (
          <button type="button" className="btn btn-ghost" onClick={() => void run(true)}>
            {t("wikiIndexRebuild")}
          </button>
        )}
        {progress && (
          <span className="hint" role="status">
            {t(progress.step === "pages" ? "wikiIndexReading" : "wikiIndexEmbedding", { done: progress.done, total: progress.total })}
          </span>
        )}
        {index && !busy && (
          <span className="hint" role="status">
            {t("wikiIndexReady", {
              wiki: index.wiki.name,
              pages: index.pages.length,
              passages: index.chunks.length,
              when: new Date(index.builtAt).toLocaleString(),
            })}
            {index.fetched ? ` ${t("wikiIndexFetched", { count: index.fetched })}` : ""}
            {embedding
              ? ` ${vectors ? t("wikiIndexVectors", { covered: vectors.covered, passages: index.chunks.length, model: vectors.model }) : t("wikiIndexNoVectors")}`
              : ` ${t("wikiIndexLexical")}`}
          </span>
        )}
        {noWiki && !busy && <span className="hint">{t("teamWikiMissing")}</span>}
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {index && (index.issues.length > 0 || vectors?.incomplete) && (
        <ul className="teammate-issues">
          {index.issues.map((issue, position) => (
            <li key={position}>{issue}</li>
          ))}
          {vectors?.incomplete && <li>{vectors.incomplete}</li>}
        </ul>
      )}
    </div>
  );
}
