import * as React from "react";
import { t } from "../i18n";
import { CardModule, Dict, rows, WorkItemRow } from "./cards";
import { PipelineRunDetailCard, PipelineRunsCard, RunDetail, RunRow } from "./cardsPipelines";
import { PullRequestDetail, PullRequestDetailCard, PullRequestRow, PullRequestsCard } from "./cardsPullRequests";
import { CapacityCard, IterationsCard, SprintReportCard } from "./cardsSprints";
import { TestPlanRow, TestPlansCard, TestPointsCard, TestResultsCard } from "./cardsTests";
import { WorkItemDetail, WorkItemDetailCard, WorkItemsCard } from "./cardsWorkItems";

export const coreCards: CardModule = {
  tools: [
    "search_work_items",
    "list_team_work_items",
    "run_query",
    "get_work_item",
    "create_work_items",
    "update_work_items",
    "list_pull_requests",
    "get_pull_request",
    "list_pipeline_runs",
    "get_pipeline_run",
    "list_test_plans",
    "get_test_points",
    "get_test_results",
    "get_team_capacity",
    "list_iterations",
    "get_sprint_report",
  ],
  render: (name, data, collapsed) => <CoreCard name={name} data={data} collapsed={collapsed} />,
};

function CoreCard({ name, data, collapsed }: { name: string; data: Dict; collapsed: boolean }): React.JSX.Element | null {
  switch (name) {
    case "search_work_items":
      return <WorkItemsCard title={t("cardWorkItems")} items={rows<WorkItemRow>(data.items)} collapsed={collapsed} />;
    case "list_team_work_items":
      return (
        <WorkItemsCard
          title={t("cardTeamWork", { team: String(data.team || "") })}
          items={rows<WorkItemRow>(data.items)}
          collapsed={collapsed}
        />
      );
    case "run_query": {
      const saved = data.savedQuery as { name?: string; url?: string } | undefined;
      return (
        <WorkItemsCard
          title={saved?.name || t("cardQueryResults")}
          items={rows<WorkItemRow>(data.items)}
          total={typeof data.count === "number" ? data.count : undefined}
          url={saved?.url}
          collapsed={collapsed}
        />
      );
    }
    case "get_work_item":
      return typeof data.id === "number" ? <WorkItemDetailCard item={data as WorkItemDetail} collapsed={collapsed} /> : null;
    case "create_work_items":
      return <WorkItemsCard title={t("cardCreated")} items={rows<WorkItemRow>(data.created)} collapsed={collapsed} />;
    case "update_work_items":
      return (
        <WorkItemsCard
          title={t("cardUpdated")}
          items={rows<WorkItemRow>(data.items)}
          total={typeof data.updatedCount === "number" ? data.updatedCount : undefined}
          collapsed={collapsed}
        />
      );
    case "get_sprint_report":
      return <SprintReportCard data={data} collapsed={collapsed} />;
    case "list_pull_requests":
      return <PullRequestsCard items={rows<PullRequestRow>(data.pullRequests)} collapsed={collapsed} />;
    case "get_pull_request":
      return typeof data.id === "number" ? <PullRequestDetailCard pr={data as unknown as PullRequestDetail} collapsed={collapsed} /> : null;
    case "list_pipeline_runs":
      return <PipelineRunsCard runs={rows<RunRow>(data.runs)} collapsed={collapsed} />;
    case "get_pipeline_run":
      return typeof data.id === "number" ? <PipelineRunDetailCard run={data as unknown as RunDetail} collapsed={collapsed} /> : null;
    case "list_test_plans":
      return <TestPlansCard plans={rows<TestPlanRow>(data.plans)} collapsed={collapsed} />;
    case "get_test_points":
      return <TestPointsCard data={data} collapsed={collapsed} />;
    case "get_test_results":
      return <TestResultsCard data={data} collapsed={collapsed} />;
    case "get_team_capacity":
      return <CapacityCard data={data} collapsed={collapsed} />;
    case "list_iterations":
      return <IterationsCard data={data} collapsed={collapsed} />;
    default:
      return null;
  }
}
