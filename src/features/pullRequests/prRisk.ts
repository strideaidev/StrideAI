// Calculated without a model, so every pull request gets a risk level for free.

export interface PullRequestFacts {
  files: { path: string; changeType: string }[];
  linkedWorkItems: number;
  description: string;
  mergeStatus?: string;
  /** Reviewer votes: 10 approved, 5 approved with suggestions, 0 none, -5 waiting, -10 rejected. */
  votes: number[];
  checks: { name: string; status: string }[];
  activeComments: number;
}

export type RiskReason =
  | "manyFiles"
  | "someFiles"
  | "security"
  | "payments"
  | "database"
  | "infrastructure"
  | "dependencies"
  | "noTests"
  | "deletes"
  | "noWorkItem"
  | "noDescription"
  | "checksFailing"
  | "rejected"
  | "conflicts"
  | "openComments";

export interface Risk {
  level: "low" | "medium" | "high";
  score: number;
  reasons: RiskReason[];
  summary: { files: number; added: number; edited: number; deleted: number; tests: number; areas: string[] };
}

const PATTERNS: [RiskReason, RegExp][] = [
  [
    "security",
    /(auth(?!or(s|ed|ing)?\b)|login|password|passwd|secret|(access|refresh|bearer|api)[-_]?token|crypt|permission|oauth|jwt|saml|certificate|\.pem$|\.key$)/i,
  ],
  ["payments", /(payment|billing|invoice|checkout|refund|wallet|stripe|paypal)/i],
  ["database", /(migration|migrations|schema|\.sql$|dbcontext|liquibase|flyway)/i],
  ["infrastructure", /(\.ya?ml$|dockerfile|\.bicep$|\.tf$|helm|k8s|kubernetes|appsettings|web\.config|\.env|terraform)/i],
  [
    "dependencies",
    /(package\.json$|package-lock\.json$|yarn\.lock$|pnpm-lock|\.csproj$|packages\.config$|pom\.xml$|build\.gradle|requirements\.txt$|go\.mod$|cargo\.toml$|gemfile)/i,
  ],
];
const TEST = /(^|\/)(tests?|__tests__|spec|specs)(\/|$)|[._-](test|tests|spec)\.[a-z0-9]+$|Tests?\.cs$/i;
const CODE = /\.(ts|tsx|js|jsx|cs|java|py|go|rb|php|kt|swift|cpp|c|h|rs|scala|vb|fs|sql)$/i;
const WEIGHTS: Record<RiskReason, number> = {
  manyFiles: 3,
  someFiles: 1,
  security: 2,
  payments: 2,
  database: 2,
  infrastructure: 1,
  dependencies: 1,
  noTests: 2,
  deletes: 1,
  noWorkItem: 1,
  noDescription: 1,
  checksFailing: 2,
  rejected: 2,
  conflicts: 2,
  openComments: 1,
};

export function assessPullRequest(facts: PullRequestFacts): Risk {
  const reasons: RiskReason[] = [];
  const files = facts.files;
  const count = files.length;
  if (count > 30) reasons.push("manyFiles");
  else if (count > 10) reasons.push("someFiles");
  for (const [reason, pattern] of PATTERNS) if (files.some((file) => pattern.test(file.path))) reasons.push(reason);
  const tests = files.filter((file) => TEST.test(file.path)).length;
  const code = files.filter((file) => CODE.test(file.path) && !TEST.test(file.path)).length;
  if (code > 0 && tests === 0) reasons.push("noTests");
  const deleted = files.filter((file) => /delete/i.test(file.changeType)).length;
  if (deleted > 5) reasons.push("deletes");
  if (!facts.linkedWorkItems) reasons.push("noWorkItem");
  if (facts.description.trim().length < 20) reasons.push("noDescription");
  if (facts.checks.some((check) => /rejected|broken|failed/i.test(check.status))) reasons.push("checksFailing");
  if (facts.votes.some((vote) => vote === -10)) reasons.push("rejected");
  if (/conflict/i.test(facts.mergeStatus || "")) reasons.push("conflicts");
  if (facts.activeComments > 0) reasons.push("openComments");
  const score = reasons.reduce((sum, reason) => sum + WEIGHTS[reason], 0);
  const folders = new Map<string, number>();
  for (const file of files) {
    const parts = file.path.split("/").filter(Boolean);
    const area = parts.length > 1 ? parts.slice(0, Math.min(2, parts.length - 1)).join("/") : "/";
    folders.set(area, (folders.get(area) || 0) + 1);
  }
  return {
    level: score >= 6 ? "high" : score >= 3 ? "medium" : "low",
    score,
    reasons,
    summary: {
      files: count,
      added: files.filter((file) => /add/i.test(file.changeType)).length,
      edited: files.filter((file) => /edit|rename/i.test(file.changeType)).length,
      deleted,
      tests,
      areas: [...folders.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([area]) => area),
    },
  };
}
