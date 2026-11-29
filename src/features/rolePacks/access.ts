import type { LoadedSettings } from "../../settings/settingsStore";
import { featureOn } from "../switchboard/features";
import { ROLE_FEATURES, roleFeature } from "./catalog";
import type { RoleFeatureId, RoleReportRunner } from "./report";

export interface RoleDecision {
  feature: RoleFeatureId;
  allowed: boolean;
  reason?: string;
}
export interface RoleAccess {
  features: RoleDecision[];
}

export function roleVisible(settings: LoadedSettings, feature: RoleFeatureId): boolean {
  const metadata = roleFeature(feature);
  return !!metadata && featureOn(settings.shared.features, feature) && featureOn(settings.shared.features, metadata.skill);
}

/** Every role pack is free and runs in the browser; a Project Administrator can still turn one off for the project. */
export async function fetchRoleAccess(settings: LoadedSettings): Promise<RoleAccess> {
  return {
    features: ROLE_FEATURES.map((entry): RoleDecision =>
      roleVisible(settings, entry.id)
        ? { feature: entry.id, allowed: true }
        : { feature: entry.id, allowed: false, reason: "project_feature_disabled" },
    ),
  };
}

export async function requireRoleAccess(settings: LoadedSettings, feature: RoleFeatureId): Promise<RoleDecision> {
  const decision = (await fetchRoleAccess(settings)).features.find((entry) => entry.feature === feature);
  if (!decision?.allowed) throw new Error(`Role feature '${feature}' is unavailable: ${decision?.reason ?? "access_unverified"}.`);
  return decision;
}

export function roleReportRunner(settings: LoadedSettings): RoleReportRunner {
  return async (feature, _operation, _input, local) => {
    await requireRoleAccess(settings, feature);
    return local();
  };
}
