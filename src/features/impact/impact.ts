// Change Impact: everything a change to a work item touches, found by walking its links, with the risks that follow.

export const RELATION_KINDS = [
  "parent",
  "child",
  "related",
  "predecessor",
  "successor",
  "tests",
  "testedBy",
  "duplicate",
  "pullRequest",
  "commit",
  "branch",
  "build",
  "other",
] as const;
export type RelationKind = (typeof RELATION_KINDS)[number];

const REL_MAP: Record<string, RelationKind> = {
  "System.LinkTypes.Hierarchy-Reverse": "parent",
  "System.LinkTypes.Hierarchy-Forward": "child",
  "System.LinkTypes.Related": "related",
  "System.LinkTypes.Dependency-Reverse": "predecessor",
  "System.LinkTypes.Dependency-Forward": "successor",
  "Microsoft.VSTS.Common.TestedBy-Forward": "testedBy",
  "Microsoft.VSTS.Common.TestedBy-Reverse": "tests",
  "System.LinkTypes.Duplicate-Forward": "duplicate",
  "System.LinkTypes.Duplicate-Reverse": "duplicate",
};

export interface Link {
  rel: string;
  url: string;
  attributes?: Record<string, unknown>;
}

export interface ArtifactRef {
  kind: "pullRequest" | "commit" | "branch" | "build";
  id: string;
  label: string;
  url: string;
}

/**
 * The page of an artifact link in Azure DevOps, or "" when the link has none we know. Artifact links are stored as
 * vstfs:/// addresses, which no browser opens and which read as noise in an answer.
 */
export function artifactWebUrl(collectionUrl: string, projectName: string, link: string): string {
  let decoded = link;
  try {
    decoded = decodeURIComponent(link);
  } catch {
    // A link that isn't valid percent-encoding is matched as it is.
  }
  const base = collectionUrl.replace(/\/?$/, "/");
  const part = encodeURIComponent;
  const pr = /^vstfs:\/\/\/Git\/PullRequestId\/([^/]+)\/([^/]+)\/(\d+)$/i.exec(decoded);
  if (pr) return `${base}${part(pr[1])}/_git/${part(pr[2])}/pullrequest/${pr[3]}`;
  const commit = /^vstfs:\/\/\/Git\/Commit\/([^/]+)\/([^/]+)\/([0-9a-f]+)$/i.exec(decoded);
  if (commit) return `${base}${part(commit[1])}/_git/${part(commit[2])}/commit/${commit[3]}`;
  const branch = /^vstfs:\/\/\/Git\/Ref\/([^/]+)\/([^/]+)\/GB(.+)$/i.exec(decoded);
  if (branch) return `${base}${part(branch[1])}/_git/${part(branch[2])}?version=GB${part(branch[3])}`;
  const build = /^vstfs:\/\/\/Build\/Build\/(\d+)$/i.exec(decoded);
  if (build) return `${base}${part(projectName)}/_build/results?buildId=${build[1]}`;
  return /^https?:\/\//i.test(link) ? link : "";
}

