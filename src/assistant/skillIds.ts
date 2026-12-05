// The built-in skill ids on their own, so pages that only read Features settings don't load every skill's guide.

export const PLAYBOOK_PREFIX = "playbook:";

export const SKILL_IDS = [
  "sprints",
  "estimation",
  "safe",
  "backlog",
  "charts",
  "documents",
  "queries",
  "tests",
  "pullrequests",
  "code",
  "pipelines",
  "wiki",
  "security",
  "screenshots",
  "intake",
  "visualize",
  "bulk",
  "discovery",
  "qa-quality",
  "qa-insights",
  "product-owner",
  "scrum-master",
  "manager",
  "rte",
  "pipeline-quality",
] as const;
export const BUILT_IN_SKILL_IDS: readonly string[] = SKILL_IDS;
export type BuiltInSkillId = (typeof SKILL_IDS)[number];
export type PlaybookSkillId = `${typeof PLAYBOOK_PREFIX}${string}`;
export type SkillId = BuiltInSkillId | PlaybookSkillId;
