// Which work item type plays each role in this project, read from its process rather than from type names: Agile has
// User Story, Scrum Product Backlog Item, CMMI Requirement, Basic Issue and no Feature level, and inherited processes add
// or rename levels. A role the project doesn't have is simply not used. Pure, so the tests and the tool share it.
import type { BacklogLevel } from "../../lib/backlogLevels";
import type { DesignItem, Role } from "./model";

export type RoleMap = Partial<Record<Role, string>>;

export type BugsBehavior = "asRequirements" | "asTasks" | "off" | undefined;

const TEST_CASE = "test case";

/**
 * Roles from the backlog levels (top first) and the project's enabled types. Feature is the lowest portfolio level and
 * Epic the one above it; with a single portfolio level (Basic) that level is Epic and there is no Feature role.
 */
export function roleMap(levels: BacklogLevel[], enabledTypes: string[], bugType?: string): RoleMap {
  const enabled = new Map(enabledTypes.map((type) => [type.toLowerCase(), type]));
  const pick = (types: string[] | undefined, skip?: string) =>
    (types || []).map((type) => enabled.get(type.toLowerCase())).find((type) => type && type.toLowerCase() !== skip?.toLowerCase());
  const portfolio = levels.filter((level) => level.kind === "portfolio").sort((a, b) => a.rank - b.rank);
  const requirement = levels.find((level) => level.kind === "requirement");
  const task = levels.find((level) => level.kind === "task");
  const roles: RoleMap = {};
  if (portfolio.length >= 2) {
    roles.feature = pick(portfolio[0].types);
    roles.epic = pick(portfolio[1].types);
  } else if (portfolio.length === 1) {
    roles.epic = pick(portfolio[0].types);
  }
  // The requirement level may list Bug when the team tracks bugs there; the story role is its first other type.
  roles.story = pick(requirement?.types, bugType) || pick(requirement?.types);
  roles.task = pick(task?.types, bugType) || pick(task?.types);
  roles.bug = bugType && enabled.get(bugType.toLowerCase());
  roles.testCase = enabled.get(TEST_CASE);
  for (const role of Object.keys(roles) as Role[]) if (!roles[role]) delete roles[role];
  return roles;
}

/** The roles an item of a role may sit under, nearest first. Test cases hang off what they test, not a parent. */
export function parentRoles(role: Role, roles: RoleMap, bugs: BugsBehavior): Role[] {
  const has = (candidate: Role) => !!roles[candidate];
  switch (role) {
    case "epic":
      return [];
    case "feature":
      return has("epic") ? ["epic"] : [];
    case "story":
      return (["feature", "epic"] as Role[]).filter(has);
    case "task":
      return (["story", "bug"] as Role[]).filter(has);
    case "bug":
      return bugs === "asTasks" ? (["story"] as Role[]).filter(has) : (["feature", "epic"] as Role[]).filter(has);
    case "testCase":
      return [];
  }
}

/** Whether `parent` may hold `child` here; a top-level item (no parent) is always allowed. */
export function validParent(child: DesignItem, parent: DesignItem | undefined, roles: RoleMap, bugs: BugsBehavior): boolean {
  if (!parent) return child.role !== "testCase" || !!child.testsRef;
  if (child.role === "testCase") return parent.role === "story" || parent.role === "bug";
  return parentRoles(child.role, roles, bugs).includes(parent.role);
}

/** One line for the model naming the hierarchy it designs for, in this project's own type names. */
export function describeRoles(roles: RoleMap): string {
  const chain = (["epic", "feature", "story", "task"] as Role[]).filter((role) => roles[role]).map((role) => `${roles[role]} (${role})`);
  const extra = [roles.bug ? `bugs are ${roles.bug}` : "", roles.testCase ? `test cases are ${roles.testCase}` : ""].filter(Boolean);
  return `Hierarchy in this project: ${chain.join(" > ")}${extra.length ? `; ${extra.join("; ")}` : ""}.`;
}
