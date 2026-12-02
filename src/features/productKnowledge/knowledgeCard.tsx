import * as React from "react";
import { ErrorNote } from "../../chat/errorNote";
import { IconExternal } from "../../chat/icons";
import { errorText } from "../../lib/errors";
import { AdoProject, apiUrl, request } from "../../platform/ado/core";
import { listProjectTeams } from "../../platform/ado/teams";
import { listWikis, mainWiki, Wiki, wikiPageLink } from "../../platform/ado/wiki";
import { getLanguage } from "../../i18n";
import { MAX_PRODUCT_PAGES, ProductPages } from "../grounding/grounding";
import { KnowledgeRun, pageTargets } from "./knowledge";
import { loadRuns } from "./store";
import { tk } from "./texts";

const EMPTY: ProductPages = { enabled: false, areas: [], teams: [] };

/** Every area path in the project, as WIQL writes it ("Shop\Web\Checkout"). */
export async function listAreaPaths(project: AdoProject): Promise<string[]> {
  interface Node {
    path?: string;
    children?: Node[];
  }
  const root = await request<Node>(`${apiUrl(project, "classificationnodes/Areas")}?$depth=10&api-version=7.0`);
  const paths: string[] = [];
  const visit = (node: Node) => {
    const path = (node.path || "")
      .replace(/^\\/, "")
      .replace(/\\Area(\\|$)/i, "$1")
      .replace(/\\$/, "");
    if (path) paths.push(path);
    (node.children || []).forEach(visit);
  };
  visit(root);
  return paths;
}

function Picker<T>({
  label,
  options,
  chosen,
  name,
  disabled,
  onToggle,
}: {
  label: string;
  options: T[];
  chosen: (option: T) => boolean;
  name: (option: T) => string;
  disabled: boolean;
  onToggle: (option: T, on: boolean) => void;
}): React.JSX.Element {
  const [filter, setFilter] = React.useState("");
  const wanted = filter.trim().toLowerCase();
  const shown = options.filter((option) => !wanted || name(option).toLowerCase().includes(wanted));
  const count = options.filter(chosen).length;
  return (
    <div className="field pk-picker">
      <div className="pk-picker-head">
        <strong>{label}</strong>
        <small className="hint">{tk("pkChosen", { count, max: MAX_PRODUCT_PAGES })}</small>
      </div>
      {options.length > 8 && (
        <input
          className="input"
          type="search"
          aria-label={`${label}: ${tk("pkFilter")}`}
          placeholder={tk("pkFilter")}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      )}
      <ul className="pk-list">
        {shown.map((option) => {
          const on = chosen(option);
          return (
            <li key={name(option)}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={disabled || (!on && count >= MAX_PRODUCT_PAGES)}
                  onChange={(event) => onToggle(option, event.target.checked)}
                />
                <span>{name(option)}</span>
              </label>
            </li>
          );
        })}
        {!shown.length && <li className="hint">{tk("pkNone")}</li>}
      </ul>
    </div>
  );
}

/** Settings > Knowledge: which product areas and teams get a product knowledge page, and how each page is doing. */
export function ProductKnowledgeCard({
  project,
  products = EMPTY,
  canManage,
  onChange,
}: {
  project: AdoProject;
  products?: ProductPages;
  canManage: boolean;
  onChange: (products: ProductPages) => void;
}): React.JSX.Element {
  const [areas, setAreas] = React.useState<string[]>();
  const [teams, setTeams] = React.useState<{ id: string; name: string }[]>();
  const [runs, setRuns] = React.useState<Record<string, KnowledgeRun>>({});
  const [wiki, setWiki] = React.useState<Wiki>();
  const [error, setError] = React.useState("");
  const enabled = products.enabled;

  React.useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    Promise.all([listAreaPaths(project), listProjectTeams(project)])
      .then(([areaPaths, projectTeams]) => {
        if (!active) return;
        setAreas(areaPaths);
        setTeams(projectTeams.map((team) => ({ id: team.id, name: team.name })).sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch((reason: unknown) => active && setError(tk("pkLoadFailed", { error: errorText(reason) })));
    void loadRuns(project.id).then((loaded) => active && setRuns(loaded));
    void listWikis(project)
      .then((wikis) => active && setWiki(mainWiki(wikis)))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [project, enabled]);

  const date = (iso: string) => new Date(iso).toLocaleDateString(getLanguage(), { month: "short", day: "numeric" });
  const targets = pageTargets(products);
  return (
    <section className="card">
      <h2>{tk("pkTitle")}</h2>
      <p className="hint">{tk("pkHint")}</p>
      <label className="check">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!canManage}
          onChange={(event) => onChange({ ...products, enabled: event.target.checked })}
        />
        <span>
          <strong>{tk("pkEnable")}</strong>
          <small>{tk("pkEnableHint")}</small>
        </span>
      </label>
      {enabled && error && <ErrorNote error={error} />}
      {enabled && !error && (!areas || !teams) && <p className="hint">{tk("pkLoading")}</p>}
      {enabled && areas && teams && (
        <div className="pk-pickers">
          <Picker
            label={tk("pkAreas")}
            options={areas}
            name={(area) => area}
            chosen={(area) => products.areas.includes(area)}
            disabled={!canManage}
            onToggle={(area, on) =>
              onChange({ ...products, areas: on ? [...products.areas, area] : products.areas.filter((item) => item !== area) })
            }
          />
          <Picker
            label={tk("pkTeams")}
            options={teams}
            name={(team) => team.name}
            chosen={(team) => products.teams.some((item) => item.id === team.id)}
            disabled={!canManage}
            onToggle={(team, on) =>
              onChange({ ...products, teams: on ? [...products.teams, team] : products.teams.filter((item) => item.id !== team.id) })
            }
          />
        </div>
      )}
      {enabled && targets.length > 0 && (
        <>
          <h3>{tk("pkStatus")}</h3>
          <ul className="teammate-issues pk-status">
            {targets.map((target) => {
              const run = runs[target.key];
              const status = run?.problem
                ? tk("pkProblem", { problem: run.problem })
                : run?.updatedAt && run.items
                  ? tk("pkUpdated", { date: date(run.updatedAt), count: run.items })
                  : run?.finishedAt
                    ? tk("pkChecked", { date: date(run.finishedAt) })
                    : tk("pkNever");
              return (
                <li key={target.key} className={run?.updatedAt && !run.problem ? "ok" : undefined}>
                  <code>{target.path}</code> · {status}
                  {wiki && run?.updatedAt && (
                    <>
                      {" "}
                      <a href={wikiPageLink(project, wiki, target.path)} target="_blank" rel="noreferrer">
                        {tk("pkOpen")} <IconExternal size={12} />
                      </a>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