/** Classifies one relation: a work item id with its kind, or an artifact (pull request, commit, branch, build). */
export function classifyLink(link: Link): { kind: RelationKind; id?: number; artifact?: ArtifactRef } | undefined {
  const mapped = REL_MAP[link.rel];
  if (mapped) {
    const id = Number(link.url.split("/").pop());
    return Number.isSafeInteger(id) && id > 0 ? { kind: mapped, id } : undefined;
  }
  if (link.rel === "ArtifactLink") {
    const decoded = decodeURIComponent(link.url);
    const name = String(link.attributes?.name || "");
    // vstfs:///Git/PullRequestId/<project>/<repository>/<id>
    const pr = /vstfs:\/\/\/Git\/PullRequestId\/(?:[^/]+\/){2}(\d+)/.exec(decoded);
    if (pr || /pull request/i.test(name))
      return {
        kind: "pullRequest",
        artifact: { kind: "pullRequest", id: pr?.[1] || name, label: pr ? `PR !${pr[1]}` : name || "Pull request", url: link.url },
      };
    const commit = /vstfs:\/\/\/Git\/Commit\/([^/]+)\/([^/]+)\/([0-9a-f]+)/i.exec(decoded);
    if (commit || /commit/i.test(name))
      return {
        kind: "commit",
        artifact: {
          kind: "commit",
          id: commit?.[3]?.slice(0, 8) || name,
          label: name || `Commit ${commit?.[3]?.slice(0, 8)}`,
          url: link.url,
        },
      };
    if (/vstfs:\/\/\/Git\/Ref\//.test(decoded) || /branch/i.test(name))
      return { kind: "branch", artifact: { kind: "branch", id: name, label: name || "Branch", url: link.url } };
    if (/vstfs:\/\/\/Build\/Build\//.test(decoded) || /build/i.test(name))
      return { kind: "build", artifact: { kind: "build", id: decoded.split("/").pop() || "", label: name || "Build", url: link.url } };
    return { kind: "other", artifact: { kind: "build", id: name, label: name || "Artifact", url: link.url } };
  }
  return undefined;
}

export interface ImpactedItem {
  id: number;
  title: string;
  type: string;
  state: string;
  stateCategory?: string;
  assignedTo?: string;
  area?: string;
  iteration?: string;
  /** How the item is linked to the changed one(s); the first path found. */
  via: RelationKind;
  /** Link distance from the changed item: 1 direct, 2 through one other item. */
  distance: number;
  url: string;
  /** The item it was reached through, for items two steps away. */
  from?: number;
  /** How hard a change hits it, 1 to 5, worked out by impactLevel. */
  level?: number;
}

/** How strongly each kind of link carries a change: work that depends on the item first, loose references last. */
const LINK_WEIGHT: Record<RelationKind, number> = {
  successor: 5,
  child: 4,
  testedBy: 4,
  predecessor: 3,
  tests: 3,
  pullRequest: 3,
  related: 2,
  parent: 2,
  duplicate: 2,
  commit: 2,
  branch: 2,
  build: 2,
  other: 1,
};

/** Impact 1 (barely touched) to 5 (breaks or must change): the link's weight, less for a second step, more for work in progress, less for finished work. */
export function impactLevel(item: Pick<ImpactedItem, "via" | "distance" | "stateCategory">): number {
  const category = (item.stateCategory || "").toLowerCase();
  let level = LINK_WEIGHT[item.via] ?? 2;
  if (item.distance > 1) level -= 1;
  if (category === "inprogress" || category === "resolved") level += 1;
  if (category === "completed" || category === "removed") level -= 2;
  return Math.max(1, Math.min(5, level));
}

export interface ImpactRisk {
  level: "high" | "medium" | "low";
  text: string;
  ids: number[];
}

export interface ImpactReport {
  roots: { id: number; title: string; type: string; state: string; area?: string; iteration?: string; url: string }[];
  items: ImpactedItem[];
  artifacts: ArtifactRef[];
  byKind: Partial<Record<RelationKind, number>>;
  risks: ImpactRisk[];
}

const ACTIVE = new Set(["inprogress", "resolved"]);

/** Risks that follow from what the change touches, computed from the crawled items. */
export function assessRisks(roots: ImpactReport["roots"], items: ImpactedItem[], artifacts: ArtifactRef[]): ImpactRisk[] {
  const risks: ImpactRisk[] = [];
  const by = (predicate: (item: ImpactedItem) => boolean) => items.filter(predicate).map((item) => item.id);
  const inProgress = by((item) => ACTIVE.has((item.stateCategory || "").toLowerCase()) && item.via !== "parent");
  if (inProgress.length)
    risks.push({
      level: "high",
      text: `${inProgress.length} linked ${inProgress.length === 1 ? "item is" : "items are"} in progress and may build on the current behaviour.`,
      ids: inProgress,
    });
  const successors = by((item) => item.via === "successor");
  if (successors.length)
    risks.push({
      level: "high",
      text: `${successors.length} ${successors.length === 1 ? "item depends" : "items depend"} on this one (successor links).`,
      ids: successors,
    });
  const tests = by((item) => item.via === "testedBy");
  risks.push(
    tests.length
      ? {
          level: "medium",
          text: `${tests.length} test ${tests.length === 1 ? "case covers" : "cases cover"} this; they need a re-run after the change.`,
          ids: tests,
        }
      : { level: "medium", text: "No test cases are linked; the change has no safety net in the test plan.", ids: [] },
  );
  const rootAreas = new Set(roots.map((root) => root.area).filter(Boolean));
  const otherAreas = by((item) => !!item.area && !rootAreas.has(item.area));
  if (otherAreas.length)
    risks.push({
      level: "medium",
      text: `${otherAreas.length} linked ${otherAreas.length === 1 ? "item belongs" : "items belong"} to another area path, so another team is affected.`,
      ids: otherAreas,
    });
  const rootIterations = new Set(roots.map((root) => root.iteration).filter(Boolean));
  const otherSprints = by(
    (item) =>
      !!item.iteration && !rootIterations.has(item.iteration) && item.via !== "parent" && !/^(closed|done|removed)$/i.test(item.state),
  );
  if (otherSprints.length)
    risks.push({
      level: "low",
      text: `${otherSprints.length} linked ${otherSprints.length === 1 ? "item is" : "items are"} planned in another sprint.`,
      ids: otherSprints,
    });
  const openPrs = artifacts.filter((artifact) => artifact.kind === "pullRequest");
  if (openPrs.length)
    risks.push({
      level: "medium",
      text: `${openPrs.length} pull ${openPrs.length === 1 ? "request is" : "requests are"} linked; check whether ${openPrs.length === 1 ? "it is" : "they are"} merged before changing the scope.`,
      ids: [],
    });
  const duplicates = by((item) => item.via === "duplicate");
  if (duplicates.length)
    risks.push({
      level: "low",
      text: `${duplicates.length} duplicate ${duplicates.length === 1 ? "item" : "items"} linked; keep them in sync or close them.`,
      ids: duplicates,
    });
  const children = by((item) => item.via === "child");
  if (children.length >= 8)
    risks.push({ level: "medium", text: `${children.length} child items: a change in scope touches a large breakdown.`, ids: children });
  return risks.sort((a, b) => ["high", "medium", "low"].indexOf(a.level) - ["high", "medium", "low"].indexOf(b.level));
}

export function countByKind(items: ImpactedItem[], artifacts: ArtifactRef[]): Partial<Record<RelationKind, number>> {
  const counts: Partial<Record<RelationKind, number>> = {};
  for (const item of items) counts[item.via] = (counts[item.via] || 0) + 1;
  for (const artifact of artifacts) counts[artifact.kind] = (counts[artifact.kind] || 0) + 1;
  return counts;
}
