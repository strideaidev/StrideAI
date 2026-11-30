// Reads where a work item's change went: its linked pull requests, the builds linked to it (or, when none is, the
// first run on the target branch after the merge), each build's deployment stages, and linked classic releases. For a
// Feature or Epic, the same for the Stories and Bugs below it. Only reads; no AI is involved.
import { AgentContext, requireId, stateCategories, ToolArgs } from "../../assistant/toolkit";
import { mapLimit } from "../../lib/async";
import {
  AdoProject,
  Build,
  getBugType,
  getBuild,
  getBuildTimeline,
  getPullRequest,
  getRelease,
  getWorkItem,
  getWorkItemsMany,
  getWorkItemsWithRelations,
  listBuilds,
  PullRequest,
  WorkItem,
} from "../../platform/ado";
import { descendantIds } from "../detailsBox/loadRollup";
import {
  BuildInfo,
  environmentColumns,
  isDeployStage,
  ItemDelivery,
  PrInfo,
  reachOf,
  Reach,
  releaseIdOf,
  ReleaseInfo,
  runResult,
  verdict,
  VerdictPart,
} from "./delivered";
import { artifactIds } from "./track";

export const MAX_DELIVERY_ITEMS = 40;
const MAX_PRS = 60;
const MAX_BUILDS = 40;
const MAX_RELEASES = 20;
const MAX_BRANCH_LOOKUPS = 10;

export interface DeliveryResult {
  root: { id: number; title: string; type: string };
  /** The item itself, or the Stories and Bugs below a Feature or Epic. */
  items: (ItemDelivery & { reach: Reach[]; verdict: VerdictPart[] })[];
  environments: string[];
  truncated?: number;
  /** Some pull requests, builds or releases couldn't be read with this person's access. */
  partial?: boolean;
  generated: string;
  summary: string;
}

const text = (value: unknown) => String(value ?? "");

