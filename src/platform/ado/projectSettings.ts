import { AdoProject, collectionUrl, request } from "./core";
import { newerOn } from "../../lib/featureDefaults";

const PROJECT_NAMESPACE = "52d39943-cb85-4d7f-8fa8-c6baac873819";
const MANAGE_PROJECT_PROPERTIES = 131072;

/** True when the user may edit project properties (Project Administrators by default); undefined if unknown. */
export async function canManageProjectSettings(project: AdoProject): Promise<boolean | undefined> {
  try {
    const result = await request<{ evaluations?: { value?: boolean }[] }>(
      `${collectionUrl(project)}_apis/security/permissionevaluationbatch?api-version=7.1`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          alwaysAllowAdministrators: true,
          evaluations: [
            {
              securityNamespaceId: PROJECT_NAMESPACE,
              token: `$PROJECT:vstfs:///Classification/TeamProject/${project.id}`,
              permissions: MANAGE_PROJECT_PROPERTIES,
            },
          ],
        }),
      },
    );
    const value = result?.evaluations?.[0]?.value;
    return typeof value === "boolean" ? value : undefined;
  } catch {
    return undefined;
  }
}

export async function getProjectInfo(project: AdoProject): Promise<{ id: string; name: string }> {
  return request<{ id: string; name: string }>(`${collectionUrl(project)}_apis/projects/${encodeURIComponent(project.id)}?api-version=7.1`);
}

export async function getProjectProperty(project: AdoProject, name: string): Promise<string | undefined> {
  const result = await request<{ value?: { name: string; value: unknown }[] }>(
    `${collectionUrl(project)}_apis/projects/${encodeURIComponent(project.id)}/properties?keys=${encodeURIComponent(name)}&api-version=7.1-preview.1`,
  );
  const match = result?.value?.find((property) => property.name === name);
  return match ? String(match.value) : undefined;
}

/** Azure DevOps only allows this for users with "Manage project properties" (Project Administrators). */
export async function setProjectProperty(project: AdoProject, name: string, value: string): Promise<void> {
  await request<void>(`${collectionUrl(project)}_apis/projects/${encodeURIComponent(project.id)}/properties?api-version=7.1-preview.1`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json-patch+json" },
    body: JSON.stringify([{ op: "add", path: `/${name}`, value }]),
  });
}

/** The project property that holds StrideAI's project-wide settings as JSON. */
export const SETTINGS_PROPERTY = "StrideAISettings";

/**
 * Whether one of the newer Features switches is on, read straight from the saved settings. For pages too small to load
 * every setting, such as the context menu. On unless a project administrator turned it off; on when the settings can't
 * be read.
 */
export async function savedSwitchOn(project: AdoProject, name: string): Promise<boolean> {
  try {
    const saved = JSON.parse((await getProjectProperty(project, SETTINGS_PROPERTY)) || "{}") as { features?: Record<string, unknown> };
    return newerOn(saved.features, name);
  } catch {
    return true;
  }
}
