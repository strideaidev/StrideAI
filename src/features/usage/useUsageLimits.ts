// The usage limit that applies to the signed-in person right now: their own, or their team's when that one is closer to running out.
import * as React from "react";
import { t } from "../../i18n";
import { AdoProject, listMyTeams } from "../../platform/ado";
import { AUTO_MODEL, limitFor, limitTeamFor, LoadedSettings, ModelOption, teamKey, withExtra } from "../../settings/settingsStore";
import { limitStatus, limitUsageText, loadUsage, monthKey, ownUsage, personTotals, priceLookup, teamTotals, UsageDocument } from "./usage";

export interface UsageLimitsInput {
  project?: AdoProject;
  userId: string;
  userName: string;
  settings: LoadedSettings;
  options: ModelOption[];
  choice: string;
  chosen?: ModelOption;
}

export function useUsageLimits({ project, userId, userName, settings, options, choice, chosen }: UsageLimitsInput) {
  const [myUsage, setMyUsage] = React.useState<UsageDocument>();
  const [myTeamIds, setMyTeamIds] = React.useState<string[]>([]);
  const [usageDocs, setUsageDocs] = React.useState<UsageDocument[]>([]);
  const usageReadAt = React.useRef(0);

  React.useEffect(() => {
    if (!project || !userId) return;
    void ownUsage(project.id, userId, userName)
      .then((doc) => setMyUsage({ ...doc }))
      .catch(() => undefined);
  }, [project, userId, userName]);

  const priceOf = React.useMemo(() => priceLookup(settings.shared), [settings.shared]);
  const limits = settings.shared.limits;
  const thisMonth = monthKey();
  // Amounts administrators approved for this month only raise the limits they belong to.
  const myLimit = withExtra(limitFor(limits, userId), settings.shared.extraLimits[userId], thisMonth);
  const myTotals = myUsage ? personTotals(myUsage, priceOf) : undefined;
  const myStatus = myTotals ? limitStatus(myTotals, myLimit) : undefined;
  const hasTeamLimits = Object.keys(limits.teams).length > 0;
  const teamId = limitTeamFor(limits, userId, myTeamIds);
  const team = teamId ? withExtra(limits.teams[teamId], settings.shared.extraLimits[teamKey(teamId)], thisMonth) : undefined;
  const myTeamTotals = teamId ? teamTotals(usageDocs, teamId, priceOf, myUsage && { ...myUsage, teamId }) : undefined;
  // "No limit" for a person also frees them from their team's limit; their usage still counts toward the team.
  const teamStatus = team && myTeamTotals && !limits.people[userId]?.exempt ? limitStatus(myTeamTotals, team) : undefined;
  // The limit closest to running out decides.
  const byTeam = !!teamStatus && (!myStatus || teamStatus.ratio > myStatus.ratio);
  const status = byTeam ? teamStatus : myStatus;
  // At the limit, either only Fast models answer or StrideAI stops until next month.
  const fastOnly = !!status?.reached && limits.action === "fast" && options.some((option) => option.tier === "fast" && option.ready);
  const limitStopped = !!status?.reached && !fastOnly;
  const allowedOptions = fastOnly ? options.filter((option) => option.tier === "fast") : options;
  const allowedChoice = fastOnly && chosen?.tier !== "fast" ? AUTO_MODEL : choice;
  const limitTotals = byTeam ? myTeamTotals : myTotals;
  const limitDetail = status && limitTotals ? limitUsageText(limitTotals, status.limit, settings.shared.currency, t("tokensWord")) : "";
  const teamName = team?.name || "";
  const limitMessage = !status
    ? ""
    : limitStopped
      ? t(byTeam ? "teamLimitReachedStop" : "limitReachedStop", { detail: limitDetail, team: teamName })
      : fastOnly
        ? t(byTeam ? "teamLimitReachedFast" : "limitReachedFast", { detail: limitDetail, team: teamName })
        : status.warning
          ? t(byTeam ? "teamLimitWarning" : "limitWarning", {
              percent: Math.floor(status.ratio * 100),
              detail: limitDetail,
              team: teamName,
            })
          : "";

  React.useEffect(() => {
    if (!project || !hasTeamLimits) return undefined;
    let active = true;
    listMyTeams(project)
      .then((teams) => {
        if (active) setMyTeamIds(teams.map((item) => item.id));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [project, hasTeamLimits]);

  // Team usage includes other people's answers, so it is read again at most once a minute.
  const readTeamUsage = React.useCallback(
    (force = false) => {
      if (!project || !teamId || (!force && Date.now() - usageReadAt.current < 60_000)) return;
      usageReadAt.current = Date.now();
      void loadUsage(project.id, monthKey())
        .then(setUsageDocs)
        .catch(() => undefined);
    },
    [project, teamId],
  );
  React.useEffect(() => readTeamUsage(true), [readTeamUsage]);

  return {
    limits,
    teamId,
    teamName,
    status,
    byTeam,
    fastOnly,
    limitStopped,
    limitDetail,
    limitMessage,
    allowedOptions,
    allowedChoice,
    setMyUsage,
    readTeamUsage,
  };
}