function prInfo(pr: PullRequest): PrInfo {
  const status = pr.status === "completed" || pr.status === "abandoned" ? pr.status : "active";
  return {
    id: pr.pullRequestId,
    title: pr.title,
    repository: pr.repository?.name || "",
    source: pr.sourceRefName.replace(/^refs\/heads\//, ""),
    target: pr.targetRefName.replace(/^refs\/heads\//, ""),
    status,
    ...(pr.isDraft ? { draft: true } : {}),
    created: text(pr.creationDate),
    ...(pr.closedDate && status !== "active" ? { closed: text(pr.closedDate) } : {}),
  };
}

function buildInfo(build: Build, linked: boolean): Omit<BuildInfo, "stages"> {
  return {
    id: build.id,
    number: build.buildNumber,
    pipeline: build.definition?.name || "",
    branch: (build.sourceBranch || "").replace(/^refs\/heads\//, ""),
    result: runResult(build.result, build.status),
    ...(build.finishTime ? { finished: build.finishTime } : {}),
    linked,
  };
}

async function stagesOf(project: AdoProject, buildId: number) {
  const records = await getBuildTimeline(project, buildId).catch(() => []);
  return records
    .filter((record) => record.type === "Stage" && isDeployStage(record.name || record.identifier || ""))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((record) => ({
      name: record.name || record.identifier || "",
      result: runResult(record.result, record.state),
      ...(record.finishTime ? { at: record.finishTime } : {}),
    }));
}

export async function getDelivery(ctx: AgentContext, args: ToolArgs): Promise<DeliveryResult> {
  const project = ctx.project;
  const id = requireId(args.id ?? args.workItemId);
  const root = await getWorkItem(project, id);
  const rootType = text(root.fields["System.WorkItemType"]);

  // A Feature or Epic is delivered through the Stories and Bugs below it; anything else through itself.
  let items: WorkItem[] = [root];
  let truncated: number | undefined;
  if ((root.relations || []).some((relation) => relation.rel === "System.LinkTypes.Hierarchy-Forward")) {
    const [states, bugType, below] = await Promise.all([
      stateCategories(project),
      getBugType(project),
      descendantIds(project, id).catch(() => [] as number[]),
    ]);
    const wanted = new Set([...states.requirementTypes, ...(bugType ? [bugType] : [])].map((type) => type.toLowerCase()));
    const summaries = below.length
      ? await getWorkItemsMany(project, below, ["System.Id", "System.WorkItemType", "System.State"]).catch(() => [])
      : [];
    const delivering = summaries.filter((item) => wanted.has(text(item.fields["System.WorkItemType"]).toLowerCase()));
    if (delivering.length && !wanted.has(rootType.toLowerCase())) {
      truncated = delivering.length > MAX_DELIVERY_ITEMS ? delivering.length - MAX_DELIVERY_ITEMS : undefined;
      items = await getWorkItemsWithRelations(
        project,
        delivering.slice(0, MAX_DELIVERY_ITEMS).map((item) => item.id),
      );
    }
  }

  const links = new Map(items.map((item) => [item.id, artifactIds(item.relations)]));
  const releaseLinks = new Map(
    items.map((item) => [
      item.id,
      [
        ...new Set(
          (item.relations || [])
            .filter((relation) => relation.rel === "ArtifactLink")
            .map((relation) => releaseIdOf(relation.url))
            .filter((value): value is number => !!value),
        ),
      ],
    ]),
  );
  let partial = false;
  const missed = () => {
    partial = true;
    return undefined;
  };

  const prIds = [...new Set([...links.values()].flatMap((entry) => entry.pullRequests))].slice(0, MAX_PRS);
  const prs = new Map<number, PrInfo & { repositoryId: string }>();
  await mapLimit(prIds, 6, async (prId) => {
    const pr = await getPullRequest(project, prId).catch(missed);
    if (pr) prs.set(prId, { ...prInfo(pr), repositoryId: pr.repository?.id || "" });
  });

  const buildIds = [...new Set([...links.values()].flatMap((entry) => entry.builds))].slice(0, MAX_BUILDS);
  const builds = new Map<number, Omit<BuildInfo, "stages">>();
  await mapLimit(buildIds, 6, async (buildId) => {
    const build = await getBuild(project, buildId).catch(missed);
    if (build) builds.set(buildId, buildInfo(build, true));
  });

  // No build linked to a merged change: the first run on the target branch after the merge carries it.
  const found = new Map<string, Omit<BuildInfo, "stages"> | undefined>();
  const lookups: { key: string; repositoryId: string; branch: string; after: string }[] = [];
  for (const item of items) {
    if (links.get(item.id)!.builds.some((buildId) => builds.has(buildId))) continue;
    for (const prId of links.get(item.id)!.pullRequests) {
      const pr = prs.get(prId);
      if (pr?.status !== "completed" || !pr.closed || !pr.repositoryId) continue;
      const key = `${pr.repositoryId}|${pr.target}|${pr.closed}`;
      if (!found.has(key) && lookups.length < MAX_BRANCH_LOOKUPS) {
        found.set(key, undefined);
        lookups.push({ key, repositoryId: pr.repositoryId, branch: pr.target, after: pr.closed });
      }
    }
  }
  await mapLimit(lookups, 4, async (lookup) => {
    const runs = await listBuilds(project, {
      repositoryId: lookup.repositoryId,
      branch: lookup.branch,
      minTime: lookup.after,
      top: 50,
    }).catch(missed);
    const first = (runs || [])
      .filter((run) => (run.queueTime || run.startTime || "") >= lookup.after)
      .sort((a, b) => (a.queueTime || "").localeCompare(b.queueTime || ""))[0];
    if (first) found.set(lookup.key, buildInfo(first, false));
  });

  const allBuildIds = [...new Set([...builds.keys(), ...[...found.values()].filter(Boolean).map((build) => build!.id)])].slice(
    0,
    MAX_BUILDS,
  );
  const stages = new Map<number, BuildInfo["stages"]>();
  await mapLimit(allBuildIds, 6, async (buildId) => stages.set(buildId, await stagesOf(project, buildId)));

  const releaseIds = [...new Set([...releaseLinks.values()].flat())].slice(0, MAX_RELEASES);
  const releases = new Map<number, ReleaseInfo>();
  await mapLimit(releaseIds, 4, async (releaseId) => {
    const release = await getRelease(project, releaseId).catch(missed);
    if (!release) return;
    releases.set(releaseId, {
      id: release.id,
      name: release.name,
      pipeline: release.releaseDefinition?.name || "",
      environments: (release.environments || []).map((environment) => {
        const step = environment.deploySteps?.[environment.deploySteps.length - 1];
        const at = step?.lastModifiedOn || environment.modifiedOn;
        return { name: environment.name, result: runResult(environment.status), ...(at ? { at } : {}) };
      }),
    });
  });

  const delivered = items.map((item) => {
    const own = links.get(item.id)!;
    const pullRequests = own.pullRequests
      .map((prId) => prs.get(prId))
      .filter((pr): pr is PrInfo & { repositoryId: string } => !!pr)
      .map(({ repositoryId: _repositoryId, ...pr }) => pr);
    const linkedBuilds = own.builds.map((buildId) => builds.get(buildId)).filter((build): build is Omit<BuildInfo, "stages"> => !!build);
    const fallback = linkedBuilds.length
      ? []
      : [
          ...new Map(
            own.pullRequests
              .map((prId) => prs.get(prId))
              .map((pr) => (pr?.closed ? found.get(`${pr.repositoryId}|${pr.target}|${pr.closed}`) : undefined))
              .filter((build): build is Omit<BuildInfo, "stages"> => !!build)
              .map((build) => [build.id, build]),
          ).values(),
        ];
    const entry: ItemDelivery = {
      id: item.id,
      title: text(item.fields["System.Title"]),
      type: text(item.fields["System.WorkItemType"]),
      state: text(item.fields["System.State"]),
      pullRequests: pullRequests.sort((a, b) => a.created.localeCompare(b.created)),
      builds: [...linkedBuilds, ...fallback]
        .map((build) => ({ ...build, stages: stages.get(build.id) || [] }))
        .sort((a, b) => (a.finished || "9").localeCompare(b.finished || "9")),
      releases: (releaseLinks.get(item.id) || [])
        .map((releaseId) => releases.get(releaseId))
        .filter((release): release is ReleaseInfo => !!release),
    };
    return { ...entry, reach: reachOf(entry), verdict: verdict(entry) };
  });

  const environments = environmentColumns(delivered);
  const reached = (name: string) =>
    delivered.filter((item) => item.reach.some((entry) => entry.name.toLowerCase() === name.toLowerCase() && entry.result === "succeeded"))
      .length;
  const summary =
    delivered.length === 1
      ? `#${delivered[0].id}: ${describe(delivered[0].verdict)}`
      : `${delivered.length} items below #${id}. ${environments.map((name) => `${name}: ${reached(name)} of ${delivered.length} reached`).join("; ") || "No environment reached yet"}. Merged: ${delivered.filter((item) => item.pullRequests.some((pr) => pr.status === "completed")).length}, in review: ${delivered.filter((item) => item.pullRequests.some((pr) => pr.status === "active")).length}.`;
  return {
    root: { id: root.id, title: text(root.fields["System.Title"]), type: rootType },
    items: delivered,
    environments,
    ...(truncated ? { truncated } : {}),
    ...(partial ? { partial } : {}),
    generated: new Date().toISOString(),
    summary,
  };
}

/** The verdict in English for the model; the card words it in the person's language. */
export function describe(parts: readonly VerdictPart[]): string {
  return parts
    .map((part) => {
      switch (part.key) {
        case "nothingLinked":
          return "no pull request, build or release is linked yet";
        case "inReview":
          return `${part.count} pull request(s) in review since ${part.since.slice(0, 10)}`;
        case "abandoned":
          return "its pull requests were abandoned";
        case "merged":
          return `merged to ${part.branch} on ${part.at.slice(0, 10)}`;
        case "notBuilt":
          return "no build has run with it yet";
        case "built":
          return `built on ${part.at.slice(0, 10)}`;
        case "buildFailed":
          return `its build failed on ${part.at.slice(0, 10)}`;
        case "inEnvironment":
          return `in ${part.name} since ${part.at.slice(0, 10)}`;
        case "failedIn":
          return `deployment to ${part.name} failed${part.at ? ` on ${part.at.slice(0, 10)}` : ""}`;
        case "notYetIn":
          return `not yet in ${part.name}`;
      }
    })
    .join(", ");
}
