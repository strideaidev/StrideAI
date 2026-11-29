// Test pool: one test plan the StrideAI test steward keeps for the project, with a suite per layer (what kind of test)
// and, under each, a suite per feature. The pure parts live here so the chat and the pipeline task agree.

export interface Layer {
  /** Slug used in tags and suite matching, for example e2e. */
  id: string;
  name: string;
  /** What belongs here; the model reads it to decide which cases to write for the layer. */
  purpose: string;
  /** Who runs or owns these tests, for the sign-off view. */
  audience: string;
}

export const DEFAULT_LAYERS: Layer[] = [
  {
    id: "e2e",
    name: "E2E Business Logic",
    purpose:
      "End-to-end scenarios a business user can run through the UI or the whole system: one per acceptance criterion or business rule, with the data to use and the visible outcome. Written so a non-developer can execute and sign off.",
    audience: "Business and QA sign-off",
  },
  {
    id: "api",
    name: "API and Integration",
    purpose:
      "Request/response and integration checks developers automate: contracts, validation errors, authorisation, boundaries, idempotency, and failure handling for the services the story touches.",
    audience: "Developers",
  },
  {
    id: "regression",
    name: "Regression",
    purpose:
      "The few checks that protect existing behaviour the story could break: adjacent features, shared data, permissions, and reports. Keep each short; these run every release.",
    audience: "QA",
  },
];

export const POOL_TAG = "StrideAI";
export const REVIEW_TAG = "needs-review";
export const layerTag = (layer: Layer) => `strideai-${layer.id}`;

/** "E2E Business Logic | API and Integration" → layers; names only, with default purposes when the names match the defaults. */
export function parseLayers(text: string): Layer[] {
  const names = text
    .split(/[|\n;]/)
    .map((name) => name.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (!names.length) return DEFAULT_LAYERS;
  return names.map((name) => {
    const known = DEFAULT_LAYERS.find((layer) => layer.name.toLowerCase() === name.toLowerCase() || layer.id === name.toLowerCase());
    return (
      known || {
        id: name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 30),
        name,
        purpose: `Tests of the kind "${name}" for the story.`,
        audience: "Team",
      }
    );
  });
}

export interface StoryForTests {
  id: number;
  type: string;
  title: string;
  state: string;
  description: string;
  criteria: string;
  areaPath?: string;
  iterationPath?: string;
  parent?: { id: number; title: string; type: string };
  /** Titles of test cases already linked to the story, by layer tag ("" for cases without one). */
  existing: { id: number; title: string; layer: string }[];
}

export interface ProposedCase {
  layer: string;
  title: string;
  priority: 1 | 2 | 3 | 4;
  steps: { action: string; expected: string }[];
  /** The acceptance criterion or rule it covers, as written in the story. */
  covers: string;
}

export interface Proposal {
  cases: ProposedCase[];
  /** Why some tests couldn't be written: missing criteria, ambiguity, out of scope. */
  gaps: string[];
}

export const MAX_CASES_PER_LAYER = 6;
export const MAX_STEPS = 15;

export const normalizeTitle = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The model's answer, cleaned: known layers, titles the story doesn't have yet, bounded steps, a priority. */
export function cleanProposal(raw: unknown, layers: Layer[], story: StoryForTests): Proposal {
  const source = (raw && typeof raw === "object" ? raw : {}) as { cases?: unknown; gaps?: unknown };
  const byLayer = new Map(layers.map((layer) => [layer.id, 0]));
  const taken = new Set(story.existing.map((entry) => normalizeTitle(entry.title)));
  const cases: ProposedCase[] = [];
  for (const entry of Array.isArray(source.cases) ? source.cases : []) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const layer = layers.find(
      (candidate) =>
        candidate.id === String(item.layer || "").toLowerCase() || candidate.name.toLowerCase() === String(item.layer || "").toLowerCase(),
    );
    const title = String(item.title || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 128);
    if (!layer || title.length < 8 || taken.has(normalizeTitle(title))) continue;
    if ((byLayer.get(layer.id) || 0) >= MAX_CASES_PER_LAYER) continue;
    const steps = (Array.isArray(item.steps) ? item.steps : [])
      .map((step) => (step && typeof step === "object" ? (step as Record<string, unknown>) : {}))
      .map((step) => ({
        action: String(step.action || "")
          .trim()
          .slice(0, 1000),
        expected: String(step.expected || "")
          .trim()
          .slice(0, 1000),
      }))
      .filter((step) => step.action)
      .slice(0, MAX_STEPS);
    if (!steps.length) continue;
    const priority = Math.min(4, Math.max(1, Math.round(Number(item.priority) || 2))) as 1 | 2 | 3 | 4;
    taken.add(normalizeTitle(title));
    byLayer.set(layer.id, (byLayer.get(layer.id) || 0) + 1);
    cases.push({
      layer: layer.id,
      title,
      priority,
      steps,
      covers: String(item.covers || "")
        .trim()
        .slice(0, 300),
    });
  }
  const gaps = (Array.isArray(source.gaps) ? source.gaps : [])
    .map((gap) =>
      String(gap || "")
        .trim()
        .slice(0, 300),
    )
    .filter(Boolean)
    .slice(0, 8);
  return { cases, gaps };
}

/** Coverage of one story: which layers have at least one linked test case. */
export function coverageOf(story: StoryForTests, layers: Layer[]): { layer: Layer; cases: number }[] {
  return layers.map((layer) => ({ layer, cases: story.existing.filter((entry) => entry.layer === layer.id).length }));
}

