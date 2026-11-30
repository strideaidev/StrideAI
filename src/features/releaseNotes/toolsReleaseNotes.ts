import { escapeWiqlString } from "../../platform/ado/core";
import { getTeamAreas, getWorkItemsMany, listBacklogLevels, queryIds, teamAreaClause } from "../../platform/ado";
import {
  findTeam,
  htmlToText,
  optionalString,
  resolveSprint,
  stateCategories,
  timeFrameName,
  ToolContext,
  ToolModule,
  wiqlList,
} from "../../assistant/toolkit";
import { t } from "../../i18n";
import { RELEASE_NOTES_TOOLS, WRITE_RELEASE_NOTES } from "../oneClick/definitions";
import { askJson, contentLanguageName } from "../oneClick/modelJson";
import { MAX_ITEMS, NoteItem, notesSystemPrompt, notesUserPrompt, parseNotes, SKIP_TAG } from "./releaseNotes";

const FIELDS = [
  "System.Title",
  "System.WorkItemType",
  "System.State",
  "System.Tags",
  "System.Parent",
  "System.Description",
  "Microsoft.VSTS.Common.AcceptanceCriteria",
];

export async function writeReleaseNotes(ctx: ToolContext, sprintName?: string, teamName?: string): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const team = await findTeam(project, teamName);
  const [{ sprint, iterations }, backlog, states, areas] = await Promise.all([
    resolveSprint(project, team, sprintName),
    listBacklogLevels(project).catch(() => []),
    stateCategories(project),
    getTeamAreas(project, team).catch(() => []),
  ]);
  if (!sprint)
    throw new Error(sprintName ? `Sprint '${sprintName}' was not found for ${team.name}.` : `${team.name} has no current sprint.`);
  const portfolio = backlog.filter((level) => level.kind === "portfolio").flatMap((level) => level.types);
  const requirement = backlog.find((level) => level.kind === "requirement")?.types.filter((type) => type.toLowerCase() !== "bug") || [];
  const kindOf = (type: string): NoteItem["kind"] =>
    type.toLowerCase() === "bug" ? "bug" : portfolio.some((name) => name.toLowerCase() === type.toLowerCase()) ? "feature" : "story";
  const types = [
    ...new Set([...portfolio, ...(requirement.length ? requirement : ["User Story", "Product Backlog Item", "Requirement"]), "Bug"]),
  ];
  const done = states.statesIn(["Completed"], types);
  const area = teamAreaClause(areas);
  const ids = done.length
    ? await queryIds(
        project,
        `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.IterationPath] UNDER '${escapeWiqlString(sprint.path)}' AND [System.WorkItemType] IN ${wiqlList(types)} AND [System.State] IN ${wiqlList(done)}${area ? ` AND ${area}` : ""} ORDER BY [System.Id]`,
        MAX_ITEMS * 2,
      )
    : [];
  const read = ids.length ? await getWorkItemsMany(project, ids, FIELDS) : [];
  const skipped = read.filter((item) => SKIP_TAG.test(String(item.fields["System.Tags"] || "")));
  const kept = read.filter((item) => !skipped.includes(item)).slice(0, MAX_ITEMS);
  const parentIds = [...new Set(kept.map((item) => Number(item.fields["System.Parent"])).filter((id) => id > 0))];
  const parents = new Map(
    (parentIds.length ? await getWorkItemsMany(project, parentIds, ["System.Title"]).catch(() => []) : []).map((item) => [
      item.id,
      String(item.fields["System.Title"] || ""),
    ]),
  );
  const items: NoteItem[] = kept.map((item) => {
    const type = String(item.fields["System.WorkItemType"] || "");
    const kind = kindOf(type);
    const title = String(item.fields["System.Title"] || "");
    return {
      id: item.id,
      type,
      title,
      kind,
      description: htmlToText(item.fields["System.Description"], 2000),
      criteria: htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 1200),
      group: kind === "feature" ? title : parents.get(Number(item.fields["System.Parent"])) || "",
    };
  });
  // Features first, then stories, then bugs, so the groups read in that order.
  const order = { feature: 0, story: 1, bug: 2 };
  items.sort((a, b) => order[a.kind] - order[b.kind]);
  const sprints = iterations
    .filter(
      (iteration) =>
        ["past", "current"].includes(String(timeFrameName(iteration.attributes?.timeFrame) ?? "").toLowerCase()) ||
        iteration.path === sprint.path,
    )
    .slice(-8)
    .map((iteration) => ({ name: iteration.name, path: iteration.path }));
  const base = {
    team: team.name,
    sprint: { name: sprint.name, path: sprint.path },
    sprints,
    skipped: skipped.map((item) => ({ id: item.id, title: String(item.fields["System.Title"] || "") })),
  };
  if (!items.length)
    return { ...base, items: [], intro: "", highlights: [], entries: [], calls: 0, brief: t("notesNothing", { sprint: sprint.name }) };
  const { value: notes, calls } = await askJson(
    ctx,
    notesSystemPrompt(contentLanguageName(ctx), project.name),
    notesUserPrompt(sprint.name, items),
    (raw) => parseNotes(raw, items),
  );
  return {
    ...base,
    items: items.map(({ id, type, title, kind, group }) => ({ id, type, title, kind, group })),
    ...notes,
    calls,
    brief: notes.highlights[0] || notes.intro || t("notesReady", { count: items.length }),
    next: "The release notes are shown as a card where the person picks the entries, copies them or saves them to the wiki. In text, say in one sentence what the release brings; don't repeat the notes.",
  };
}

export const releaseNotesTools: ToolModule = {
  tools: RELEASE_NOTES_TOOLS,
  label: (name, args) => (name === WRITE_RELEASE_NOTES ? t("toolReleaseNotes", { sprint: String(args.sprint ?? "") }) : undefined),
  async run(ctx, name, args) {
    if (name !== WRITE_RELEASE_NOTES) return undefined;
    return writeReleaseNotes(ctx, optionalString(args.sprint), optionalString(args.team));
  },
};
