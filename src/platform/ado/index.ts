// The Azure DevOps REST API, one module per area. Everything else imports from here.
export type { AdoEnvironment, AdoProject, AdoTeam, WorkItem, WorkItemRelation } from "./core";
export { adoEnvironment, apiLevelLabel, collectionUrl, failedStatus, initializeAdo, supportsApiVersion, workItemUrl } from "./core";
export * from "./workItems";
export * from "./queries";
export * from "./projectSettings";
export * from "./pullRequests";
export * from "./builds";
export * from "./releases";
export * from "./testPlans";
export * from "./git";
export type { DateRange, IterationDates, IterationNode, TeamArea, TeamCapacity, TeamDefaults, TeamIteration, TeamMember } from "./teams";
export {
  addTeamIteration,
  createIterationNode,
  createTeamSprint,
  getIterationDates,
  getTeamAreas,
  getTeamCapacity,
  getTeamDaysOff,
  getTeamDefaults,
  invalidateTeamIterations,
  listIterationNodes,
  listMyTeams,
  listProjectTeams,
  listTeamIterations,
  listTeamMembers,
  teamAreaClause,
  validIterationName,
} from "./teams";
export * from "./wiki";
export * from "./analytics";
export * from "./people";
