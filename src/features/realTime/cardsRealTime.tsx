// The real time card loads in its own chunk the first time it shows, so the pages that only might show it stay small.
import * as React from "react";
import type { CardModule } from "../../chat/cards";
import { t } from "../../i18n";
import { GET_REAL_TIME } from "./definitions";
import type { RealTimeResult } from "./loadRealTime";

const RealTimeCard = React.lazy(() =>
  import(/* webpackChunkName: "real-time-card" */ "./realTimeView").then((module) => ({ default: module.RealTimeCard })),
);

// Checked here rather than imported, so the card's code stays out of the first load.
const isRealTime = (value: unknown): value is RealTimeResult =>
  !!value &&
  typeof value === "object" &&
  Array.isArray((value as Partial<RealTimeResult>).items) &&
  !!(value as Partial<RealTimeResult>).phases &&
  !!(value as Partial<RealTimeResult>).calendar;

export const realTimeCards: CardModule = {
  tools: [GET_REAL_TIME],
  render: (name, data) =>
    name === GET_REAL_TIME && isRealTime(data) ? (
      <React.Suspense fallback={<p role="status">{t("loading")}</p>}>
        <RealTimeCard data={data} />
      </React.Suspense>
    ) : null,
};
