import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, Pill, rows, Tone } from "../../chat/cards";
import { IconBranch, IconComment } from "../../chat/icons";
import { MessageKey, t } from "../../i18n";
import { InlineText } from "../../chat/markdown";
import { Place, placesComment } from "./findImplementation";
import { FIND_IMPLEMENTATION } from "../oneClick/definitions";
import { rememberRepositories } from "./repoScope";

export const findCards: CardModule = {
  tools: [FIND_IMPLEMENTATION],
  render: (name, data) => (name === FIND_IMPLEMENTATION && Array.isArray(data.places) ? <FindCard data={data} /> : null),
};

export const CONFIDENCE: Record<string, { label: MessageKey; tone: Tone }> = {
  high: { label: "findHigh", tone: "done" },
  medium: { label: "findMedium", tone: "progress" },
  low: { label: "findLow", tone: "proposed" },
};

export type Shown = Place & { url?: string; terms?: string[] };
export type Scope = { all?: string[]; chosen?: string[]; searched?: number; skipped?: string[]; past?: string[] };

/** Names, the first few spelled out and the rest counted, so 50 repositories don't flood the card. */
export const someNames = (names: string[], shown = 5) =>
  names.length > shown ? `${names.slice(0, shown).join(", ")} +${names.length - shown}` : names.join(", ");

/**
 * Which repositories were searched, and a picker to choose them: all (one click) or a searchable list. The choice
 * runs the search again and is remembered for the project in this browser.
 */
export function RepoScope({
  scope,
  id,
  scopeKey,
  tool = FIND_IMPLEMENTATION,
}: {
  scope: Scope;
  id?: number;
  scopeKey: string;
  tool?: string;
}): React.JSX.Element | null {
  const actions = React.useContext(CardActionsContext);
  const all = rows<string>(scope.all).filter((name) => typeof name === "string");
  const chosen = rows<string>(scope.chosen).filter((name) => typeof name === "string");
  const [open, setOpen] = React.useState(false);
  const [filter, setFilter] = React.useState("");
  const [picked, setPicked] = React.useState<Set<string>>(() => new Set(chosen));
  if (!all.length) return null;
  const rerun = (names: string[]) => {
    if (!actions?.run || !id) return;
    if (scopeKey) rememberRepositories(scopeKey, names);
    actions.run(tool, { id, repositories: names });
  };
  const toggle = (name: string, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });
  const shown = all.filter((name) => name.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <div className="code-scope">
      <div className="code-scope-line">
        <span className="hint">
          {chosen.length ? t("codeScopeSome", { count: chosen.length, total: all.length }) : t("codeScopeAll", { count: all.length })}
        </span>
        {actions?.run && id ? (
          <button type="button" className="link-button" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t("codeScopeChoose")}
          </button>
        ) : null}
      </div>
      {open && (
        <div className="code-scope-picker">
          <button type="button" className="btn" onClick={() => rerun([])} disabled={!chosen.length}>
            {t("codeScopeAll", { count: all.length })}
          </button>
          <input
            className="input"
            type="search"
            value={filter}
            placeholder={t("codeScopeFilter")}
            aria-label={t("codeScopeFilter")}
            onChange={(event) => setFilter(event.target.value)}
          />
          <ul className="improve-missing code-scope-list">
            {shown.map((name) => (
              <li key={name}>
                <label>
                  <input type="checkbox" checked={picked.has(name)} onChange={(event) => toggle(name, event.target.checked)} />
                  <span>{name}</span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-primary" disabled={!picked.size} onClick={() => rerun([...picked])}>
            {t("codeScopeApply", { count: picked.size })}
          </button>
        </div>
      )}
    </div>
  );
}

/** The places, grouped by repository, each with its link, confidence, reason and the child items that land there. */
export function PlacesByRepo({
  places,
  childUrl = new Map(),
}: {
  places: Shown[];
  childUrl?: Map<number, { title?: string; url?: string }>;
}): React.JSX.Element {
  const byRepo = new Map<string, Shown[]>();
  for (const place of places) byRepo.set(place.repository, [...(byRepo.get(place.repository) || []), place]);
  return (
    <>
      {[...byRepo.entries()].map(([repository, entries]) => (
        <div key={repository} className="find-repo">
          <strong>{repository}</strong>
          <ul className="find-places">
            {entries.map((place) => {
              const confidence = CONFIDENCE[place.confidence] || CONFIDENCE.medium;
              return (
                <li key={place.path}>
                  <div className="find-path">
                    <ExternalLink href={place.url}>{place.kind === "folder" ? `${place.path}/` : place.path}</ExternalLink>
                    <Pill text={t(confidence.label)} tone={confidence.tone} />
                  </div>
                  {place.reason && (
                    <div className="hint">
                      <InlineText text={place.reason} />
                    </div>
                  )}
                  {place.items?.length ? (
                    <div className="find-items">
                      {place.items.map((child) => {
                        const known = childUrl.get(child);
                        return (
                          <span key={child} title={known?.title}>
                            <ExternalLink href={known?.url}>#{child}</ExternalLink>
                          </span>
                        );
                      })}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

function FindCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const item = (data.item || {}) as { id?: number; title?: string; url?: string };
  const tree = data.scope === "tree";
  const children = rows<{ id: number; title?: string; url?: string }>(data.children);
  const childUrl = new Map(children.map((child) => [child.id, child]));
  const scope = (data.repositories || {}) as Scope;
  const skipped = rows<string>(scope.skipped).filter((name) => typeof name === "string");
  const past = rows<string>(scope.past).filter((name) => typeof name === "string");
  const title = t(tree ? "studioCodeImpact" : "studioFind");
  const places = rows<Shown>(data.places);
  const terms = rows<string>(data.terms).filter((term) => typeof term === "string");
  const [saved, setSaved] = React.useState(false);
  const save = () => {
    if (!actions?.propose || !item.id || !places.length) return;
    actions.propose("add_work_item_comment", {
      id: item.id,
      text: placesComment(tree ? t("studioCodeImpact") : t("findTitle"), String(data.summary || ""), places),
    });
    setSaved(true);
  };
  return (
    <Card icon={<IconBranch size={16} />} title={title} meta={`#${item.id ?? ""} ${item.title || ""}`} url={item.url}>
      <div className="oneclick-body">
        {data.summary ? <p>{String(data.summary)}</p> : null}
        <RepoScope scope={scope} id={item.id} scopeKey={String(data.scopeKey || "")} />
        <PlacesByRepo places={places} childUrl={childUrl} />
        <p className="hint">
          {t(data.searched === "paths" ? "findSearchedPaths" : "findSearchedCode", { count: Number(data.candidates) || 0 })}
          {terms.length > 0 && ` · ${terms.join(", ")}`}
        </p>
        {tree && children.length > 0 && (
          <p className="hint">{t(data.childrenCapped ? "codeImpactCapped" : "codeImpactChildren", { count: children.length })}</p>
        )}
        {past.length > 0 && <p className="hint">{t("codeScopePast", { list: someNames(past) })}</p>}
        {skipped.length > 0 && (
          <p className="hint">{t("codeScopeSkipped", { count: Number(scope.searched) || 0, list: someNames(skipped) })}</p>
        )}
        {actions?.propose && places.length > 0 && !saved && (
          <div className="intake-actions">
            <button type="button" className="btn" onClick={save}>
              <IconComment size={14} />
              {t("findSave")}
            </button>
          </div>
        )}
        {saved && <p className="hint">{t("intakeProposed")}</p>}
      </div>
    </Card>
  );
}
