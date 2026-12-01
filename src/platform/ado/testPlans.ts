import { AdoProject, collectionUrl, JSON_HEADERS, projectApi, request } from "./core";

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

/** A test point as the points query returns it: every plan and suite a test case is in, with its current outcome. */
export interface QueriedTestPoint {
  id: number;
  outcome?: string;
  state?: string;
  testCase?: { id?: string | number; name?: string };
  testPlan?: { id?: string | number; name?: string };
  suite?: { id?: string | number; name?: string };
  configuration?: { id?: string | number; name?: string };
  assignedTo?: { displayName?: string };
  lastTestRun?: { id?: string | number };
  lastUpdatedDate?: string;
}

/** The points of these test cases across all plans, 100 test cases per call. Needs access to Test Plans (Basic or more). */
export async function queryTestPointsByTestCases(
  project: AdoProject,
  testCaseIds: number[],
  max = 2000,
): Promise<{ points: QueriedTestPoint[]; capped: boolean }> {
  const points: QueriedTestPoint[] = [];
  for (let index = 0; index < testCaseIds.length && points.length < max; index += 100) {
    const batch = testCaseIds.slice(index, index + 100);
    for (let skip = 0; points.length < max; skip += 500) {
      const result = await request<{ points?: QueriedTestPoint[] }>(
        projectApi(project, `test/points?$skip=${skip}&$top=500&api-version=7.1`),
        {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ pointsFilter: { testcaseIds: batch } }),
        },
      );
      const page = result?.points || [];
      points.push(...page);
      if (page.length < 500) break;
    }
  }
  return { points: points.slice(0, max), capped: points.length >= max };
}

export interface TestRunSummary {
  id: number;
  name?: string;
  state?: string;
  isAutomated?: boolean;
  completedDate?: string;
  startedDate?: string;
  plan?: { id?: string | number };
  webAccessUrl?: string;
}

/** Test runs of these plans last updated between two days (YYYY-MM-DD), read a week at a time because the API allows no more. */
export async function queryTestRuns(
  project: AdoProject,
  planIds: number[],
  from: string,
  to: string,
  max = 200,
): Promise<TestRunSummary[]> {
  const runs = new Map<number, TestRunSummary>();
  if (!planIds.length) return [];
  const end = new Date(`${to}T23:59:59Z`).getTime();
  for (let start = new Date(`${from}T00:00:00Z`).getTime(); start <= end && runs.size < max; start += 7 * 86400000) {
    const windowEnd = Math.min(end, start + 7 * 86400000 - 1000);
    const query = [
      `minLastUpdatedDate=${encodeURIComponent(new Date(start).toISOString())}`,
      `maxLastUpdatedDate=${encodeURIComponent(new Date(windowEnd).toISOString())}`,
      `planIds=${planIds.slice(0, 20).join(",")}`,
      "$top=100",
      "api-version=7.1",
    ].join("&");
    const result = await request<{ value?: TestRunSummary[] }>(projectApi(project, `test/runs?${query}`));
    for (const run of result.value || []) if (runs.size < max) runs.set(run.id, run);
  }
  return [...runs.values()];
}

export interface PointResult {
  id: number;
  outcome?: string;
  completedDate?: string;
  runBy?: { displayName?: string };
  testPoint?: { id?: string | number };
  testCase?: { id?: string | number };
  associatedBugs?: { id?: string | number }[];
}

/** The run's page in the web portal. */
export function testRunUrl(project: AdoProject, runId: number): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.name)}/_testManagement/runs?_a=runCharts&runId=${runId}`;
}

/** The results of one run, with their linked bugs. */
export async function listRunResultsWithBugs(project: AdoProject, runId: number, top = 1000): Promise<PointResult[]> {
  const result = await request<{ value?: PointResult[] }>(
    projectApi(project, `test/Runs/${runId}/results?detailsToInclude=WorkItems&$top=${top}&api-version=7.1`),
  );
  return result.value || [];
}

/** The latest outcome of each test case across all test plans (Passed, Failed, NotApplicable...), from its test points. */
export async function lastTestOutcomes(project: AdoProject, testCaseIds: number[]): Promise<Map<number, string>> {
  const latest = new Map<number, { outcome: string; date: string }>();
  if (!testCaseIds.length) return new Map();
  const { points } = await queryTestPointsByTestCases(project, testCaseIds);
  for (const point of points) {
    const id = Number(point.testCase?.id);
    const outcome = String(point.outcome || "");
    if (!id || !outcome || /^(unspecified|none)$/i.test(outcome)) continue;
    const date = String(point.lastUpdatedDate || "");
    const seen = latest.get(id);
    if (!seen || date > seen.date) latest.set(id, { outcome, date });
  }
  return new Map([...latest].map(([id, entry]) => [id, entry.outcome]));
}
