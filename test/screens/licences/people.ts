// Made-up people for the License Manager screenshots, shaped like Azure DevOps member entitlements. Dates count back from
// today so the page always shows the same picture.
const DAY = 24 * 3600_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const NEVER = "0001-01-01T00:00:00Z";

const LEVELS = {
  basic: { licensingSource: "account", accountLicenseType: "express", licenseDisplayName: "Basic" },
  test: { licensingSource: "account", accountLicenseType: "advanced", licenseDisplayName: "Basic + Test Plans" },
  stakeholder: { licensingSource: "account", accountLicenseType: "stakeholder", licenseDisplayName: "Stakeholder" },
  vs: { licensingSource: "msdn", msdnLicenseType: "enterprise", licenseDisplayName: "Visual Studio Enterprise subscription" },
};

let next = 0;
function person(
  name: string,
  level: keyof typeof LEVELS,
  lastSignIn: number | null,
  extra: { created?: number; groupRule?: boolean; pending?: boolean } = {},
) {
  next += 1;
  const login = name.toLowerCase().replace(/[^a-z]+/g, ".");
  return {
    id: `user-${next}`,
    user: { displayName: name, mailAddress: `${login}@fabrikam.com`, principalName: `${login}@fabrikam.com`, subjectKind: "user" },
    accessLevel: {
      ...LEVELS[level],
      status: extra.pending ? "pending" : "active",
      assignmentSource: extra.groupRule ? "groupRule" : "unknown",
    },
    lastAccessedDate: lastSignIn === null ? NEVER : ago(lastSignIn),
    dateCreated: ago(extra.created ?? 400),
  };
}

export const PEOPLE = [
  person("Ana Lopez", "basic", 1),
  person("Ben Carter", "basic", 2),
  person("Chloe Martin", "test", 3),
  person("Dev Patel", "basic", 6),
  person("Elif Demir", "basic", 12),
  person("Farah Haddad", "test", 140),
  person("George Brown", "basic", 212),
  person("Hana Sato", "basic", 96, { groupRule: true }),
  person("Ivan Petrov", "test", 47),
  person("Julia Rossi", "basic", 63),
  person("Kofi Mensah", "basic", null, { created: 75, pending: true }),
  person("Lena Fischer", "basic", 38),
  person("Marco Silva", "basic", null, { created: 120 }),
  person("Nina Kowalski", "basic", 9),
  person("Omar Aziz", "basic", 4),
  person("Priya Nair", "test", 5),
  person("Quinn Taylor", "stakeholder", 210),
  person("Rosa Garcia", "stakeholder", 15),
  person("Sam Lee", "vs", 180),
  person("Tom Becker", "basic", null, { created: 10 }),
];
