// People and groups across the organization, read-only (Identity and Graph). Team members come from the team API;
// these reads find someone outside the team, by name or email, and list who is in a security group such as
// "Project Administrators". Graph, which finds people by the first letters of their name, is on Azure DevOps Services only;
// on Server, and whenever Graph can't answer, the identity search finds people by their full name or email.
import { AdoProject, adoEnvironment, collectionUrl, JSON_HEADERS, organizationName, request } from "./core";

export interface Person {
  name: string;
  /** Email or sign-in name; what an identity field accepts. */
  email?: string;
  /** True for a group rather than a person. */
  group?: boolean;
}

interface IdentityRecord {
  providerDisplayName?: string;
  isActive?: boolean;
  members?: string[];
  properties?: Record<string, { $value?: unknown }>;
}

interface GraphSubject {
  subjectKind?: string;
  displayName?: string;
  mailAddress?: string | null;
  principalName?: string;
}

const MAX_RESULTS = 25;
const MAX_MEMBERS = 500;
const DESCRIPTOR_CHUNK = 40;

/** Identity and Graph live on vssps.dev.azure.com for Azure DevOps Services and on the collection itself for Server. */
export function identityRoot(project: AdoProject): string {
  if (adoEnvironment().hosted) return `https://vssps.dev.azure.com/${encodeURIComponent(organizationName(project.collectionUri))}/`;
  return collectionUrl(project);
}

function property(record: IdentityRecord, name: string): string {
  const value = record.properties?.[name]?.$value;
  return typeof value === "string" ? value : "";
}

function personOf(record: IdentityRecord): Person | undefined {
  const name = record.providerDisplayName || "";
  if (!name || record.isActive === false) return undefined;
  const email = property(record, "Mail") || property(record, "Account");
  const group = property(record, "SchemaClassName").toLowerCase() === "group";
  return { name, ...(email && !group ? { email } : {}), ...(group ? { group: true } : {}) };
}

async function identitySearch(project: AdoProject, text: string, membership: "None" | "Direct"): Promise<IdentityRecord[]> {
  const result = await request<{ value?: IdentityRecord[] }>(
    `${identityRoot(project)}_apis/identities?searchFilter=General&filterValue=${encodeURIComponent(text)}&queryMembership=${membership}&api-version=7.0`,
  );
  return result.value || [];
}

/** People whose name starts with the text (Graph), or whose full name or email is the text (identity search). */
export async function findPeople(project: AdoProject, text: string): Promise<Person[]> {
  const wanted = text.trim();
  if (wanted.length < 2) return [];
  if (adoEnvironment().hosted) {
    try {
      const result = await request<{ value?: GraphSubject[] }>(
        `${identityRoot(project)}_apis/graph/subjectquery?api-version=7.1-preview.1`,
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ query: wanted, subjectKind: ["User"] }),
        },
      );
      const people = (result.value || [])
        .filter((subject) => subject.subjectKind === "user" && subject.displayName)
        .map((subject) => ({
          name: subject.displayName!,
          ...(subject.mailAddress || subject.principalName ? { email: subject.mailAddress || subject.principalName } : {}),
        }));
      if (people.length) return people.slice(0, MAX_RESULTS);
    } catch {
      // Graph refused or is missing; the identity search below still finds an exact name or email.
    }
  }
  const found = await identitySearch(project, wanted, "None");
  return found
    .map(personOf)
    .filter((person): person is Person => !!person && !person.group)
    .slice(0, MAX_RESULTS);
}

/**
 * The direct members of a security group or team, such as "Project Administrators" or "[Shop]\Release Approvers".
 * A group inside the group is listed as a group, not opened. Returns undefined when no such group exists.
 */
export async function groupMembers(
  project: AdoProject,
  groupName: string,
): Promise<{ group: string; members: Person[]; more?: number } | undefined> {
  const wanted = groupName.trim();
  if (!wanted) return undefined;
  const names = wanted.startsWith("[") ? [wanted] : [`[${project.name}]\\${wanted}`, wanted];
  let group: IdentityRecord | undefined;
  for (const name of names) {
    group = (await identitySearch(project, name, "Direct")).find((record) => property(record, "SchemaClassName").toLowerCase() === "group");
    if (group) break;
  }
  if (!group) return undefined;
  const descriptors = group.members || [];
  const members: Person[] = [];
  for (let index = 0; index < Math.min(descriptors.length, MAX_MEMBERS); index += DESCRIPTOR_CHUNK) {
    const chunk = descriptors.slice(index, Math.min(index + DESCRIPTOR_CHUNK, MAX_MEMBERS));
    const result = await request<{ value?: (IdentityRecord | null)[] }>(
      `${identityRoot(project)}_apis/identities?descriptors=${encodeURIComponent(chunk.join(","))}&queryMembership=None&api-version=7.0`,
    );
    for (const record of result.value || []) {
      const person = record ? personOf(record) : undefined;
      if (person) members.push(person);
    }
  }
  members.sort((a, b) => Number(!!a.group) - Number(!!b.group) || a.name.localeCompare(b.name));
  return {
    group: group.providerDisplayName || wanted,
    members,
    ...(descriptors.length > MAX_MEMBERS ? { more: descriptors.length - MAX_MEMBERS } : {}),
  };
}
