import * as React from "react";
import { IconPlus, IconTrash } from "../chat/icons";
import { formatTokens, limitStatus, PriceOf, teamTotals, UsageDocument } from "../features/usage/usage";
import { t } from "../i18n";
import { AdoProject, AdoTeam, listProjectTeams, listTeamMembers, TeamMember } from "../platform/ado";
import { meter, positiveNumber } from "./limitWidgets";
import { ExtraLimit, limitTeamFor, teamKey, TeamLimit, UsageLimit, UsageLimits, withExtra } from "./settingsStore";

interface TeamLimitsProps {
  project: AdoProject;
  limits: UsageLimits;
  /** Amounts approved for one month, which raise a team's limit in that month. */
  extraLimits: Record<string, ExtraLimit>;
  month: string;
  docs: UsageDocument[];
  priceOf: PriceOf;
  currency: string;
  money: (value: number | undefined) => string;
  limitText: (limit?: UsageLimit) => string;
  onChange: (patch: Partial<UsageLimits>) => void;
}

/** Monthly limits per team, and the one team that counts for people in several of them. */
export function TeamLimits({
  project,
  limits,
  extraLimits,
  month,
  docs,
  priceOf,
  currency,
  money,
  limitText,
  onChange,
}: TeamLimitsProps): React.JSX.Element {
  const [teams, setTeams] = React.useState<AdoTeam[]>();
  const [members, setMembers] = React.useState<Record<string, TeamMember[]>>({});
  const [newTeam, setNewTeam] = React.useState("");
  const [editing, setEditing] = React.useState<string>();
  const limitedIds = Object.keys(limits.teams);

  React.useEffect(() => {
    let active = true;
    listProjectTeams(project)
      .then((list) => {
        if (active) setTeams([...list].sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch(() => {
        if (active) setTeams([]);
      });
    return () => {
      active = false;
    };
  }, [project]);

  const limitedKey = limitedIds.join(",");
  const teamName = React.useEffectEvent((id: string) => limits.teams[id]?.name || "");
  React.useEffect(() => {
    let active = true;
    void Promise.all(
      (limitedKey ? limitedKey.split(",") : []).map(async (id): Promise<[string, TeamMember[]]> => [
        id,
        await listTeamMembers(project, { id, name: teamName(id) }).catch(() => []),
      ]),
    ).then((entries) => {
      if (active) setMembers(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [project, limitedKey]);

  const teamsOf = new Map<string, { name: string; teamIds: string[] }>();
  for (const id of limitedIds) {
    for (const member of members[id] || []) {
      const userId = member.identity?.id;
      if (!userId) continue;
      const entry = teamsOf.get(userId) || { name: member.identity?.displayName || userId, teamIds: [] };
      entry.teamIds.push(id);
      teamsOf.set(userId, entry);
    }
  }
  const inSeveral = [...teamsOf.entries()]
    .filter(([, entry]) => entry.teamIds.length > 1)
    .sort(([, a], [, b]) => a.name.localeCompare(b.name));
  const available = (teams || []).filter((team) => !limits.teams[team.id]);

  const setTeam = (id: string, patch: Partial<TeamLimit> | null) => {
    const next = { ...limits.teams };
    const teamOf = { ...limits.teamOf };
    if (patch === null) {
      delete next[id];
      for (const [userId, teamId] of Object.entries(teamOf)) if (teamId === id) delete teamOf[userId];
    } else next[id] = { ...next[id], ...patch };
    onChange({ teams: next, teamOf });
  };
  const add = () => {
    const team = available.find((item) => item.id === newTeam);
    if (!team) return;
    onChange({ teams: { ...limits.teams, [team.id]: { name: team.name } } });
    setNewTeam("");
    setEditing(team.id);
  };

  return (
    <div className="team-limits">
      <h3 className="subheading">{t("teamLimitsTitle")}</h3>
      <p className="hint">{t("teamLimitsHint")}</p>
      {limitedIds.length ? (
        <div className="usage-table-wrap">
          <table className="usage-table people-table">
            <thead>
              <tr>
                <th>{t("teamColumn")}</th>
                <th>{t("teamPeople")}</th>
                <th>{t("usageTokens")}</th>
                <th>{t("usageCost")}</th>
                <th>{t("usageLimit")}</th>
                <th>{t("usageUsed")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {limitedIds.map((id) => {
                const team = limits.teams[id];
                const totals = teamTotals(docs, id, priceOf);
                const extra = extraLimits[teamKey(id)]?.month === month ? extraLimits[teamKey(id)] : undefined;
                const status = limitStatus(totals, withExtra(team, extra, month));
                return (
                  <React.Fragment key={id}>
                    <tr className={status?.reached ? "over" : undefined}>
                      <td>{team.name}</td>
                      <td>{totals.people}</td>
                      <td>{formatTokens(totals.tokens)}</td>
                      <td>
                        {money(totals.cost)}
                        {totals.partialCost ? (
                          <span className="muted-inline" title={t("usagePartialCost")}>
                            {" "}
                            ~
                          </span>
                        ) : null}
                      </td>
                      <td>
                        {team.cost || team.tokens ? limitText(team) : t("limitNone")}
                        {extra && (team.cost || team.tokens) ? (
                          <span className="muted-inline"> · {t("limitExtraTag", { amount: limitText(extra) })}</span>
                        ) : null}
                      </td>
                      <td>{status ? meter(status.ratio) : "–"}</td>
                      <td>
                        <span className="row-buttons">
                          <button type="button" className="link-button" onClick={() => setEditing(editing === id ? undefined : id)}>
                            {editing === id ? t("limitDone") : t("limitChange")}
                          </button>
                          <button
                            type="button"
                            className="icon-button small"
                            aria-label={t("removeTeamLimit", { team: team.name })}
                            title={t("removeTeamLimit", { team: team.name })}
                            onClick={() => setTeam(id, null)}
                          >
                            <IconTrash size={14} />
                          </button>
                        </span>
                      </td>
                    </tr>
                    {editing === id && (
                      <tr className="limit-editor">
                        <td colSpan={7}>
                          <div className="limit-editor-fields">
                            <label>
                              {t("limitCostLabel", { currency })}
                              <input
                                className="input"
                                type="number"
                                min="0"
                                step="1"
                                inputMode="decimal"
                                value={team.cost ?? ""}
                                placeholder={t("limitNone")}
                                onChange={(event) => setTeam(id, { cost: positiveNumber(event.target.value) })}
                              />
                            </label>
                            <label>
                              {t("limitTokensLabel")}
                              <input
                                className="input"
                                type="number"
                                min="0"
                                step="100000"
                                inputMode="numeric"
                                value={team.tokens ?? ""}
                                placeholder={t("limitNone")}
                                onChange={(event) => setTeam(id, { tokens: positiveNumber(event.target.value) })}
                              />
                            </label>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="hint">{t("teamsNone")}</p>
      )}
      <div className="team-limit-add">
        <select
          className="input"
          value={newTeam}
          aria-label={t("chooseTeam")}
          disabled={!teams}
          onChange={(event) => setNewTeam(event.target.value)}
        >
          <option value="">{t("chooseTeam")}</option>
          {available.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
        <button type="button" className="btn" onClick={add} disabled={!newTeam}>
          <IconPlus size={14} />
          {t("addTeamLimit")}
        </button>
      </div>

      {inSeveral.length > 0 && (
        <>
          <h3 className="subheading">{t("multiTeamTitle")}</h3>
          <p className="hint">{t("multiTeamHint")}</p>
          <div className="usage-table-wrap">
            <table className="usage-table people-table">
              <thead>
                <tr>
                  <th>{t("usagePerson")}</th>
                  <th>{t("countsToward")}</th>
                </tr>
              </thead>
              <tbody>
                {inSeveral.map(([userId, entry]) => (
                  <tr key={userId}>
                    <td>{entry.name}</td>
                    <td>
                      <select
                        className="input counts-toward"
                        aria-label={t("countsToward")}
                        value={limitTeamFor(limits, userId, entry.teamIds) || ""}
                        onChange={(event) => onChange({ teamOf: { ...limits.teamOf, [userId]: event.target.value } })}
                      >
                        {entry.teamIds.map((id) => (
                          <option key={id} value={id}>
                            {limits.teams[id].name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
