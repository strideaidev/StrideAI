// Stands in for platform/ado/core on the License Manager screenshot page: a made-up organization whose member list comes
// from people.ts instead of Azure DevOps. Only the screenshot build uses it.
import { PEOPLE } from "./people";

export async function initializeOrganization(): Promise<{ collectionUri: string; hosted: boolean; name: string }> {
  return { collectionUri: "https://dev.azure.com/fabrikam/", hosted: true, name: "Fabrikam" };
}

export function failedStatus(): number | undefined {
  return undefined;
}

export async function request<T>(): Promise<T> {
  return { members: PEOPLE, continuationToken: null } as T;
}
