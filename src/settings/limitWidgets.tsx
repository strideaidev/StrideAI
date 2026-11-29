import * as React from "react";

export function meter(ratio: number): React.JSX.Element {
  return (
    <span className={`limit-meter ${ratio >= 1 ? "reached" : ratio >= 0.8 ? "warning" : ""}`}>
      <span className="bar">
        <span style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </span>
      {Math.floor(ratio * 100)}%
    </span>
  );
}

export function positiveNumber(value: string): number | undefined {
  const parsed = Number(value);
  return value.trim() && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}
