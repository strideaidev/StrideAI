// The Tags page in the StrideAI section: every tag with how many items carry it, a cloud of the most used, tags that
// look like one tag written differently, and merging or renaming tags on every item after the person confirms. It only
// reads until then, uses no AI, and each change is a normal save by the person, so their own permissions apply.
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { ErrorNote } from "../../chat/errorNote";
import { AdoProject, initializeAdo, workItemUrl } from "../../platform/ado";
import { detectLanguage, getLanguage, loadLanguage, setLanguage } from "../../i18n";
import { errorText } from "../../lib/errors";
import { loadSettings } from "../../settings/settingsStore";
import { finishStart } from "../../platform/startTimes";
import { applyMerge, LoadedTags, loadMergePlan, loadTags, MergeResult } from "./loadTags";
import { cloudSize, MergePlan, tagGroups, tagNameProblem, TagUsage } from "./tags";
import { tg } from "./text";

/** Rows shown in the full list before the person narrows it. */
const LIST_LIMIT = 300;
/** Tags in the cloud. */
const CLOUD_LIMIT = 60;

type Progress = { read: number; total: number } | undefined;

function NameProblem({ name }: { name: string }): React.JSX.Element | null {
  const problem = tagNameProblem(name);
  if (!problem) return null;
  return (
    <small className="hint tags-problem">
      {tg(problem === "empty" ? "nameEmpty" : problem === "separator" ? "nameSeparator" : "nameLong")}
    </small>
  );
}

