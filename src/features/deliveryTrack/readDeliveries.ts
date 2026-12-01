// Reads where work items' changes went: their linked pull requests, the builds linked to them (or, when none is, the
// run on the target branch after the merge that is proven to hold the merge commit), each build's deployment stages,
// and linked classic releases. Only reads; shared by the Delivery card and the delivery track in the box.
import { mapLimit } from "../../lib/async";
import {
  AdoProject,
  Build,
  buildUrl,
  getBuild,
  getBuildChanges,
  getBuildTimeline,
  getPullRequest,
  getRelease,
  listBuilds,
  PullRequest,
  pullRequestUrl,
  WorkItem,
} from "../../platform/ado";
import {
  BuildInfo,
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

const MAX_PRS = 60;
const MAX_BUILDS = 40;
const MAX_RELEASES = 20;
const MAX_BRANCH_LOOKUPS = 10;
/** Runs after a merge whose change lists are checked for the merge commit. */
const MAX_CHANGE_CHECKS = 3;

export const text = (value: unknown) => String(value ?? "");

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

/** A build's deployment stages, or undefined when its timeline can't be read. */
async function stagesOf(project: AdoProject, buildId: number): Promise<BuildInfo["stages"] | undefined> {
  const records = await getBuildTimeline(project, buildId).catch(() => undefined);
  if (!records) return undefined;
  return records
    .filter((record) => record.type === "Stage" && isDeployStage(record.name || record.identifier || ""))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((record) => ({
      name: record.name || record.identifier || "",
      result: runResult(record.result, record.state),
      ...(record.finishTime ? { at: record.finishTime } : {}),
    }));
}

export type DeliveredItem = ItemDelivery & {
  reach: Reach[];
  verdict: VerdictPart[];
  /** Every successful deployment (stage or release environment), not one per environment, oldest first. */
  deployments: { at?: string }[];
};

export interface ReadDeliveries {
  items: DeliveredItem[];
  /** Some pull requests, builds or releases couldn't be read with this person's access. */
  partial: boolean;
  /** The items with a linked pull request, build, deployment stages or release that couldn't be read, or whose run
   * after the merge couldn't be looked for. */
  unread: Set<number>;
}

/**
 * Where each item's change went: its linked pull requests, its linked builds (or, when none is, the first run on the
 * target branch after the merge that is proven to carry the merge commit), their deployment stages, and linked classic
 * releases. Shared by the Delivery card and the delivery track, so the two never disagree.
 */
export async function readDeliveries(project: AdoProject, items: readonly WorkItem[]): Promise<ReadDeliveries> {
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
  const prs = new Map<number, PrInfo & { repositoryId: string; mergeCommit?: string }>();
  await mapLimit(prIds, 6, async (prId) => {
    const pr = await getPullRequest(project, prId).catch(missed);
    if (pr)
      prs.set(prId, {
        ...prInfo(pr),
        url: pullRequestUrl(project, pr),
        repositoryId: pr.repository?.id || "",
        ...(pr.lastMergeCommit?.commitId ? { mergeCommit: pr.lastMergeCommit.commitId } : {}),
      });
  });

  const buildIds = [...new Set([...links.values()].flatMap((entry) => entry.builds))].slice(0, MAX_BUILDS);
  const builds = new Map<number, Omit<BuildInfo, "stages">>();
  await mapLimit(buildIds, 6, async (buildId) => {
    const build = await getBuild(project, buildId).catch(missed);
    if (build) builds.set(buildId, { ...buildInfo(build, true), url: buildUrl(project, build) });
  });

  // No build linked to a merged change: a run on the target branch after the merge carries it, but only when the run
  // is proven to hold the merge commit (it ran on it, or lists it among its changes). Otherwise nothing is assumed.
  const found = new Map<string, Omit<BuildInfo, "stages"> | undefined>();
  /** Lookups that couldn't be done: listing the runs failed, or a change list couldn't be read before a carrier. */
  const failed = new Set<string>();
  const lookups: { key: string; repositoryId: string; branch: string; after: string; commit: string }[] = [];
  for (const item of items) {
    if (links.get(item.id)!.builds.some((buildId) => builds.has(buildId))) continue;
    for (const prId of links.get(item.id)!.pullRequests) {
      const pr = prs.get(prId);
      if (pr?.status !== "completed" || !pr.closed || !pr.repositoryId || !pr.mergeCommit) continue;
      const key = `${pr.repositoryId}|${pr.target}|${pr.closed}`;
      if (!found.has(key) && lookups.length < MAX_BRANCH_LOOKUPS) {
        found.set(key, undefined);
        lookups.push({ key, repositoryId: pr.repositoryId, branch: pr.target, after: pr.closed, commit: pr.mergeCommit });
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
    if (!runs) {
      failed.add(lookup.key);
      return;
    }
    const after = runs
      .filter((run) => (run.queueTime || run.startTime || "") >= lookup.after)
      .sort((a, b) => (a.queueTime || "").localeCompare(b.queueTime || ""));
    const commit = lookup.commit.toLowerCase();
    let carrier = after.find((run) => (run.sourceVersion || "").toLowerCase() === commit);
    for (const run of after.slice(0, MAX_CHANGE_CHECKS)) {
      if (carrier) break;
      const changes = await getBuildChanges(project, run.id).catch(missed);
      if (!changes) failed.add(lookup.key);
      else if (changes.some((id) => id.toLowerCase() === commit)) carrier = run;
    }
    if (carrier) {
      failed.delete(lookup.key);
      found.set(lookup.key, { ...buildInfo(carrier, false), url: buildUrl(project, carrier) });
    }
  });

  const allBuildIds = [...new Set([...builds.keys(), ...[...found.values()].filter(Boolean).map((build) => build!.id)])].slice(
    0,
    MAX_BUILDS,
  );
  const stages = new Map<number, BuildInfo["stages"]>();
  await mapLimit(allBuildIds, 6, async (buildId) => {
    const read = await stagesOf(project, buildId);
    if (read) stages.set(buildId, read);
    else partial = true;
  });

  const releaseIds = [...new Set([...releaseLinks.values()].flat())].slice(0, MAX_RELEASES);
  const releases = new Map<number, ReleaseInfo>();
  await mapLimit(releaseIds, 4, async (releaseId) => {
    const release = await getRelease(project, releaseId).catch(missed);
    if (!release) return;
    releases.set(releaseId, {
      id: release.id,
      name: release.name,
      pipeline: release.releaseDefinition?.name || "",
      ...(release._links?.web?.href ? { url: release._links.web.href } : {}),
      environments: (release.environments || []).map((environment) => {
        const step = environment.deploySteps?.[environment.deploySteps.length - 1];
        const at = step?.lastModifiedOn || environment.modifiedOn;
        return { name: environment.name, result: runResult(environment.status), ...(at ? { at } : {}) };
      }),
    });
  });

  const unread = new Set<number>();
  const delivered = items.map((item) => {
    const own = links.get(item.id)!;
    const ownReleases = releaseLinks.get(item.id) || [];
    const lookupKeys = own.pullRequests
      .map((prId) => prs.get(prId))
      .map((pr) => (pr?.closed ? `${pr.repositoryId}|${pr.target}|${pr.closed}` : ""))
      .filter(Boolean);
    if (
      own.pullRequests.some((prId) => !prs.has(prId)) ||
      own.builds.some((buildId) => !builds.has(buildId)) ||
      ownReleases.some((releaseId) => !releases.has(releaseId))
    )
      unread.add(item.id);
    const pullRequests = own.pullRequests
      .map((prId) => prs.get(prId))
      .filter((pr): pr is PrInfo & { repositoryId: string } => !!pr)
      .map(
        ({ repositoryId: _repositoryId, mergeCommit: _mergeCommit, ...pr }: PrInfo & { repositoryId: string; mergeCommit?: string }) => pr,
      );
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
      releases: ownReleases.map((releaseId) => releases.get(releaseId)).filter((release): release is ReleaseInfo => !!release),
    };
    // Builds whose deployment stages couldn't be read, or a run after the merge that couldn't be looked for.
    if (entry.builds.some((build) => !stages.has(build.id)) || (!linkedBuilds.length && lookupKeys.some((key) => failed.has(key))))
      unread.add(item.id);
    const deployments = [...entry.builds.flatMap((build) => build.stages), ...entry.releases.flatMap((release) => release.environments)]
      .filter((run) => run.result === "succeeded")
      .map((run) => (run.at ? { at: run.at } : {}))
      .sort((a, b) => (a.at || "9").localeCompare(b.at || "9"));
    return { ...entry, reach: reachOf(entry), verdict: verdict(entry), deployments };
  });
  return { items: delivered, partial, unread };
}
