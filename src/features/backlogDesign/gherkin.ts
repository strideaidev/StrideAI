// Gherkin acceptance criteria: scenarios are kept as plain steps and written out with the keywords of the team's
// language, as the acceptance criteria HTML and as test case steps, so criteria and tests never drift apart.
// Keywords are Gherkin's own translations. Pure, so the tests and the designer share it.
import type { Scenario } from "./model";

export interface Keywords {
  scenario: string;
  given: string;
  when: string;
  then: string;
  and: string;
}

/** Gherkin keywords for the languages StrideAI speaks (from Gherkin's own language list). */
export const KEYWORDS: Record<string, Keywords> = {
  en: { scenario: "Scenario", given: "Given", when: "When", then: "Then", and: "And" },
  cs: { scenario: "Scénář", given: "Pokud", when: "Když", then: "Pak", and: "A také" },
  de: { scenario: "Szenario", given: "Angenommen", when: "Wenn", then: "Dann", and: "Und" },
  es: { scenario: "Escenario", given: "Dado", when: "Cuando", then: "Entonces", and: "Y" },
  fr: { scenario: "Scénario", given: "Soit", when: "Quand", then: "Alors", and: "Et" },
  it: { scenario: "Scenario", given: "Dato", when: "Quando", then: "Allora", and: "E" },
  ja: { scenario: "シナリオ", given: "前提", when: "もし", then: "ならば", and: "かつ" },
  ko: { scenario: "시나리오", given: "조건", when: "만일", then: "그러면", and: "그리고" },
  pl: { scenario: "Scenariusz", given: "Zakładając", when: "Jeżeli", then: "Wtedy", and: "Oraz" },
  pt: { scenario: "Cenário", given: "Dado", when: "Quando", then: "Então", and: "E" },
  ru: { scenario: "Сценарий", given: "Допустим", when: "Когда", then: "Тогда", and: "И" },
  tr: { scenario: "Senaryo", given: "Diyelim ki", when: "Eğer ki", then: "O zaman", and: "Ve" },
  zh: { scenario: "場景", given: "假設", when: "當", then: "那麼", and: "而且" },
};

export const keywordsFor = (code: string): Keywords => KEYWORDS[code] || KEYWORDS.en;

const MAX_STEPS = 12;
const MAX_STEP = 300;

/** Cleans a scenario from the model or the editor: trimmed steps, at least a When and a Then, no keywords inside steps. */
export function cleanScenario(raw: unknown): Scenario | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const source = raw as Record<string, unknown>;
  const steps = (value: unknown) =>
    (Array.isArray(value) ? value : typeof value === "string" ? [value] : [])
      .map((step) => stripKeyword(String(step ?? "")).slice(0, MAX_STEP))
      .filter(Boolean)
      .slice(0, MAX_STEPS);
  const scenario: Scenario = {
    title: String(source.title ?? "")
      .replace(/^\s*(scenario|senaryo)\s*:\s*/i, "")
      .trim()
      .slice(0, 200),
    given: steps(source.given),
    when: steps(source.when),
    then: steps(source.then),
  };
  if (!scenario.when.length || !scenario.then.length) return undefined;
  if (!scenario.title) scenario.title = scenario.when[0].slice(0, 80);
  return scenario;
}

const BUT_WORDS = ["But", "Aber", "Mais", "Pero", "Ma", "Mas", "Ale", "Но", "Fakat", "しかし", "하지만", "但是"];
const ALL_STEP_WORDS = [
  ...new Set(Object.values(KEYWORDS).flatMap((keywords) => [keywords.given, keywords.when, keywords.then, keywords.and])),
  ...BUT_WORDS,
].sort((a, b) => b.length - a.length);

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]$/u;

/** Whether a line starts with a keyword as a whole word; CJK keywords join the text directly. */
function startsWithWord(line: string, word: string): boolean {
  if (!line.toLowerCase().startsWith(word.toLowerCase())) return false;
  const rest = line.slice(word.length);
  return !rest || /^[\s:,]/.test(rest) || CJK.test(word);
}

/** A step without a leading Given/When/Then/And/But in any of the languages. */
export function stripKeyword(step: string): string {
  const text = step.replace(/\s+/g, " ").trim();
  const word = ALL_STEP_WORDS.find((candidate) => startsWithWord(text, candidate));
  return word
    ? text
        .slice(word.length)
        .replace(/^[\s:,]+/, "")
        .trim()
    : text;
}

