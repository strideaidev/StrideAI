// One small read per permission area, for Check setup: it shows an administrator which of StrideAI's permissions work
// for this person in this organization, and why one doesn't. Every probe only reads.
import * as SDK from "azure-devops-extension-sdk";
import { AdoProject, AdoTeam, adoEnvironment, collectionUrl, fetchOk, request } from "./core";
import { analyticsRoot } from "./analytics";
import { identityRoot } from "./people";
import { listTeamDashboards } from "./dashboards";
import { listBuildDefinitions } from "./builds";
import { listReleases } from "./releases";
import { listTestPlans } from "./testPlans";
import { listWikis } from "./wiki";

export interface AccessArea {
  /** The permission as admins approve it, such as "Analytics (read)". */
  area: string;
  scope: string;
  probe: (project: AdoProject, team: AdoTeam | undefined) => Promise<void>;
  /** Only on Azure DevOps Services. */
  servicesOnly?: boolean;
  /** StrideAI has a slower way without it, so a refusal is a warning, not a fault. */
  fallback?: boolean;
}

export const ACCESS_AREAS: readonly AccessArea[] = [
  { area: "Build (read and execute)", scope: "vso.build_execute", probe: async (project) => void (await listBuildDefinitions(project, 1)) },
  {
    area: "Release (read, write, execute and manage)",
    scope: "vso.release_manage",
    probe: async (project) => void (await listReleases(project, undefined, 1)),
  },
  {
    area: "Test management (read and write)",
    scope: "vso.test_write",
    probe: async (project) => void (await listTestPlans(project, true)),
  },
  { area: "Wiki (read and write)", scope: "vso.wiki_write", probe: async (project) => void (await listWikis(project)) },
  {
    area: "Analytics (read)",
    scope: "vso.analytics",
    fallback: true,
    probe: async (project) => void (await fetchOk(`${analyticsRoot(project)}WorkItems?$top=1&$select=WorkItemId`)),
  },
  {
    area: "Graph (read)",
    scope: "vso.graph",
    servicesOnly: true,
    fallback: true,
    probe: async (project) =>
      void (await request(
        `${identityRoot(project)}_apis/graph/descriptors/${encodeURIComponent(SDK.getUser().id)}?api-version=7.1-preview.1`,
      )),
  },
  {
    area: "Identity (read)",
    scope: "vso.identity",
    probe: async (project) =>
      void (await request(`${identityRoot(project)}_apis/identities?identityIds=${encodeURIComponent(SDK.getUser().id)}&api-version=7.0`)),
  },
  {
    area: "Team dashboards (manage)",
    scope: "vso.dashboards_manage",
    probe: async (project, team) => {
      if (team) await listTeamDashboards(project, team);
    },
  },
  {
    area: "Notifications (write)",
    scope: "vso.notification_write",
    probe: async (project) => void (await request(`${collectionUrl(project)}_apis/notification/subscriptions?api-version=7.1`)),
  },
];

/** The areas that apply here: Graph is only on Azure DevOps Services. */
export function accessAreas(): AccessArea[] {
  return ACCESS_AREAS.filter((area) => !area.servicesOnly || adoEnvironment().hosted);
}
