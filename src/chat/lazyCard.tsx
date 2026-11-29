import * as React from "react";
import { ErrorBoundary } from "./errorBoundary";

// The card components and the charts behind them load in their own chunk the first time a tool result arrives,
// which is after a model round trip, so the chat page itself stays small.
const LoadedCard = React.lazy(() =>
  import(/* webpackChunkName: "cards" */ "./resultCard").then((module) => ({ default: module.ResultCard })),
);

export function ResultCard(props: { name: string; content: string; collapsed: boolean }): React.JSX.Element {
  return (
    <ErrorBoundary label={props.name}>
      <React.Suspense fallback={<div className="card card-loading" aria-busy="true" />}>
        <LoadedCard {...props} />
      </React.Suspense>
    </ErrorBoundary>
  );
}
