// The Inspect bug card loads in its own chunk the first time it shows, so pages that only might show it stay small.
import * as React from "react";
import type { CardModule } from "../../chat/cards";
import { t } from "../../i18n";
import { INSPECT_BUG } from "../oneClick/definitions";

const InspectCard = React.lazy(() =>
  import(/* webpackChunkName: "inspect-card" */ "./inspectView").then((module) => ({ default: module.InspectCard })),
);

export const inspectCards: CardModule = {
  tools: [INSPECT_BUG],
  render: (name, data) =>
    name === INSPECT_BUG && typeof data.rootCause === "string" && Array.isArray(data.places) ? (
      <React.Suspense fallback={<p role="status">{t("loading")}</p>}>
        <InspectCard data={data} />
      </React.Suspense>
    ) : null,
};