function Confirm(props: {
  plan: MergePlan;
  busy: { done: number } | undefined;
  onApply: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  const { plan, busy } = props;
  return (
    <section className="card tags-confirm" role="dialog" aria-label={tg("confirmTitle")}>
      <h2>{tg("confirmTitle")}</h2>
      {plan.changes.length ? (
        <>
          <p>
            {tg("confirmText", {
              count: plan.changes.length,
              target: `«${plan.target}»`,
              sources: plan.sources.map((source) => `«${source}»`).join(", "),
            })}
          </p>
          <p className="hint">{tg("confirmNote")}</p>
        </>
      ) : (
        <p>{tg("nothingToChange")}</p>
      )}
      {busy && <p className="hint">{tg("applying", { done: busy.done, total: plan.changes.length })}</p>}
      <div className="boards-bar">
        {plan.changes.length > 0 && (
          <button type="button" className="btn btn-small" disabled={!!busy} onClick={props.onApply}>
            {tg("apply", { count: plan.changes.length })}
          </button>
        )}
        <button type="button" className="btn btn-small btn-ghost" disabled={!!busy} onClick={props.onCancel}>
          {tg("cancel")}
        </button>
      </div>
    </section>
  );
}

function Outcome({ project, result }: { project: AdoProject; result: MergeResult }): React.JSX.Element {
  return (
    <section className="card tags-outcome" aria-live="polite">
      {result.changed.length > 0 && <p>{tg("doneText", { count: result.changed.length })}</p>}
      {result.skipped.length > 0 && <p className="hint">{tg("skippedText", { count: result.skipped.length })}</p>}
      {result.failed.length > 0 && (
        <>
          <p>{tg("failedText", { count: result.failed.length })}</p>
          <ul className="tags-failed">
            {result.failed.slice(0, 20).map((failure) => (
              <li key={failure.id}>
                <a href={workItemUrl(project, failure.id)} target="_blank" rel="noreferrer">
                  #{failure.id}
                </a>{" "}
                <small className="hint">{failure.error}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function TagsApp(): React.JSX.Element {
  const [project, setProject] = React.useState<AdoProject>();
  const [enabled, setEnabled] = React.useState(true);
  const [data, setData] = React.useState<LoadedTags>();
  const [progress, setProgress] = React.useState<Progress>();
  const [error, setError] = React.useState("");
  const [filter, setFilter] = React.useState("");
  const [picked, setPicked] = React.useState<string[]>([]);
  const [name, setName] = React.useState("");
  const [plan, setPlan] = React.useState<MergePlan>();
  const [busy, setBusy] = React.useState<{ done: number }>();
  const [result, setResult] = React.useState<MergeResult>();

  const read = React.useCallback(async (adoProject: AdoProject) => {
    setError("");
    setData(undefined);
    setProgress({ read: 0, total: 0 });
    try {
      setData(await loadTags(adoProject, (done, total) => setProgress({ read: done, total })));
    } catch (reason) {
      setError(tg("failed", { error: errorText(reason) }));
    } finally {
      setProgress(undefined);
    }
  }, []);

  React.useEffect(() => {
    SDK.ready()
      .then(async () => {
        const adoProject = await initializeAdo();
        const settings = await loadSettings(adoProject);
        const language = settings.uiLanguage || detectLanguage();
        await loadLanguage(language).catch(() => undefined);
        setLanguage(language);
        setProject(adoProject);
        setEnabled(settings.shared.features.tagCleanup);
        finishStart("tags");
        SDK.notifyLoadSucceeded();
        if (settings.shared.features.tagCleanup) await read(adoProject);
      })
      .catch((reason: unknown) => {
        setError(errorText(reason));
        SDK.notifyLoadFailed(errorText(reason));
      });
  }, [read]);

  const groups = React.useMemo(() => (data ? tagGroups(data.usages) : []), [data]);
  const max = data?.usages[0]?.count || 1;
  const cloud = React.useMemo(
    () => (data ? [...data.usages.slice(0, CLOUD_LIMIT)].sort((a, b) => a.name.localeCompare(b.name, getLanguage())) : []),
    [data],
  );
  const shown = React.useMemo(() => {
    const text = filter.trim().toLowerCase();
    return (data?.usages || []).filter((usage) => !text || usage.name.toLowerCase().includes(text));
  }, [data, filter]);

  const propose = async (sources: string[], target: string) => {
    if (!project || tagNameProblem(target)) return;
    setResult(undefined);
    setError("");
    setBusy({ done: 0 });
    try {
      setPlan(await loadMergePlan(project, sources, target));
    } catch (reason) {
      setError(tg("failed", { error: errorText(reason) }));
    } finally {
      setBusy(undefined);
    }
  };
  const apply = async () => {
    if (!project || !plan) return;
    setBusy({ done: 0 });
    try {
      const outcome = await applyMerge(project, plan, (done) => setBusy({ done }));
      setResult(outcome);
      setPlan(undefined);
      setPicked([]);
      setName("");
      await read(project);
    } finally {
      setBusy(undefined);
    }
  };
  const toggle = (usage: TagUsage, on: boolean) => {
    const next = on ? [...picked, usage.name] : picked.filter((tag) => tag !== usage.name);
    setPicked(next);
    // The most used of the picked tags is the name suggested to keep, until the person types their own.
    if (!name || picked.includes(name)) {
      const best = (data?.usages || []).find((entry) => next.includes(entry.name));
      setName(best?.name || "");
    }
  };

  if (!project && !error) return <p className="hint capacity-page">{tg("reading", { read: 0, total: "…" })}</p>;
  return (
    <div className="capacity-page tags-page">
      <div className="boards-head">
        <div className="grow">
          <h1>{tg("title")}</h1>
          <p className="hint">{tg("pageHint")}</p>
        </div>
        {project && enabled && (
          <button type="button" className="btn btn-small btn-ghost" disabled={!!progress || !!busy} onClick={() => void read(project)}>
            {tg("reload")}
          </button>
        )}
      </div>
      {error && <ErrorNote error={error} />}
      {!enabled ? (
        <section className="card">
          <p>{tg("off")}</p>
        </section>
      ) : progress ? (
        <p className="hint">
          <span className="spinner" /> {tg("reading", { read: progress.read, total: progress.total || "…" })}
        </p>
      ) : data && project ? (
        <>
          {plan && <Confirm plan={plan} busy={busy} onApply={() => void apply()} onCancel={() => setPlan(undefined)} />}
          {result && <Outcome project={project} result={result} />}
          {!data.usages.length ? (
            <section className="card">
              <p>{tg("none")}</p>
            </section>
          ) : (
            <>
              <p className="hint">
                {tg("summary", { tags: data.usages.length, items: data.items.length })}
                {data.capped ? ` ${tg("capped", { count: data.scanned })}` : ""}
              </p>
              <section className="card">
                <h2>{tg("cloudTitle")}</h2>
                <div className="tags-cloud">
                  {cloud.map((usage) => (
                    <button
                      key={usage.name}
                      type="button"
                      className={`tags-cloud-tag${picked.includes(usage.name) ? " picked" : ""}`}
                      style={{ fontSize: `${cloudSize(usage.count, max)}px` }}
                      title={`${usage.name}: ${usage.count}`}
                      aria-pressed={picked.includes(usage.name)}
                      onClick={() => toggle(usage, !picked.includes(usage.name))}
                    >
                      {usage.name}
                    </button>
                  ))}
                </div>
              </section>
              <section className="card">
                <h2>{tg("groupsTitle")}</h2>
                {!groups.length ? (
                  <p className="hint">{tg("groupsNone")}</p>
                ) : (
                  <ul className="tags-groups">
                    {groups.map((group) => (
                      <li key={group.tags.map((tag) => tag.name).join("|")} className="tags-group">
                        <div className="tags-chain">
                          {group.tags.map((tag, index) => (
                            <span key={tag.name} className={`tags-chip${index === 0 ? " keep" : ""}`}>
                              {tag.name} <small>{tag.count}</small>
                            </span>
                          ))}
                        </div>
                        <small className="hint">{tg(group.reason === "typo" ? "reasonTypo" : "reasonSpelling")}</small>
                        <button
                          type="button"
                          className="btn btn-small btn-ghost"
                          disabled={!!busy}
                          onClick={() =>
                            void propose(
                              group.tags.map((tag) => tag.name),
                              group.tags[0].name,
                            )
                          }
                        >
                          {tg("mergeGroup", { tag: group.tags[0].name })}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="card">
                <h2>{tg("allTitle")}</h2>
                <div className="boards-bar tags-bar">
                  <input
                    className="input"
                    value={filter}
                    placeholder={tg("filter")}
                    aria-label={tg("filter")}
                    onChange={(event) => setFilter(event.target.value)}
                  />
                  {picked.length > 0 && (
                    <>
                      <span className="hint">{tg("selected", { count: picked.length })}</span>
                      <input
                        className="input"
                        value={name}
                        aria-label={tg("newName")}
                        placeholder={tg("newName")}
                        maxLength={410}
                        onChange={(event) => setName(event.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-small"
                        disabled={!!busy || !!tagNameProblem(name)}
                        onClick={() => void propose(picked, name)}
                      >
                        {tg("mergeSelected")}
                      </button>
                      <button type="button" className="btn btn-small btn-ghost" onClick={() => setPicked([])}>
                        {tg("clear")}
                      </button>
                    </>
                  )}
                </div>
                {picked.length > 0 && <NameProblem name={name} />}
                <table className="usage-table tags-table">
                  <thead>
                    <tr>
                      <th aria-label={tg("selected", { count: picked.length })} />
                      <th>{tg("colTag")}</th>
                      <th>{tg("colItems")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.slice(0, LIST_LIMIT).map((usage) => (
                      <tr key={usage.name}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={usage.name}
                            checked={picked.includes(usage.name)}
                            onChange={(event) => toggle(usage, event.target.checked)}
                          />
                        </td>
                        <td>{usage.name}</td>
                        <td>
                          <span className="tags-count">
                            <i style={{ width: `${Math.max(2, (usage.count / max) * 100)}%` }} />
                            <strong>{usage.count}</strong>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {shown.length > LIST_LIMIT && <p className="hint">{tg("shownOf", { shown: LIST_LIMIT, total: shown.length })}</p>}
              </section>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
