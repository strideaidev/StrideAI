import { AdoProject, JSON_HEADERS, projectApi, request } from "./core";

export interface TestPlan {
  id: number;
  name: string;
  state?: string;
  areaPath?: string;
  iteration?: string;
  startDate?: string;
  endDate?: string;
  owner?: { displayName?: string };
  rootSuite?: { id: number; name?: string };
}

export interface TestSuite {
  id: number;
  name: string;
  suiteType?: string;
  parentSuite?: { id: number; name?: string };
  requirementId?: number;
  queryString?: string;
}

export interface TestPoint {
  id: number;
  tester?: { displayName?: string };
  configuration?: { id: number; name?: string };
  testCaseReference?: { id: number; name?: string };
  testSuite?: { id: number; name?: string };
  isActive?: boolean;
  results?: { outcome?: string; state?: string; lastResultDetails?: { dateCompleted?: string; runBy?: { displayName?: string } } };
}

export async function listTestPlans(project: AdoProject, activeOnly: boolean): Promise<TestPlan[]> {
  const result = await request<{ value?: TestPlan[] }>(
    projectApi(project, `testplan/plans?filterActivePlans=${activeOnly}&includePlanDetails=true&api-version=7.1`),
  );
  return result.value || [];
}

export async function getTestPlan(project: AdoProject, planId: number): Promise<TestPlan> {
  return request<TestPlan>(projectApi(project, `testplan/plans/${planId}?api-version=7.1`));
}

export interface NewTestPlan {
  name: string;
  areaPath?: string;
  iteration?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
}

export async function createTestPlan(project: AdoProject, plan: NewTestPlan): Promise<TestPlan> {
  return request<TestPlan>(projectApi(project, "testplan/plans?api-version=7.1"), {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(plan),
  });
}

export async function listTestSuites(project: AdoProject, planId: number): Promise<TestSuite[]> {
  const result = await request<{ value?: TestSuite[] }>(projectApi(project, `testplan/Plans/${planId}/suites?api-version=7.1`));
  return result.value || [];
}

export interface NewTestSuite {
  suiteType: "staticTestSuite" | "requirementTestSuite" | "dynamicTestSuite";
  name: string;
  parentSuite: { id: number };
  requirementId?: number;
  queryString?: string;
}

export async function createTestSuite(project: AdoProject, planId: number, suite: NewTestSuite): Promise<TestSuite> {
  return request<TestSuite>(projectApi(project, `testplan/Plans/${planId}/suites?api-version=7.1`), {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(suite),
  });
}

/** Adds test cases to a suite, 100 per request so large selections stay within Azure DevOps request limits. */
export async function addTestCasesToSuite(project: AdoProject, planId: number, suiteId: number, testCaseIds: number[]): Promise<unknown[]> {
  const added: unknown[] = [];
  for (let start = 0; start < testCaseIds.length; start += 100) {
    const result = await request<unknown[] | { value?: unknown[] }>(
      projectApi(project, `testplan/Plans/${planId}/Suites/${suiteId}/TestCase?api-version=7.1`),
      {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(testCaseIds.slice(start, start + 100).map((id) => ({ workItem: { id } }))),
      },
    );
    added.push(...(Array.isArray(result) ? result : result?.value || []));
  }
  return added;
}

export async function listTestPoints(project: AdoProject, planId: number, suiteId: number, recursive: boolean): Promise<TestPoint[]> {
  const result = await request<TestPoint[] | { value?: TestPoint[] }>(
    projectApi(project, `testplan/Plans/${planId}/Suites/${suiteId}/TestPoint?isRecursive=${recursive}&api-version=7.1`),
  );
  return Array.isArray(result) ? result : result?.value || [];
}

export async function updateTestPointOutcomes(
  project: AdoProject,
  planId: number,
  suiteId: number,
  updates: { id: number; outcome: string }[],
): Promise<TestPoint[]> {
  const result = await request<TestPoint[] | { value?: TestPoint[] }>(
    projectApi(project, `testplan/Plans/${planId}/Suites/${suiteId}/TestPoint?api-version=7.1`),
    {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify(updates.map((update) => ({ id: update.id, results: { outcome: update.outcome } }))),
    },
  );
  return Array.isArray(result) ? result : result?.value || [];
}

export interface TestRun {
  id: number;
  name?: string;
  state?: string;
  totalTests?: number;
  passedTests?: number;
  unanalyzedTests?: number;
  notApplicableTests?: number;
  webAccessUrl?: string;
}

export interface TestResult {
  testCaseTitle?: string;
  automatedTestName?: string;
  outcome?: string;
  errorMessage?: string;
  stackTrace?: string;
  durationInMs?: number;
}

export async function listTestRunsForBuild(project: AdoProject, buildId: number): Promise<TestRun[]> {
  const buildUri = encodeURIComponent(`vstfs:///Build/Build/${buildId}`);
  const result = await request<{ value?: TestRun[] }>(
    projectApi(project, `test/runs?buildUri=${buildUri}&includeRunDetails=true&api-version=7.1`),
  );
  return result.value || [];
}

export async function listTestRunResults(project: AdoProject, runId: number, outcomes?: string, top = 50): Promise<TestResult[]> {
  const result = await request<{ value?: TestResult[] }>(
    projectApi(
      project,
      `test/Runs/${runId}/results?${outcomes ? `outcomes=${encodeURIComponent(outcomes)}&` : ""}$top=${top}&api-version=7.1`,
    ),
  );
  return result.value || [];
}

/** The latest outcome of each test case across all test plans (Passed, Failed, NotApplicable...), from its test points. */
export async function lastTestOutcomes(project: AdoProject, testCaseIds: number[]): Promise<Map<number, string>> {
  const latest = new Map<number, { outcome: string; date: string }>();
  if (!testCaseIds.length) return new Map();
  const result = await request<{ points?: { testCase?: { id?: string | number }; outcome?: string; lastUpdatedDate?: string }[] }>(
    projectApi(project, "test/points?api-version=6.0-preview.2"),
    { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ PointsFilter: { TestcaseIds: testCaseIds.slice(0, 200) } }) },
  );
  for (const point of result.points || []) {
    const id = Number(point.testCase?.id);
    const outcome = String(point.outcome || "");
    if (!id || !outcome || /^(unspecified|none)$/i.test(outcome)) continue;
    const date = String(point.lastUpdatedDate || "");
    const seen = latest.get(id);
    if (!seen || date > seen.date) latest.set(id, { outcome, date });
  }
  return new Map([...latest].map(([id, entry]) => [id, entry.outcome]));
}
