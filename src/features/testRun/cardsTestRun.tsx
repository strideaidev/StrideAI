// The test runner card loads in its own chunk the first time someone opens it, so the pages that only might show it stay small.
import * as React from "react";
import type { CardModule } from "../../chat/cards";
import { t } from "../../i18n";
import { RUN_TESTS } from "./definitions";
import type { RunnerData } from "./runner";

const RunnerCard = React.lazy(() => import("./runView").then((module) => ({ default: module.RunnerCard })));

// Checked here rather than imported, so the runner's code stays out of the first load.
const isRunnerData = (value: unknown): value is RunnerData =>
  !!value && typeof value === "object" && !!(value as Partial<RunnerData>).item && Array.isArray((value as Partial<RunnerData>).cases);

export const testRunCards: CardModule = {
  tools: [RUN_TESTS],
  render: (name, data) =>
    name === RUN_TESTS && isRunnerData(data) ? (
      <React.Suspense fallback={<p role="status">{t("loading")}</p>}>
        <RunnerCard data={data} />
      </React.Suspense>
    ) : null,
};
