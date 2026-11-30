// The Catch me up card: what changed on the item since the person last looked, newest first. Loaded in its own chunk
// the first time it shows.
import * as React from "react";
import { LinksContext } from "../../chat/cards";
import { Tile, VisualCard } from "../../chat/charts";
import { getLanguage } from "../../i18n";
import type { CatchUpResult } from "./loadCatchUp";
import { ct } from "./text";

const when = (value: string) =>
  value ? new Date(value).toLocaleString(getLanguage(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

function useAdoLinks() {
  const links = React.useContext(LinksContext);
  const base = links ? links.workItemUrl(1).replace(/_workitems\/edit\/1\/?$/, "") : "";
  return {
    item: (id: number) => links?.workItemUrl(id),
    pullRequest: (repository: string, id: number) =>
      base && repository ? `${base}_git/${encodeURIComponent(repository)}/pullrequest/${id}` : undefined,
    build: (id: number) => (base ? `${base}_build/results?buildId=${id}` : undefined),
  };
}

const RESULTS = ["succeeded", "partiallySucceeded", "failed", "canceled"] as const;
const buildResult = (result: string) => ((RESULTS as readonly string[]).includes(result) ? ct(result as (typeof RESULTS)[number]) : result);

function Out({ href, children }: { href?: string; children: React.ReactNode }): React.JSX.Element {
  return href ? (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <>{children}</>
  );
}

export function catchUpCsv(data: CatchUpResult): (string | number | undefined)[][] {
  return [
    [ct("changes"), ct("field"), ct("was"), ct("now"), ct("by"), ct("when")],
    ...data.fields.map((change) => [ct("fields"), change.name, change.from, change.to, change.by.join(", "), change.at]),
    ...data.links.map((link) => [
      ct("links"),
      ct(link.kind),
      link.added ? "" : String(link.target ?? link.name ?? ""),
      link.added ? String(link.target ?? link.name ?? "") : "",
      link.by,
      link.at,
    ]),
    ...data.comments.map((comment) => [ct("comments"), "", "", comment.text, comment.by, comment.at]),
    ...data.pullRequests.map((pr) => [ct("pullRequests"), `${pr.id} ${pr.title}`, "", ct(pr.event), "", pr.at]),
    ...data.builds.map((build) => [ct("builds"), `${build.pipeline} ${build.number}`, "", buildResult(build.result), "", build.at]),
    ...data.children.map((child) => [ct("below"), `#${child.id} ${child.title}`, "", child.state, child.by, child.at]),
  ];
}

export function CatchUpCard({ data }: { data: CatchUpResult }): React.JSX.Element {
  const links = useAdoLinks();
  const date = when(data.since);
  const hint = data.from === "visit" ? ct("sinceVisit", { date }) : data.from === "asked" ? ct("sinceAsked", { date }) : ct("sinceWeek");
  return (
    <VisualCard title={ct("title", { id: data.id })} hint={hint} how={ct("how")} csv={() => catchUpCsv(data)} image={false}>
      {!data.total ? (
        <p className="hint">{ct("nothing")}</p>
      ) : (
        <div className="catchup">
          <div className="tiles compact">
            <Tile label={ct("changes")} value={String(data.total)} />
            {data.people.length > 0 && (
              <Tile label={ct("people")} value={String(data.people.length)} detail={data.people.slice(0, 3).join(", ")} />
            )}
          </div>
          {data.fields.length > 0 && (
            <>
              <h4>{ct("fields")}</h4>
              <table className="tex-table catchup-table">
                <thead>
                  <tr>
                    <th>{ct("field")}</th>
                    <th>{ct("was")}</th>
                    <th>{ct("now")}</th>
                    <th>{ct("by")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.fields.map((change) => (
                    <tr key={change.field}>
                      <td>{change.name}</td>
                      <td className="tex-muted">{change.from || ct("empty")}</td>
                      <td>{change.to || <span className="tex-muted">{ct("empty")}</span>}</td>
                      <td className="tex-muted">
                        {change.by.join(", ")}
                        <br />
                        <small>{when(change.at)}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {data.comments.length > 0 && (
            <>
              <h4>{ct("comments")}</h4>
              <ul className="catchup-list">
                {data.comments.map((comment, index) => (
                  <li key={`${comment.at}-${index}`}>
                    <small className="tex-muted">
                      {comment.by} · {when(comment.at)}
                    </small>
                    <p>{comment.text}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          {data.pullRequests.length > 0 && (
            <>
              <h4>{ct("pullRequests")}</h4>
              <ul className="catchup-list">
                {data.pullRequests.map((pr) => (
                  <li key={`pr-${pr.id}`}>
                    <strong>{ct(pr.event)}</strong>{" "}
                    <Out href={links.pullRequest(pr.repository, pr.id)}>
                      !{pr.id} {pr.title}
                    </Out>{" "}
                    <small className="tex-muted">
                      {pr.repository} · {when(pr.at)}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          )}
          {data.builds.length > 0 && (
            <>
              <h4>{ct("builds")}</h4>
              <ul className="catchup-list">
                {data.builds.map((build) => (
                  <li key={`build-${build.id}`}>
                    <strong>{buildResult(build.result)}</strong>{" "}
                    <Out href={links.build(build.id)}>
                      {build.pipeline} {build.number}
                    </Out>{" "}
                    <small className="tex-muted">{when(build.at)}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
          {data.links.length > 0 && (
            <>
              <h4>{ct("links")}</h4>
              <ul className="catchup-list">
                {data.links.map((link, index) => (
                  <li key={`${link.at}-${index}`}>
                    <strong>{link.added ? ct("added") : ct("removed")}</strong> {ct(link.kind)}{" "}
                    {link.target && ["child", "parent", "test", "tests", "related"].includes(link.kind) ? (
                      <Out href={links.item(link.target)}>#{link.target}</Out>
                    ) : link.target && link.kind === "build" ? (
                      <Out href={links.build(link.target)}>{link.target}</Out>
                    ) : (
                      (link.target ?? link.name ?? "")
                    )}{" "}
                    <small className="tex-muted">
                      {link.by} · {when(link.at)}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          )}
          {data.children.length > 0 && (
            <>
              <h4>{ct("below")}</h4>
              <table className="tex-table catchup-table">
                <tbody>
                  {data.children.map((child) => (
                    <tr key={child.id}>
                      <td>
                        <Out href={links.item(child.id)}>
                          {child.type} #{child.id}
                        </Out>{" "}
                        {child.title}
                      </td>
                      <td>{child.state}</td>
                      <td className="tex-muted">
                        {child.by}
                        <br />
                        <small>{when(child.at)}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </VisualCard>
  );
}
