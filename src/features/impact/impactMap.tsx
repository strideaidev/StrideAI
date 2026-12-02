import * as React from "react";
import { t } from "../../i18n";
import type { ImpactedItem } from "./impact";

// The change in the middle, direct links on the inner ring and items one step further on the outer ring, each next to
// the item it was reached through. Bigger, warmer dots hit harder. Plain SVG, loaded with the cards.

const WIDTH = 520;
const HEIGHT = 290;
const INNER = 92;
const OUTER = 150;
const MAX_INNER = 24;
const MAX_OUTER = 40;
/** Level 1 to 5, cool to warm. */
export const LEVEL_COLORS = ["#8a8886", "#2f7ed8", "#e8a200", "#e8590c", "#d13438"];

interface Placed {
  item: ImpactedItem;
  x: number;
  y: number;
  angle: number;
}

/**
 * Where the outer items sit, given the angle of the inner item each hangs from (undefined when that one isn't drawn)
 * and how many inner items there are. A sparse ring fans each parent's items out around the parent, every one in its
 * own place inside the parent's share of the circle; a busy ring, or one with items whose parent isn't drawn, spreads
 * them evenly in the order given. No two items get the same angle.
 */
export function outerAngles(parents: (number | undefined)[], innerCount: number): number[] {
  const count = parents.length;
  const fan = innerCount > 0 && count <= innerCount && parents.every((angle) => angle !== undefined);
  if (!fan) {
    const first = parents.find((angle) => angle !== undefined) ?? -Math.PI / 2;
    return parents.map((_, index) => first + (index * 2 * Math.PI) / Math.max(1, count));
  }
  const sector = (2 * Math.PI) / innerCount;
  const siblings = new Map<number, number>();
  for (const angle of parents) siblings.set(angle as number, (siblings.get(angle as number) || 0) + 1);
  const taken = new Map<number, number>();
  return parents.map((angle) => {
    const parent = angle as number;
    const total = siblings.get(parent) || 1;
    const position = taken.get(parent) || 0;
    taken.set(parent, position + 1);
    // A lone item sits just beside its parent's spoke so its line stays visible; more fan out evenly around it.
    const step = Math.min(0.24, sector / (total + 1));
    return total === 1 ? parent + Math.min(0.12, sector / 4) : parent + (position - (total - 1) / 2) * step;
  });
}

const levelOf = (item: ImpactedItem) => Math.max(1, Math.min(5, Math.round(Number(item.level) || 1)));

export function ImpactMap({
  roots,
  items,
  kindLabel,
}: {
  roots: number[];
  items: ImpactedItem[];
  kindLabel: (item: ImpactedItem) => string;
}): React.JSX.Element | null {
  if (!items.length || !roots.length) return null;
  const cx = WIDTH / 2;
  const cy = HEIGHT / 2;
  const byLevel = (a: ImpactedItem, b: ImpactedItem) => levelOf(b) - levelOf(a) || a.id - b.id;
  const inner = items
    .filter((item) => item.distance === 1)
    .sort(byLevel)
    .slice(0, MAX_INNER);
  const at = (radius: number, angle: number) => ({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius * 0.78 });
  const placedInner: Placed[] = inner.map((item, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / inner.length;
    return { item, angle, ...at(INNER, angle) };
  });
  const innerById = new Map(placedInner.map((entry) => [entry.item.id, entry]));
  // Outer items sit in the order of the inner item they hang from, so their lines don't cross the map.
  const outer = items
    .filter((item) => item.distance === 2)
    .sort((a, b) => (innerById.get(a.from ?? -1)?.angle ?? 9) - (innerById.get(b.from ?? -1)?.angle ?? 9) || byLevel(a, b))
    .slice(0, MAX_OUTER);
  const placedOuter: Placed[] = outerAngles(
    outer.map((item) => innerById.get(item.from ?? -1)?.angle),
    placedInner.length,
  ).map((angle, index) => ({ item: outer[index], angle, ...at(OUTER, angle) }));
  const hidden = items.length - placedInner.length - placedOuter.length;
  const labels = placedInner.length + placedOuter.length <= 28;
  const node = (entry: Placed) => {
    const level = levelOf(entry.item);
    const radius = 4 + level * 1.6;
    const right = entry.x >= cx;
    return (
      <g key={entry.item.id} className="impact-node">
        <title>{`#${entry.item.id} ${entry.item.title}\n${kindLabel(entry.item)} · ${t("impactLevel", { level })}`}</title>
        <circle cx={entry.x} cy={entry.y} r={radius} fill={LEVEL_COLORS[level - 1]} />
        {labels && (
          <text x={entry.x + (right ? radius + 3 : -radius - 3)} y={entry.y + 3} textAnchor={right ? "start" : "end"}>
            #{entry.item.id}
          </text>
        )}
      </g>
    );
  };
  return (
    <figure className="impact-figure">
      <svg className="impact-map" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={t("impactMap")}>
        <ellipse className="impact-ring" cx={cx} cy={cy} rx={INNER} ry={INNER * 0.78} />
        {placedOuter.length > 0 && <ellipse className="impact-ring" cx={cx} cy={cy} rx={OUTER} ry={OUTER * 0.78} />}
        {placedInner.map((entry) => (
          <line key={entry.item.id} className="impact-edge" x1={cx} y1={cy} x2={entry.x} y2={entry.y} />
        ))}
        {placedOuter.map((entry) => {
          const parent = innerById.get(entry.item.from ?? -1);
          return (
            <line
              key={entry.item.id}
              className="impact-edge far"
              x1={parent ? parent.x : cx}
              y1={parent ? parent.y : cy}
              x2={entry.x}
              y2={entry.y}
            />
          );
        })}
        {placedOuter.map(node)}
        {placedInner.map(node)}
        <g className="impact-map-root">
          <circle cx={cx} cy={cy} r={18} />
          <text x={cx} y={cy + 4} textAnchor="middle">
            {roots.length === 1 ? `#${roots[0]}` : roots.length}
          </text>
        </g>
      </svg>
      <figcaption className="hint">
        {t("impactMapHint")}
        {hidden > 0 ? ` +${hidden}` : ""}
      </figcaption>
    </figure>
  );
}
