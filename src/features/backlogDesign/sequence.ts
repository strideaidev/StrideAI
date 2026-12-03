// Delivery order: stories in an order that respects their dependencies, then placed into the team's coming sprints by
// its velocity, never before a story they depend on. A suggestion only: the designer shows it and the person decides
// whether to set sprints when creating. Pure, so the tests and the designer share it.
import type { DesignItem } from "./model";

export interface Sprint {
  path: string;
  name: string;
  start?: string;
  finish?: string;
}

/** Dependencies cleaned: only stories in the draft, no self links, and any link that would close a loop dropped. */
export function cleanDependencies(stories: DesignItem[]): void {
  const refs = new Set(stories.map((story) => story.ref));
  for (const story of stories) story.dependsOn = [...new Set(story.dependsOn.filter((ref) => refs.has(ref) && ref !== story.ref))];
  const byRef = new Map(stories.map((story) => [story.ref, story]));
  const reaches = (from: string, target: string, seen = new Set<string>()): boolean => {
    if (from === target) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (byRef.get(from)?.dependsOn || []).some((next) => reaches(next, target, seen));
  };
  for (const story of stories) story.dependsOn = story.dependsOn.filter((ref) => !reaches(ref, story.ref));
}

/** Stories in delivery order: dependencies first, otherwise the draft's order. */
export function deliveryOrder(stories: DesignItem[]): DesignItem[] {
  const byRef = new Map(stories.map((story) => [story.ref, story]));
  const out: DesignItem[] = [];
  const done = new Set<string>();
  const visit = (story: DesignItem, path: Set<string>) => {
    if (done.has(story.ref) || path.has(story.ref)) return;
    path.add(story.ref);
    for (const ref of story.dependsOn) {
      const before = byRef.get(ref);
      if (before) visit(before, path);
    }
    done.add(story.ref);
    out.push(story);
  };
  for (const story of stories) visit(story, new Set());
  return out;
}

/**
 * Suggested sprint per story: fill each coming sprint up to the velocity, in delivery order, never earlier than a
 * dependency's sprint. A story bigger than the velocity gets a sprint of its own. Stories past the last sprint get none.
 */
export function suggestSprints(stories: DesignItem[], sprints: Sprint[], velocity: number | undefined): Map<string, string> {
  const out = new Map<string, string>();
  if (!velocity || velocity <= 0 || !sprints.length) return out;
  const load = sprints.map(() => 0);
  const placed = new Map<string, number>();
  for (const story of deliveryOrder(stories)) {
    const points = story.points && story.points > 0 ? story.points : 1;
    let index = Math.max(0, ...story.dependsOn.map((ref) => (placed.has(ref) ? placed.get(ref)! + 1 : 0)));
    while (index < sprints.length && load[index] > 0 && load[index] + points > velocity) index++;
    if (index >= sprints.length) continue;
    load[index] += points;
    placed.set(story.ref, index);
    out.set(story.ref, sprints[index].path);
  }
  return out;
}

/** Coming sprints: the current one (when it has room) and the future ones, by start date. */
export function comingSprints(
  iterations: { path: string; name: string; attributes?: { startDate?: string; finishDate?: string; timeFrame?: string | number } }[],
  now = new Date(),
): Sprint[] {
  return iterations
    .filter((iteration) => {
      const frame = String(iteration.attributes?.timeFrame ?? "").toLowerCase();
      if (frame === "future" || frame === "2" || frame === "current" || frame === "1") return true;
      const finish = iteration.attributes?.finishDate ? new Date(iteration.attributes.finishDate) : undefined;
      return !!finish && finish.getTime() >= now.getTime();
    })
    .map((iteration) => ({
      path: iteration.path,
      name: iteration.name,
      ...(iteration.attributes?.startDate ? { start: iteration.attributes.startDate } : {}),
      ...(iteration.attributes?.finishDate ? { finish: iteration.attributes.finishDate } : {}),
    }))
    .sort((a, b) => (a.start || "9").localeCompare(b.start || "9"))
    .slice(0, 12);
}

/** Average of the completed points of past sprints, ignoring empty ones; undefined without history. */
export function averageVelocity(pointsPerSprint: number[]): number | undefined {
  const used = pointsPerSprint.filter((points) => points > 0);
  return used.length ? Math.round(used.reduce((sum, points) => sum + points, 0) / used.length) : undefined;
}
