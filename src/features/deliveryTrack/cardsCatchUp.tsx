// The Catch me up and Delivery cards load in their own chunks the first time they show, so the pages that only might
// show them stay small.
import * as React from "react";
import type { CardModule } from "../../chat/cards";
import { t } from "../../i18n";
import { CATCH_ME_UP, GET_DELIVERY } from "./definitions";
import type { CatchUpResult } from "./loadCatchUp";
import type { DeliveryResult } from "./loadDelivery";

const CatchUpCard = React.lazy(() =>
  import(/* webpackChunkName: "catch-up-card" */ "./catchUpView").then((module) => ({ default: module.CatchUpCard })),
);
const DeliveryCard = React.lazy(() =>
  import(/* webpackChunkName: "delivery-card" */ "./deliveryView").then((module) => ({ default: module.DeliveryCard })),
);

// Checked here rather than imported, so the cards' code stays out of the first load.
const isCatchUp = (value: unknown): value is CatchUpResult =>
  !!value &&
  typeof value === "object" &&
  Array.isArray((value as Partial<CatchUpResult>).fields) &&
  Array.isArray((value as Partial<CatchUpResult>).comments) &&
  typeof (value as Partial<CatchUpResult>).since === "string";

const isDelivery = (value: unknown): value is DeliveryResult =>
  !!value &&
  typeof value === "object" &&
  Array.isArray((value as Partial<DeliveryResult>).items) &&
  Array.isArray((value as Partial<DeliveryResult>).environments) &&
  !!(value as Partial<DeliveryResult>).root;

const loading = <p role="status">{t("loading")}</p>;

export const catchUpCards: CardModule = {
  tools: [CATCH_ME_UP, GET_DELIVERY],
  render: (name, data) =>
    name === CATCH_ME_UP && isCatchUp(data) ? (
      <React.Suspense fallback={loading}>
        <CatchUpCard data={data} />
      </React.Suspense>
    ) : name === GET_DELIVERY && isDelivery(data) ? (
      <React.Suspense fallback={loading}>
        <DeliveryCard data={data} />
      </React.Suspense>
    ) : null,
};