export const PROPOSAL_SYSTEM = [
  "You are a test designer on a software team. You write manual test cases for a work item, grounded only in its text.",
  "Rules: derive every case from an acceptance criterion, business rule, or stated behaviour in the item; never invent features, data, or systems it doesn't mention.",
  "Each case: a short imperative title, 2 to 10 steps where every step has an action and an observable expected result, a priority (1 highest, 4 lowest), the layer it belongs to, and the criterion it covers quoted or paraphrased briefly.",
  "Write E2E cases so a business user can run them without technical knowledge; write API cases for developers with concrete inputs and expected status or response; keep regression cases short.",
  "If the item has no acceptance criteria or they are too vague to test, write at most one smoke case per layer and list what is missing under gaps, phrased as a question for the product owner.",
  'Answer with JSON only: {"cases":[{"layer":"<layer id>","title":"...","priority":2,"covers":"...","steps":[{"action":"...","expected":"..."}]}],"gaps":["..."]}.',
].join(" ");

export function proposalPrompt(story: StoryForTests, layers: Layer[]): string {
  const existing = story.existing.length
    ? story.existing.map((entry) => `- [${entry.layer || "untagged"}] ${entry.title}`).join("\n")
    : "- none";
  return [
    `Layers (id: purpose):`,
    ...layers.map((layer) => `- ${layer.id}: ${layer.name}. ${layer.purpose}`),
    "",
    `${story.type} #${story.id}: ${story.title}`,
    story.parent ? `Part of ${story.parent.type} #${story.parent.id}: ${story.parent.title}` : "",
    `State: ${story.state}`,
    "",
    "Description:",
    story.description || "(none)",
    "",
    "Acceptance criteria:",
    story.criteria || "(none)",
    "",
    "Test cases already linked (don't repeat these):",
    existing,
    "",
    `Write up to ${MAX_CASES_PER_LAYER} cases per layer, only where the item gives you something to test.`,
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}

/** Suite name for a feature under a layer; unparented stories share one suite. */
export function featureSuiteName(parent: StoryForTests["parent"]): string {
  return parent ? `${parent.type} ${parent.id}: ${parent.title}`.slice(0, 256) : "Unparented items";
}

export interface PoolReport {
  version: 1;
  generatedAt: string;
  plan: { id: number; name: string; url: string };
  layers: Layer[];
  stories: {
    id: number;
    title: string;
    type: string;
    state: string;
    url: string;
    parent?: string;
    hasCriteria: boolean;
    coverage: Record<string, number>;
    created: Record<string, number>;
    gaps: string[];
  }[];
  created: number;
  notes: string[];
  escapedBugs?: number | null;
}

/** The run's Markdown: structure, coverage by layer, a sign-off table per feature, and the gaps for the product owner. */
export function poolMarkdown(report: PoolReport, title: string): string {
  const lines = [`# ${title}`, ""];
  lines.push(
    `Test plan **[${report.plan.name}](${report.plan.url})** · ${report.stories.length} items looked at · ${report.created} test cases created this run.`,
    "",
  );
  lines.push("## Coverage by layer", "", "| Layer | For | Items covered | Items without tests |", "|---|---|---|---|");
  for (const layer of report.layers) {
    const covered = report.stories.filter((story) => (story.coverage[layer.id] || 0) + (story.created[layer.id] || 0) > 0).length;
    lines.push(`| ${layer.name} | ${layer.audience} | ${covered} | ${report.stories.length - covered} |`);
  }
  lines.push("", "## Sign-off by feature", "");
  const byParent = new Map<string, PoolReport["stories"]>();
  for (const story of report.stories) {
    const key = story.parent || "Unparented items";
    byParent.set(key, [...(byParent.get(key) || []), story]);
  }
  for (const [parent, stories] of byParent) {
    lines.push(
      `### ${parent}`,
      "",
      `| Item | State | Criteria | ${report.layers.map((layer) => layer.name).join(" | ")} |`,
      `|---|---|---|${report.layers.map(() => "---").join("|")}|`,
    );
    for (const story of stories) {
      const cells = report.layers.map((layer) => {
        const total = (story.coverage[layer.id] || 0) + (story.created[layer.id] || 0);
        return total ? `${total}${story.created[layer.id] ? ` (+${story.created[layer.id]} new)` : ""}` : "—";
      });
      lines.push(
        `| [#${story.id}](${story.url}) ${story.title} | ${story.state} | ${story.hasCriteria ? "yes" : "**missing**"} | ${cells.join(" | ")} |`,
      );
    }
    lines.push("");
  }
  const gaps = report.stories.filter((story) => story.gaps.length);
  if (gaps.length) {
    lines.push("## Questions for the product owner", "");
    for (const story of gaps) for (const gap of story.gaps) lines.push(`- [#${story.id}](${story.url}) ${story.title}: ${gap}`);
    lines.push("");
  }
  if (report.notes.length) {
    lines.push("## Notes", "");
    for (const note of report.notes) lines.push(`- ${note}`);
    lines.push("");
  }
  lines.push(`_New test cases carry the tags \`${POOL_TAG}\` and \`${REVIEW_TAG}\`; review them, then remove \`${REVIEW_TAG}\`._`);
  return `${lines.join("\n")}\n`;
}
