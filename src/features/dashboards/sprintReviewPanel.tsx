// Boards > Sprint review dashboard: pick the team and the widgets, and StrideAI builds the team's Sprint review dashboard
// (or opens the one it already has).
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { AdoProject, AdoTeam, listProjectTeams } from "../../platform/ado";
import { dashboardUrl } from "../../platform/ado/dashboards";
import { errorText } from "../../lib/errors";
import { FeatureSettings } from "../switchboard/features";
import { dashboardError } from "./addToDashboard";
import { buildSprintReview, partAvailable, partLabel, REVIEW_PARTS, ReviewPart } from "./sprintReview";
import { dt } from "./text";

function pageTeamId(): string {
  try {
    return SDK.getTeamContext().id;
  } catch {
    return "";
  }
}

export function SprintReviewPanel({
  project,
  features,
  userName,
  onClose,
}: {
  project: AdoProject;
  features: FeatureSettings;
  userName: string;
  onClose: () => void;
}): React.JSX.Element {
  const [teams, setTeams] = React.useState<AdoTeam[]>([]);
  const [teamId, setTeamId] = React.useState("");
  const [parts, setParts] = React.useState<ReviewPart[]>(() => REVIEW_PARTS.filter((part) => partAvailable(part, features)));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [done, setDone] = React.useState<{ message: string; url: string }>();
  const id = React.useId();

  React.useEffect(() => {
    let active = true;
    void listProjectTeams(project)
      .then((list) => {
        if (!active) return;
        setTeams(list);
        setTeamId(list.find((team) => team.id === pageTeamId())?.id || list[0]?.id || "");
      })
      .catch((reason: unknown) => active && setError(dt("loadFailed", { error: errorText(reason) })));
    return () => {
      active = false;
    };
  }, [project]);

  const toggle = (part: ReviewPart) =>
    setParts((current) =>
      current.includes(part)
        ? current.filter((item) => item !== part)
        : REVIEW_PARTS.filter((item) => item === part || current.includes(item)),
    );

  const build = async () => {
    const team = teams.find((item) => item.id === teamId);
    if (!team) return;
    setBusy(true);
    setError("");
    try {
      const result = await buildSprintReview(project, team, parts, userName);
      setDone({
        message: result.created ? dt("reviewDone", { team: team.name, count: result.added }) : dt("reviewExists", { team: team.name }),
        url: dashboardUrl(project, result.dashboardId),
      });
    } catch (reason) {
      setError(dashboardError(reason));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <section className="card review-panel" role="status">
        <p>{done.message}</p>
        <p>
          <a href={done.url} target="_top">
            {dt("open")}
          </a>{" "}
          <button type="button" className="link-button" onClick={onClose}>
            {dt("close")}
          </button>
        </p>
      </section>
    );
  }
  return (
    <section className="card review-panel" aria-label={dt("reviewButton")}>
      <h2>{dt("reviewButton")}</h2>
      <p className="hint">{dt("reviewHint")}</p>
      <div className="boards-bar">
        <label htmlFor={`${id}-team`}>{dt("team")}</label>
        <select id={`${id}-team`} className="input compact-input" value={teamId} onChange={(event) => setTeamId(event.target.value)}>
          {teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
      </div>
      <div className="review-parts">
        {REVIEW_PARTS.map((part) => {
          const available = partAvailable(part, features);
          return (
            <label className="check inline" key={part}>
              <input type="checkbox" disabled={!available} checked={available && parts.includes(part)} onChange={() => toggle(part)} />
              <span>
                {partLabel(part)}
                {!available && <small> · {dt("reviewOffNote")}</small>}
              </span>
            </label>
          );
        })}
      </div>
      <div className="boards-bar">
        <button
          type="button"
          className="btn btn-primary btn-small"
          disabled={busy || !teamId || !parts.length}
          onClick={() => void build()}
        >
          {busy ? dt("reviewBuilding") : dt("reviewBuild")}
        </button>
        <button type="button" className="link-button" onClick={onClose}>
          {dt("cancel")}
        </button>
      </div>
      {error && (
        <p className="pin-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export default SprintReviewPanel;
