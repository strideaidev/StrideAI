import * as React from "react";

// A radar of scores from 0 to `max`, drawn in SVG: the current shape filled, an earlier shape dashed behind it and a
// target ring dotted, so progress and the weak spots read without numbers. Loaded with the cards, not at chat start.

export interface RadarAxis {
  id: string;
  label: string;
  value: number;
  /** Does not apply: drawn at the centre with a hollow point and left out of the shape's meaning. */
  na?: boolean;
}

export const SCORE_COLORS = ["#d13438", "#e8a200", "#2f7ed8", "#2e8b57"];

interface RadarProps {
  axes: RadarAxis[];
  max: number;
  /** An earlier value per axis (same order), drawn dashed; -1 or undefined where it did not apply or wasn't scored. */
  ghost?: (number | undefined)[];
  /** A ring at this value, such as "fair on everything". */
  target?: number;
  selected?: string;
  onSelect?: (id: string) => void;
  label: string;
  /** Formats a value for the point's tooltip. */
  format: (value: number, axis: RadarAxis) => string;
}

const WIDTH = 460;
const HEIGHT = 300;
const RADIUS = 96;
const LABEL_MAX = 18;

const short = (text: string) => (text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1)}…` : text);

export function RadarChart({ axes, max, ghost, target, selected, onSelect, label, format }: RadarProps): React.JSX.Element | null {
  const count = axes.length;
  if (count < 3) return null;
  const cx = WIDTH / 2;
  const cy = HEIGHT / 2;
  const angle = (index: number) => -Math.PI / 2 + (index * 2 * Math.PI) / count;
  const point = (index: number, value: number): [number, number] => {
    const share = Math.max(0, Math.min(max, value)) / max;
    return [cx + Math.cos(angle(index)) * RADIUS * share, cy + Math.sin(angle(index)) * RADIUS * share];
  };
  /** Labels sit just outside the outer ring, clear of a point on it. */
  const labelAt = (index: number): [number, number] => [
    cx + Math.cos(angle(index)) * (RADIUS + 16),
    cy + Math.sin(angle(index)) * (RADIUS + 16),
  ];
  const polygon = (values: number[]) =>
    values
      .map((value, index) =>
        point(index, value)
          .map((n) => n.toFixed(1))
          .join(","),
      )
      .join(" ");
  const rings = Array.from({ length: max }, (_, index) => index + 1);
  const ghostValues = ghost && ghost.some((value) => typeof value === "number" && value >= 0) ? ghost : undefined;
  return (
    <svg className="radar" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label}>
      {rings.map((ring) => (
        <polygon key={ring} className="radar-ring" points={polygon(axes.map(() => ring))} />
      ))}
      {axes.map((axis, index) => {
        const [x, y] = point(index, max);
        return <line key={axis.id} className="radar-spoke" x1={cx} y1={cy} x2={x} y2={y} />;
      })}
      {rings.map((ring) => {
        const [x, y] = point(0, ring);
        return (
          <text key={ring} className="radar-tick" x={x + 4} y={y + 3}>
            {ring}
          </text>
        );
      })}
      {target !== undefined && <polygon className="radar-target" points={polygon(axes.map(() => target))} />}
      {ghostValues && <polygon className="radar-ghost" points={polygon(ghostValues.map((value) => (value && value > 0 ? value : 0)))} />}
      <polygon className="radar-shape" points={polygon(axes.map((axis) => (axis.na ? 0 : axis.value)))} />
      {axes.map((axis, index) => {
        const [x, y] = point(index, axis.na ? 0 : Math.max(axis.value, 0.12));
        const [lx, ly] = labelAt(index);
        const anchor = Math.abs(lx - cx) < 8 ? "middle" : lx > cx ? "start" : "end";
        const active = selected === axis.id;
        const select = onSelect ? () => onSelect(axis.id) : undefined;
        return (
          <g key={axis.id} className={`radar-axis${active ? " active" : ""}${axis.na ? " na" : ""}`} onClick={select}>
            <title>{`${axis.label}: ${format(axis.value, axis)}`}</title>
            {!axis.na && (
              <circle cx={x} cy={y} r={active ? 6.5 : 5} fill={SCORE_COLORS[Math.max(0, Math.min(3, Math.round(axis.value)))]} />
            )}
            <text className="radar-label" x={lx} y={ly + (ly > cy + 4 ? 10 : ly < cy - 4 ? -2 : 4)} textAnchor={anchor}>
              {short(axis.label)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
