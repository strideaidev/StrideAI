export interface TestObservation {
  buildId: number;
  test: string;
  outcome: string;
  error?: string;
}

export function flakyObservations(buildsNewestFirst: number[], observations: TestObservation[], complete: boolean) {
  const tests = new Map<string, { failed: Set<number>; passed: Set<number>; error?: string }>();
  const measured = new Set<number>();
  for (const observation of observations) {
    if (!observation.test.trim() || !buildsNewestFirst.includes(observation.buildId)) continue;
    const failed = /^(failed|aborted|timeout|error)$/i.test(observation.outcome);
    if (!failed && !/^passed$/i.test(observation.outcome)) continue;
    const entry = tests.get(observation.test) ?? { failed: new Set<number>(), passed: new Set<number>() };
    if (failed) entry.failed.add(observation.buildId);
    else entry.passed.add(observation.buildId);
    if (observation.error && !entry.error) entry.error = observation.error.slice(0, 300);
    tests.set(observation.test, entry);
    measured.add(observation.buildId);
  }
  const entries = [...tests].map(([test, entry]) => {
    const observed = buildsNewestFirst.filter((build) => entry.failed.has(build) || entry.passed.has(build));
    const latest = observed.slice(0, 3);
    const passedIn = observed.filter((build) => !entry.failed.has(build) && entry.passed.has(build)).length;
    return {
      test,
      failedIn: entry.failed.size,
      passedIn,
      of: observed.length,
      failureRatePercent: Math.round((entry.failed.size / observed.length) * 100),
      failingNow: latest.length === 3 && latest.every((build) => entry.failed.has(build)),
      lastError: entry.error,
    };
  });
  return {
    runsChecked: buildsNewestFirst.length,
    runsWithTests: measured.size,
    complete: complete && buildsNewestFirst.length >= 2 && measured.size === buildsNewestFirst.length,
    flakyCandidates: entries
      .filter((entry) => entry.failedIn > 0 && entry.passedIn > 0 && !entry.failingNow)
      .sort((a, b) => b.failedIn - a.failedIn)
      .slice(0, 25),
    consistentlyFailing: entries.filter((entry) => entry.failingNow).slice(0, 25),
    note: "Candidates require observed passing and failing runs for the same test. Absence, skips, API failures and truncated results are not passes. Code changes between runs may explain the difference; this is not proof of nondeterminism.",
  };
}
