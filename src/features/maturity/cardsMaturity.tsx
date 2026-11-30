// The maturity card loads in its own chunk the first time it shows, so the pages that only might show it stay small.
import * as React from "react";
import type { CardModule } from "../../chat/cards";
import { t } from "../../i18n";
import { GET_MATURITY } from "./definitions";
import type { MaturityResult } from "./loadMaturity";

const MaturityCard = React.lazy(() =>
  import(/* webpackChunkName: "maturity-card" */ "./maturityView").then((module) => ({ default: module.MaturityCard })),
);

// Checked here rather than imported, so the card's code stays out of the first load.
const isMaturity = (value: unknown): value is MaturityResult =>
  !!value &&
  typeof value === "object" &&
  Array.isArray((value as Partial<MaturityResult>).dimensions) &&
  Array.isArray((value as Partial<MaturityResult>).trend) &&
  !!(value as Partial<MaturityResult>).unit;

export const maturityCards: CardModule = {
  tools: [GET_MATURITY],
  render: (name, data) =>
    name === GET_MATURITY && isMaturity(data) ? (
      <React.Suspense fallback={<p role="status">{t("loading")}</p>}>
        <MaturityCard data={data} />
      </React.Suspense>
    ) : null,
};
