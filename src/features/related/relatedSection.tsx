// The Related section of the StrideAI box: the parent in one line with a bar for how far its children have come, and up
// to three items that read most like this one, each with a bar for how alike they are. Mark as duplicate puts the link
// into the open form after a confirmation; the item is saved only when the person saves it.
import * as React from "react";
import { AdoProject, collectionUrl } from "../../platform/ado";
import { addLinkToOpenForm } from "../../platform/host";
import { errorText } from "../../lib/errors";
import { LIKELY, loadRelated, LoadedRelated } from "./loadRelated";
import { rt } from "./text";

type Loaded = { id: number; data: LoadedRelated } | { id: number; error: string };

/** "Duplicate Of": this item is the duplicate, the other one the original. */
const DUPLICATE_OF = "System.LinkTypes.Duplicate-Reverse";

function Bar({ percent, className }: { percent: number; className: string }): React.JSX.Element {
  return (
    <span className={`rel-bar ${className}`} aria-hidden="true">
      <span style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </span>
  );
}

/** The box mounts it once per item (keyed by the item's ID), so a confirmation or a note never carries over to another item. */
export default function RelatedSection({ project, id }: { project: AdoProject; id: number }): React.JSX.Element | null {
  const [loaded, setLoaded] = React.useState<Loaded>();
  const [asking, setAsking] = React.useState<number>();
  const [added, setAdded] = React.useState<number[]>([]);
  const [status, setStatus] = React.useState("");

  React.useEffect(() => {
    let active = true;
    loadRelated(project, id)
      .then((data) => active && setLoaded({ id, data }))
      .catch((reason: unknown) => active && setLoaded({ id, error: errorText(reason) }));
    return () => {
      active = false;
    };
  }, [project, id]);

  if (!loaded || loaded.id !== id) return null;
  if ("error" in loaded) return <p className="box-note">{rt("loadFailed", { error: loaded.error })}</p>;
  const { parent, similar } = loaded.data;
  if (!parent && !similar.length) return null;

  const mark = async (target: number) => {
    setStatus("");
    try {
      await addLinkToOpenForm(DUPLICATE_OF, `${collectionUrl(project)}_apis/wit/workItems/${target}`);
      setAdded([...added, target]);
      setStatus(rt("added"));
    } catch (error) {
      setStatus(rt("addFailed", { error: errorText(error) }));
    } finally {
      setAsking(undefined);
    }
  };

  return (
    <div className="rel">
      {parent && (
        <div className="rel-row">
          <small className="rel-label">{rt("parent")}</small>
          <a className="rel-title" href={parent.url} target="_blank" rel="noopener noreferrer" title={parent.title}>
            {parent.type} #{parent.id} · {parent.title}
          </a>
          <small className="rel-meta">{parent.state}</small>
          {parent.summary && (
            <>
              <Bar percent={parent.summary.percent} className="rel-progress" />
              <small className="rel-meta">{rt("parentProgress", { percent: parent.summary.percent })}</small>
            </>
          )}
        </div>
      )}
      {similar.length > 0 && (
        <div className="rel-similar">
          <small className="rel-label">{rt("similar")}</small>
          <ul>
            {similar.map((match) => {
              const percent = Math.round(match.similarity * 100);
              const linked = match.linked || added.includes(match.id);
              return (
                <li key={match.id} className="rel-match">
                  <span className="rel-row">
                    <Bar percent={percent} className={match.similarity >= LIKELY ? "rel-likely" : "rel-alike"} />
                    <small className="rel-meta" title={match.similarity >= LIKELY ? rt("likely") : undefined}>
                      {rt("alike", { percent })}
                    </small>
                    <a className="rel-title" href={match.url} target="_blank" rel="noopener noreferrer" title={match.title}>
                      #{match.id} · {match.title}
                    </a>
                    <small className="rel-meta">{match.state}</small>
                    {linked ? (
                      <small className="rel-meta">{rt("linked")}</small>
                    ) : (
                      asking !== match.id && (
                        <button type="button" className="box-link" onClick={() => setAsking(match.id)}>
                          {rt("markDuplicate")}
                        </button>
                      )
                    )}
                  </span>
                  {asking === match.id && (
                    <span className="rel-confirm">
                      <small>{rt("confirm", { id: match.id })}</small>
                      <button type="button" className="btn" onClick={() => void mark(match.id)}>
                        {rt("yes")}
                      </button>
                      <button type="button" className="btn" onClick={() => setAsking(undefined)}>
                        {rt("cancel")}
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {status && (
        <p className="box-note" role="status">
          {status}
        </p>
      )}
    </div>
  );
}