/** A scenario as Gherkin text lines. */
export function scenarioLines(scenario: Scenario, keywords: Keywords): string[] {
  const block = (word: string, steps: string[]) => steps.map((step, index) => `  ${index ? keywords.and : word} ${step}`);
  return [
    `${keywords.scenario}: ${scenario.title}`,
    ...block(keywords.given, scenario.given),
    ...block(keywords.when, scenario.when),
    ...block(keywords.then, scenario.then),
  ];
}

/** Scenarios as editable text (one blank line between scenarios), for the designer's text view. */
export function scenariosText(scenarios: Scenario[], keywords: Keywords): string {
  return scenarios.map((scenario) => scenarioLines(scenario, keywords).join("\n")).join("\n\n");
}

/** Reads scenarios back from text in any of the languages; lines before the first scenario start one with no title. */
export function parseScenarios(text: string): Scenario[] {
  const scenarioWords = [...new Set(Object.values(KEYWORDS).map((keywords) => keywords.scenario.toLowerCase())), "scenario outline"];
  const out: Scenario[] = [];
  let current: { title: string; given: string[]; when: string[]; then: string[] } | undefined;
  let section: "given" | "when" | "then" = "given";
  const sectionOf = (line: string): "given" | "when" | "then" | "and" | undefined => {
    // Longest keywords first, so "A také" wins over a shorter word.
    const candidates = Object.values(KEYWORDS)
      .flatMap(
        (keywords) =>
          [
            ["given", keywords.given],
            ["when", keywords.when],
            ["then", keywords.then],
            ["and", keywords.and],
          ] as const,
      )
      .sort((a, b) => b[1].length - a[1].length);
    const found = candidates.find(([, word]) => startsWithWord(line, word));
    if (found) return found[0];
    return BUT_WORDS.some((word) => startsWithWord(line, word)) ? "and" : undefined;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const head = scenarioWords.find((word) => line.toLowerCase().startsWith(`${word}:`) || line.toLowerCase() === word);
    if (head) {
      current = {
        title: line
          .slice(head.length)
          .replace(/^\s*:\s*/, "")
          .trim(),
        given: [],
        when: [],
        then: [],
      };
      out.push(current);
      section = "given";
      continue;
    }
    const kind = sectionOf(line);
    if (!kind) continue;
    if (!current) {
      current = { title: "", given: [], when: [], then: [] };
      out.push(current);
    }
    if (kind !== "and") section = kind;
    current[section].push(stripKeyword(line));
  }
  return out.map((scenario) => cleanScenario(scenario)).filter((scenario): scenario is Scenario => !!scenario);
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The acceptance criteria field: scenarios with bold keywords, then the checklist as a bulleted list. */
export function criteriaHtml(scenarios: Scenario[], checklist: string[], keywords: Keywords): string {
  const parts = scenarios.map((scenario) => {
    const step = (word: string, steps: string[]) =>
      steps.map((text, index) => `<div>&nbsp;&nbsp;<b>${escapeHtml(index ? keywords.and : word)}</b> ${escapeHtml(text)}</div>`).join("");
    return `<div><b>${escapeHtml(keywords.scenario)}:</b> ${escapeHtml(scenario.title)}</div>${step(keywords.given, scenario.given)}${step(keywords.when, scenario.when)}${step(keywords.then, scenario.then)}`;
  });
  const list = checklist.filter((line) => line.trim()).map((line) => `<li>${escapeHtml(line.trim())}</li>`);
  if (list.length) parts.push(`<ul>${list.join("")}</ul>`);
  return parts.join("<br/>");
}

/**
 * Test case steps from a scenario: the Given steps set the stage in one step, each When is an action, and the Then steps
 * are what the last action must show.
 */
export function testSteps(scenario: Scenario, keywords: Keywords): { action: string; expected: string }[] {
  const steps: { action: string; expected: string }[] = [];
  if (scenario.given.length)
    steps.push({
      action: scenario.given.map((step, index) => `${index ? keywords.and : keywords.given} ${step}`).join("\n"),
      expected: "",
    });
  scenario.when.forEach((step, index) => steps.push({ action: `${index ? keywords.and : keywords.when} ${step}`, expected: "" }));
  const last = steps[steps.length - 1];
  last.expected = scenario.then.map((step, index) => `${index ? keywords.and : keywords.then} ${step}`).join("\n");
  return steps;
}
