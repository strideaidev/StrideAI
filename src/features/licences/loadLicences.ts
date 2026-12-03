// Reads who holds which access level from Azure DevOps (the member entitlement API, read only). Only Azure DevOps Services
// has this API; Azure DevOps Server manages access levels in its own administration console.
import { request } from "../../platform/ado/core";
import { Member, memberOf } from "./licences";

/** Large organizations page through members; this many pages of 100 covers 5,000 people. */
const MAX_PAGES = 50;

/** The member entitlement service's address for an organization on dev.azure.com or *.visualstudio.com. */
export function entitlementBase(collectionUri: string): string | undefined {
  const url = new URL(collectionUri);
  if (url.hostname === "dev.azure.com") {
    const organization = url.pathname.split("/").filter(Boolean)[0];
    return organization ? `https://vsaex.dev.azure.com/${encodeURIComponent(organization)}/` : undefined;
  }
  if (url.hostname.endsWith(".visualstudio.com")) return `https://vsaex.dev.azure.com/${encodeURIComponent(url.hostname.split(".")[0])}/`;
  return undefined;
}

interface Page {
  members?: Parameters<typeof memberOf>[0][];
  items?: Parameters<typeof memberOf>[0][];
  continuationToken?: string | null;
}

export async function loadMembers(collectionUri: string): Promise<{ members: Member[]; capped: boolean }> {
  const base = entitlementBase(collectionUri);
  if (!base)
    throw new Error("Licence usage needs Azure DevOps Services. Azure DevOps Server manages access levels in its administration console.");
  const members: Member[] = [];
  let token: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = `_apis/userentitlements?api-version=7.1-preview.3${token ? `&continuationToken=${encodeURIComponent(token)}` : ""}`;
    const result = await request<Page>(`${base}${query}`);
    for (const raw of result.members || result.items || []) {
      const member = memberOf(raw);
      if (member) members.push(member);
    }
    token = result.continuationToken || undefined;
    if (!token) return { members, capped: false };
  }
  return { members, capped: true };
}
