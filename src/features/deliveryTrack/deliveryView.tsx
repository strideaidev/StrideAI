// The Delivery card: where an item's change went. One item shows its verdict line, then the pull requests, builds and
// environments with dates; a Feature or Epic shows a grid of its Stories and Bugs against the environments. Loaded in
// its own chunk the first time it shows.
import * as React from "react";
import { LinksContext } from "../../chat/cards";
import { VisualCard } from "../../chat/charts";
import { getLanguage } from "../../i18n";
import type { DeliveryResult } from "./loadDelivery";
import type { Reach, RunResult, VerdictPart } from "./delivered";
import { ct } from "./text";
import { CatchTextKey } from "./text.en";

type Item = DeliveryResult["items"][number];

const day = (value?: string) => (value ? new Date(value).toLocaleDateString(getLanguage(), { month: "short", day: "numeric" }) : "");
const when = (value?: string) =>
  value ? new Date(value).toLocaleString(getLanguage(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

const RESULT_TEXT: Record<RunResult, CatchTextKey> = {
  succeeded: "succeeded",
  failed: "failed",
  inProgress: "inProgress",
  notStarted: "notStarted",
  canceled: "canceled",
  skipped: "skipped",
};

export function verdictText(parts: readonly VerdictPart[]): string {
  return parts
    .map((part) => {
      switch (part.key) {
        case "nothingLinked":
          return ct("nothingLinked");
        case "inReview":
          return ct("inReview", { date: day(part.since) });
        case "abandoned":
          return ct("abandonedAll");
        case "merged":
          return ct("merged", { branch: part.branch, date: day(part.at) });
        case "notBuilt":
          return ct("notBuilt");
        case "built":
          return ct("built", { date: day(part.at) });
        case "buildFailed":
          return ct("buildFailed", { date: day(part.at) });
        case "inEnvironment":
          return ct("inEnvironment", { name: part.name, date: day(part.at) });
        case "failedIn":
          return ct("failedIn", { name: part.name });
        case "notYetIn":
          return ct("notYetIn", { name: part.name });
      }
    })
    .join(" · ");
}

function useAdoLinks() {
  const links = React.useContext(LinksContext);
  const base = links ? links.workItemUrl(1).replace(/_workitems\/edit\/1\/?$/, "") : "";
  return {
    item: (id: number) => links?.workItemUrl(id),
    pullRequest: (repository: string, id: number) =>
      base && repository ? `${base}_git/${encodeURIComponent(repository)}/pullrequest/${id}` : undefined,
    build: (id: number) => (base ? `${base}_build/results?buildId=${id}` : undefined),
    release: (id: number) => (base ? `${base}_releaseProgress?releaseId=${id}&_a=release-pipeline-progress` : undefined),
  };
}

function Out({ href, children }: { href?: string; children: React.ReactNode }): React.JSX.Element {
  return href ? (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <>{children}</>
  );
}

function ResultTag({ result }: { result: RunResult }): React.JSX.Element {
  return <span className={`dlv-result dlv-${result}`}>{ct(RESULT_TEXT[result])}</span>;
}

function ItemDetail({ item }: { item: Item }): React.JSX.Element {
  const links = useAdoLinks();
  return (
    <div className="dlv">
      <p className="dlv-verdict">
        <strong>{verdictText(item.verdict)}</strong>
      </p>
      <h4>{ct("environments")}</h4>
      {item.reach.length ? (
        <ol className="dlv-path">
          {item.reach.map((entry) => (
            <li key={entry.name} className={`dlv-step dlv-${entry.result}`} title={entry.source}>
              <strong>{entry.name}</strong>
              <ResultTag result={entry.result} />
              <small>{when(entry.at)}</small>
            </li>
          ))}
        </ol>
      ) : (
        <p className="hint">{ct("noEnvironments")}</p>
      )}
      {item.pullRequests.length > 0 && (
        <>
          <h4>{ct("pullRequests")}</h4>
          <ul className="catchup-list">
            {item.pullRequests.map((pr) => (
              <li key={pr.id}>
                <span
                  className={`dlv-result dlv-${pr.status === "completed" ? "succeeded" : pr.status === "abandoned" ? "canceled" : "inProgress"}`}
                >
                  {pr.status === "completed"
                    ? ct("prMerged")
                    : pr.status === "abandoned"
                      ? ct("abandoned")
                      : pr.draft
                        ? ct("draft")
                        : ct("prOpen")}
                </span>{" "}
                <Out href={links.pullRequest(pr.repository, pr.id)}>
                  !{pr.id} {pr.title}
                </Out>
                <br />
                <small className="tex-muted">
                  {pr.repository} · {pr.source} → {pr.target} · {when(pr.closed || pr.created)}
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
      {item.builds.length > 0 && (
        <>
          <h4>{ct("builds")}</h4>
          <ul className="catchup-list">
            {item.builds.map((build) => (
              <li key={build.id}>
                <ResultTag result={build.result} />{" "}
                <Out href={links.build(build.id)}>
                  {build.pipeline} {build.number}
                </Out>
                <br />
                <small className="tex-muted">
                  {build.branch} · {when(build.finished)}
                  {!build.linked && ` · ${ct("afterMerge", { branch: build.branch })}`}
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
      {item.releases.length > 0 && (
        <ul className="catchup-list">
          {item.releases.map((release) => (
            <li key={release.id}>
              <Out href={links.release(release.id)}>
                {release.pipeline} {release.name}
              </Out>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function cell(reach: readonly Reach[], name: string): Reach | undefined {
  return reach.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
}

function prState(item: Item): string {
  if (item.pullRequests.some((pr) => pr.status === "completed")) return ct("prMerged");
  if (item.pullRequests.some((pr) => pr.status === "active")) return ct("prOpen");
  if (item.pullRequests.length) return ct("abandoned");
  return "–";
}

function Grid({ data }: { data: DeliveryResult }): React.JSX.Element {
  const links = useAdoLinks();
  return (
    <div className="dlv">
      <table className="tex-table dlv-grid">
        <thead>
          <tr>
            <th>{ct("item")}</th>
            <th>{ct("state")}</th>
            <th>{ct("pullRequest")}</th>
            {data.environments.map((name) => (
              <th key={name}>{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.items.map((item) => (
            <tr key={item.id}>
              <td>
                <Out href={links.item(item.id)}>
                  {item.type} #{item.id}
                </Out>{" "}
                {item.title}
                <br />
                <small className="tex-muted">{verdictText(item.verdict)}</small>
              </td>
              <td>{item.state}</td>
              <td>{prState(item)}</td>
              {data.environments.map((name) => {
                const entry = cell(item.reach, name);
                return (
                  <td key={name} className={entry ? `dlv-cell dlv-${entry.result}` : "dlv-cell"} title={entry?.source}>
                    {entry ? (entry.result === "succeeded" ? day(entry.at) : ct(RESULT_TEXT[entry.result])) : "–"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function deliveryCsv(data: DeliveryResult): (string | number | undefined)[][] {
  return [
    [ct("item"), ct("state"), ct("pullRequest"), ...data.environments, ct("reached")],
    ...data.items.map((item) => [
      `${item.type} #${item.id} ${item.title}`,
      item.state,
      prState(item),
      ...data.environments.map((name) => {
        const entry = cell(item.reach, name);
        return entry ? (entry.result === "succeeded" ? entry.at?.slice(0, 10) : ct(RESULT_TEXT[entry.result])) : "";
      }),
      verdictText(item.verdict),
    ]),
  ];
}

export function DeliveryCard({ data }: { data: DeliveryResult }): React.JSX.Element {
  const single = data.items.length === 1 && data.items[0].id === data.root.id;
  const notes = [data.truncated ? ct("truncated", { count: data.items.length }) : "", data.partial ? ct("partial") : ""].filter(Boolean);
  return (
    <VisualCard
      title={single ? ct("dlvItem", { id: data.root.id }) : ct("dlvBelow", { id: data.root.id })}
      hint={data.root.title}
      how={ct("howDelivery")}
      csv={() => deliveryCsv(data)}
      image={false}
    >
      {single ? <ItemDetail item={data.items[0]} /> : <Grid data={data} />}
      {notes.map((note) => (
        <p key={note} className="hint">
          {note}
        </p>
      ))}
    </VisualCard>
  );
}
