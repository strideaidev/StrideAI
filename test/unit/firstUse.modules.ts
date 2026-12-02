// Each core tool module twice: as the page loads it (definitions now, code on first use) and as its code file exports it.
import type { ToolModule } from "../../src/assistant/toolkit";
import { workItemTools as workItemsOnPage } from "../../src/assistant/tools/definitions/workItems";
import { workItemTools as workItemsCode } from "../../src/assistant/tools/workItems";
import { sprintTools as sprintsOnPage } from "../../src/assistant/tools/definitions/sprints";
import { sprintTools as sprintsCode } from "../../src/assistant/tools/sprints";
import { codeTools as codeOnPage } from "../../src/assistant/tools/definitions/code";
import { codeTools as codeCode } from "../../src/assistant/tools/code";
import { memoryTools as memoryOnPage } from "../../src/assistant/tools/definitions/memory";
import { memoryTools as memoryCode } from "../../src/assistant/tools/memory";
import { testTools as testsOnPage } from "../../src/assistant/tools/definitions/tests";
import { testTools as testsCode } from "../../src/assistant/tools/tests";
import { pullRequestTools as pullRequestsOnPage } from "../../src/assistant/tools/definitions/pullRequests";
import { pullRequestTools as pullRequestsCode } from "../../src/assistant/tools/pullRequests";
import { pipelineTools as pipelinesOnPage } from "../../src/assistant/tools/definitions/pipelines";
import { pipelineTools as pipelinesCode } from "../../src/assistant/tools/pipelines";
import { backlogTools as backlogOnPage } from "../../src/assistant/tools/definitions/backlog";
import { backlogTools as backlogCode } from "../../src/assistant/tools/backlog";
import { wikiTools as wikiOnPage } from "../../src/assistant/tools/definitions/wiki";
import { wikiTools as wikiCode } from "../../src/assistant/tools/wiki";
import { gitTools as gitOnPage } from "../../src/assistant/tools/definitions/git";
import { gitTools as gitCode } from "../../src/assistant/tools/git";
import { pipelineInsightTools as pipelineInsightsOnPage } from "../../src/assistant/tools/definitions/pipelineInsights";
import { pipelineInsightTools as pipelineInsightsCode } from "../../src/assistant/tools/pipelineInsights";

export const CORE: { name: string; onPage: ToolModule; code: ToolModule }[] = [
  { name: "workItems", onPage: workItemsOnPage, code: workItemsCode },
  { name: "sprints", onPage: sprintsOnPage, code: sprintsCode },
  { name: "code", onPage: codeOnPage, code: codeCode },
  { name: "memory", onPage: memoryOnPage, code: memoryCode },
  { name: "tests", onPage: testsOnPage, code: testsCode },
  { name: "pullRequests", onPage: pullRequestsOnPage, code: pullRequestsCode },
  { name: "pipelines", onPage: pipelinesOnPage, code: pipelinesCode },
  { name: "backlog", onPage: backlogOnPage, code: backlogCode },
  { name: "wiki", onPage: wikiOnPage, code: wikiCode },
  { name: "git", onPage: gitOnPage, code: gitCode },
  { name: "pipelineInsights", onPage: pipelineInsightsOnPage, code: pipelineInsightsCode },
];
