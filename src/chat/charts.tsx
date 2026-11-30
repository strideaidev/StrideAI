import * as React from "react";
import { t } from "../i18n";
import { friendlyText } from "./friendlyError";
import { safeHref } from "../lib/safeUrl";
import { IconClose, IconDownload, IconExpand, IconImage, IconInfo, IconPin } from "./icons";

export { PinActionsContext, PinTargetContext } from "./pinContext";
export type { PinActions, PinTarget } from "./pinContext";
import { PinActions, PinActionsContext, PinTarget, PinTargetContext } from "./pinContext";

function PinPanel({
  target,
  title,
  actions,
  onClose,
}: {
  target: PinTarget;
  title: string;
  actions: PinActions;
  onClose: () => void;
}): React.JSX.Element {
  const [boards, setBoards] = React.useState<string[]>([]);
  const [board, setBoard] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<{ board: string; url: string }>();
  const [error, setError] = React.useState("");
  const listId = `boards-${React.useId()}`;
  React.useEffect(() => {
    let active = true;
    void actions
      .boards()
      .then((names) => {
        if (!active) return;
        setBoards(names);
        setBoard((current) => current || names[0] || t("pinDefaultBoard"));
      })
      .catch(() => {
        if (active) setBoard((current) => current || t("pinDefaultBoard"));
      });
    return () => {
      active = false;
    };
  }, [actions]);
  const pin = async () => {
    setBusy(true);
    setError("");
    try {
      const url = await actions.pin(target, title, board);
      setDone({ board: board.trim(), url });
    } catch (reason) {
      setError(friendlyText(reason));
    } finally {
      setBusy(false);
    }
  };
  if (done) {
    return (
      <div className="pin-panel" role="status">
        <span>{t("pinDone", { board: done.board })}</span>
        <a href={done.url} target="_top">
          {t("pinOpenBoards")}
        </a>
        <button type="button" className="link-button" onClick={onClose}>
          {t("pinClose")}
        </button>
      </div>
    );
  }
  return (
    <div className="pin-panel">
      <label htmlFor={`${listId}-input`}>{t("pinBoard")}</label>
      <input
        id={`${listId}-input`}
        className="input compact-input"
        list={listId}
        value={board}
        maxLength={60}
        onChange={(event) => setBoard(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && board.trim()) void pin();
        }}
      />
      <datalist id={listId}>
        {boards.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <button type="button" className="btn btn-primary btn-small" disabled={busy || !board.trim()} onClick={() => void pin()}>
        {t("pinVerb")}
      </button>
      <button type="button" className="link-button" onClick={onClose}>
        {t("pinCancel")}
      </button>
      <span className="hint">{t("pinHint")}</span>
      {error && (
        <span className="pin-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export const SERIES_COLORS = ["#1f8a73", "#3b82c4", "#e8a200", "#c4314b", "#7b61c9", "#2a9d8f", "#d2691e", "#6b7280"];

export const colorAt = (index: number): string => SERIES_COLORS[index % SERIES_COLORS.length];

/** The element's width, kept up to date when it resizes, so charts redraw instead of stretching. */
/**
 * An element's width in CSS pixels of its own layout. StrideAI zooms its pages with CSS zoom, and under zoom
 * getBoundingClientRect() gives the zoomed size on screen, which drew charts wider than their card. clientWidth stays in
 * layout pixels.
 */
export function layoutWidth(element: HTMLElement): number {
  return element.clientWidth || element.getBoundingClientRect().width / (zoomOf(element) || 1);
}

/** How many screen pixels one layout pixel of this element takes: the CSS zoom, 1 without it. */
export function zoomOf(element: Element): number {
  const rect = element.getBoundingClientRect();
  const layout = element instanceof HTMLElement ? element.offsetWidth : 0;
  return layout > 0 && rect.width > 0 ? rect.width / layout : 1;
}

/** The pointer's x inside an element in layout pixels, so pointer math matches what was drawn at any zoom. */
export function pointerX(event: { clientX: number }, element: Element, width: number): number {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && width > 0 ? ((event.clientX - rect.left) * width) / rect.width : event.clientX - rect.left;
}

export function useWidth(ref: React.RefObject<HTMLElement | null>, fallback = 600, min = 240): number {
  const [width, setWidth] = React.useState(fallback);
  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const update = () => setWidth(Math.max(min, Math.floor(layoutWidth(element))));
    update();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, min]);
  return width;
}

function niceNumber(value: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const fraction = value / magnitude;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10) * magnitude;
}

/** A rounded axis maximum with four equal steps. */
export function axisScale(maximum: number): { max: number; step: number } {
  if (!(maximum > 0)) return { max: 4, step: 1 };
  const step = niceNumber(maximum / 4);
  return { max: step * 4, step };
}

const shorten = (text: string, chars: number) => (text.length > chars ? `${text.slice(0, Math.max(1, chars - 1))}…` : text);

interface LegendItem {
  label: string;
  color: string;
  dashed?: boolean;
}

function Legend({ items }: { items: LegendItem[] }): React.JSX.Element | null {
  if (items.length < 2) return null;
  return (
    <div className="chart-legend">
      {items.map((item) => (
        <span key={item.label}>
          <i
            className={item.dashed ? "dashed" : undefined}
            style={{ borderColor: item.color, background: item.dashed ? "transparent" : item.color }}
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}

export interface LineSeries {
  name: string;
  values: (number | null)[];
  color?: string;
  dashed?: boolean;
  area?: boolean;
}

interface LineChartProps {
  labels: string[];
  series: LineSeries[];
  format: (value: number) => string;
  height?: number;
  /** A horizontal line such as a budget or a limit. */
  reference?: { value: number; label: string };
  /** Vertical lines at label positions, such as today or a target date. */
  markers?: { index: number; label: string; tone?: "bad" }[];
}

export function LineChart({ labels, series, format, height = 220, reference, markers }: LineChartProps): React.JSX.Element {
  const box = React.useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const [hover, setHover] = React.useState<number>();
  const left = 60;
  const right = 16;
  const top = 14;
  const bottom = 26;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const values = series.flatMap((line) => line.values.filter((value): value is number => value !== null));
  const { max, step } = axisScale(Math.max(0, reference?.value || 0, ...values));
  const count = Math.max(labels.length, 1);
  const x = (index: number) => left + (count === 1 ? plotWidth / 2 : (index * plotWidth) / (count - 1));
  const y = (value: number) => top + plotHeight - (value / max) * plotHeight;
  const every = Math.max(1, Math.ceil(count / Math.max(2, Math.floor(plotWidth / 56))));
  const colors = series.map((line, index) => line.color || colorAt(index));

  const linePath = (points: (number | null)[]) => {
    let path = "";
    let drawing = false;
    points.forEach((value, index) => {
      if (value === null) {
        drawing = false;
        return;
      }
      path += `${drawing ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)}`;
      drawing = true;
    });
    return path;
  };
  const areaPath = (points: (number | null)[]) => {
    const indexes = points.map((value, index) => (value === null ? -1 : index)).filter((index) => index >= 0);
    if (indexes.length < 2) return "";
    const first = indexes[0];
    const last = indexes[indexes.length - 1];
    return `${linePath(points.slice(0, last + 1))}L${x(last).toFixed(1)},${y(0).toFixed(1)}L${x(first).toFixed(1)},${y(0).toFixed(1)}Z`;
  };
  const onMove = (event: React.MouseEvent<SVGSVGElement>) => {
    const index = Math.round(((pointerX(event, event.currentTarget, width) - left) / plotWidth) * (count - 1));
    setHover(index >= 0 && index < count ? index : undefined);
  };

  return (
    <div className="chart" ref={box}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={series.map((line) => line.name).join(", ")}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(undefined)}
      >
        {[0, 1, 2, 3, 4].map((tick) => (
          <g key={tick}>
            <line className="chart-grid" x1={left} x2={width - right} y1={y(tick * step)} y2={y(tick * step)} />
            <text className="chart-axis" x={left - 8} y={y(tick * step) + 4} textAnchor="end">
              {format(tick * step)}
            </text>
          </g>
        ))}
        {labels.map((label, index) =>
          index === count - 1 || (index % every === 0 && count - 1 - index >= every / 2) ? (
            <text key={index} className="chart-axis" x={x(index)} y={height - 8} textAnchor="middle">
              {label}
            </text>
          ) : null,
        )}
        {reference && (
          <g>
            <line className="chart-reference" x1={left} x2={width - right} y1={y(reference.value)} y2={y(reference.value)} />
            <text className="chart-reference-label" x={width - right} y={y(reference.value) - 6} textAnchor="end">
              {reference.label}
            </text>
          </g>
        )}
        {(markers || [])
          .filter((marker) => marker.index >= 0 && marker.index < count)
          .map((marker) => (
            <g key={`${marker.label}-${marker.index}`} className={`chart-vmarker ${marker.tone || ""}`}>
              <line x1={x(marker.index)} x2={x(marker.index)} y1={top} y2={top + plotHeight} />
              <text
                x={x(marker.index) + (x(marker.index) > width - 90 ? -4 : 4)}
                y={top + 10}
                textAnchor={x(marker.index) > width - 90 ? "end" : "start"}
              >
                {marker.label}
              </text>
            </g>
          ))}
        {series.map((line, index) =>
          line.area ? (
            <path key={`area-${line.name}`} d={areaPath(line.values)} fill={colors[index]} fillOpacity={0.1} stroke="none" />
          ) : null,
        )}
        {series.map((line, index) => (
          <path
            key={line.name}
            d={linePath(line.values)}
            fill="none"
            stroke={colors[index]}
            strokeWidth={2.2}
            strokeDasharray={line.dashed ? "6 5" : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {hover !== undefined && <line className="chart-cursor" x1={x(hover)} x2={x(hover)} y1={top} y2={top + plotHeight} />}
        {hover !== undefined &&
          series.map((line, index) => {
            const value = line.values[hover];
            return value === null || value === undefined ? null : (
              <circle key={line.name} cx={x(hover)} cy={y(value)} r={3.5} fill={colors[index]} />
            );
          })}
      </svg>
      {hover !== undefined && (
        <div className="chart-tip" style={{ left: Math.max(4, Math.min(x(hover) + 12, width - 190)) }}>
          <strong>{labels[hover]}</strong>
          {series.map((line, index) => {
            const value = line.values[hover];
            return value === null || value === undefined ? null : (
              <span key={line.name}>
                <i style={{ background: colors[index] }} />
                {line.name}: {format(value)}
              </span>
            );
          })}
        </div>
      )}
      <Legend items={series.map((line, index) => ({ label: line.name, color: colors[index], dashed: line.dashed }))} />
    </div>
  );
}

export interface BarRow {
  label: string;
  value: number;
  /** Text after the bar; the formatted value when empty. */
  display?: string;
  color?: string;
  /** A thin marker on the bar, for example the forecast at month end. */
  marker?: number;
}

interface BarChartProps {
  rows: BarRow[];
  format: (value: number) => string;
  /** The value of a full bar; the largest value when empty. */
  max?: number;
  /** A vertical line across all bars, such as 100% of a limit. */
  guide?: { value: number; label: string };
  markerLabel?: string;
}

export function BarChart({ rows, format, max, guide, markerLabel }: BarChartProps): React.JSX.Element {
  const box = React.useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const rowHeight = 30;
  const labelWidth = Math.min(260, Math.round(width * 0.34));
  const longest = Math.max(4, ...rows.map((row) => (row.display || format(row.value)).length));
  const valueWidth = Math.min(Math.round(width * 0.3), Math.round(longest * 7.4) + 12);
  const plotWidth = Math.max(40, width - labelWidth - valueWidth - 16);
  const top = Math.max(max || 0, guide?.value || 0, ...rows.map((row) => Math.max(row.value, row.marker || 0))) || 1;
  const x = (value: number) => labelWidth + 8 + (Math.max(0, value) / top) * plotWidth;
  const height = rows.length * rowHeight + (guide ? 18 : 4);
  const chars = Math.max(6, Math.floor(labelWidth / 7));
  return (
    <div className="chart" ref={box}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={rows.map((row) => `${row.label}: ${row.display || format(row.value)}`).join("; ")}
      >
        {rows.map((row, index) => {
          const middle = index * rowHeight + rowHeight / 2;
          return (
            <g key={`${row.label}-${index}`}>
              <title>{`${row.label}: ${row.display || format(row.value)}`}</title>
              <text className="chart-label" x={0} y={middle + 4}>
                {shorten(row.label, chars)}
              </text>
              <rect className="chart-track" x={labelWidth + 8} y={middle - 7} width={plotWidth} height={14} rx={4} />
              <rect
                x={labelWidth + 8}
                y={middle - 7}
                width={Math.max(row.value > 0 ? 2 : 0, x(row.value) - labelWidth - 8)}
                height={14}
                rx={4}
                fill={row.color || colorAt(0)}
              />
              {row.marker !== undefined && (
                <line className="chart-marker" x1={x(row.marker)} x2={x(row.marker)} y1={middle - 10} y2={middle + 10} />
              )}
              <text className="chart-value" x={width - 4} y={middle + 4} textAnchor="end">
                {row.display || format(row.value)}
              </text>
            </g>
          );
        })}
        {guide && (
          <g>
            <line className="chart-reference" x1={x(guide.value)} x2={x(guide.value)} y1={0} y2={rows.length * rowHeight} />
            <text className="chart-reference-label" x={x(guide.value)} y={height - 3} textAnchor="middle">
              {guide.label}
            </text>
          </g>
        )}
      </svg>
      {markerLabel && rows.some((row) => row.marker !== undefined) && (
        <div className="chart-legend">
          <span>
            <i className="marker" />
            {markerLabel}
          </span>
        </div>
      )}
    </div>
  );
}

interface DonutProps {
  slices: { label: string; value: number; color?: string }[];
  format: (value: number) => string;
  /** Text under the total in the middle. */
  caption: string;
}

export function DonutChart({ slices, format, caption }: DonutProps): React.JSX.Element {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="chart donut">
      <svg
        width={160}
        height={160}
        viewBox="0 0 160 160"
        role="img"
        aria-label={slices.map((slice) => `${slice.label}: ${format(slice.value)}`).join("; ")}
      >
        <circle className="chart-track-ring" cx={80} cy={80} r={radius} fill="none" strokeWidth={22} />
        {total > 0 &&
          slices.map((slice, index) => {
            const length = (slice.value / total) * circumference;
            const dash = (
              <circle
                key={slice.label}
                cx={80}
                cy={80}
                r={radius}
                fill="none"
                stroke={slice.color || colorAt(index)}
                strokeWidth={22}
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 80 80)"
              >
                <title>{`${slice.label}: ${format(slice.value)}`}</title>
              </circle>
            );
            offset += length;
            return dash;
          })}
        <text className="chart-total" x={80} y={80} textAnchor="middle">
          {format(total)}
        </text>
        <text className="chart-axis" x={80} y={98} textAnchor="middle">
          {caption}
        </text>
      </svg>
      <ul className="donut-legend">
        {slices.map((slice, index) => (
          <li key={slice.label}>
            <i style={{ background: slice.color || colorAt(index) }} />
            <span className="grow">{slice.label}</span>
            <span className="muted-inline">
              {format(slice.value)} · {total ? Math.round((slice.value / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface HeatmapProps {
  rows: string[];
  columns: string[];
  values: number[][];
  format: (value: number) => string;
}

export function Heatmap({ rows, columns, values, format }: HeatmapProps): React.JSX.Element {
  const box = React.useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const labelWidth = 44;
  const cell = Math.max(8, Math.floor((width - labelWidth) / columns.length));
  const cellHeight = 20;
  const max = Math.max(1, ...values.flat());
  return (
    <div className="chart" ref={box}>
      <svg width={labelWidth + cell * columns.length} height={rows.length * cellHeight + 22} role="img" aria-label={rows.join(", ")}>
        {rows.map((row, rowIndex) => (
          <g key={row}>
            <text className="chart-axis" x={0} y={rowIndex * cellHeight + 14}>
              {row}
            </text>
            {columns.map((column, columnIndex) => {
              const value = values[rowIndex]?.[columnIndex] || 0;
              return (
                <rect
                  key={column}
                  x={labelWidth + columnIndex * cell}
                  y={rowIndex * cellHeight}
                  width={cell - 2}
                  height={cellHeight - 2}
                  rx={3}
                  className={value ? undefined : "chart-track"}
                  fill={value ? colorAt(0) : undefined}
                  fillOpacity={value ? 0.15 + 0.85 * (value / max) : undefined}
                >
                  <title>{`${row} ${column}: ${format(value)}`}</title>
                </rect>
              );
            })}
          </g>
        ))}
        {columns.map((column, index) =>
          index % 3 === 0 ? (
            <text key={column} className="chart-axis" x={labelWidth + index * cell} y={rows.length * cellHeight + 14}>
              {column}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}

interface ColumnChartProps {
  labels: string[];
  values: number[];
  format: (value: number) => string;
  height?: number;
  /** A horizontal line such as the average. */
  reference?: { value: number; label: string };
  /** A shaded range such as the lowest to highest of recent sprints. */
  band?: { low: number; high: number; label: string };
  color?: string;
}

export function ColumnChart({ labels, values, format, height = 200, reference, band, color }: ColumnChartProps): React.JSX.Element {
  const box = React.useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const [hover, setHover] = React.useState<number>();
  const left = 44;
  const right = 12;
  const top = 12;
  const bottom = 26;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const count = Math.max(1, values.length);
  const { max, step } = axisScale(Math.max(0, reference?.value || 0, band?.high || 0, ...values));
  const slot = plotWidth / count;
  const barWidth = Math.max(3, Math.min(42, slot * 0.66));
  const x = (index: number) => left + slot * index + slot / 2;
  const y = (value: number) => top + plotHeight - (Math.max(0, value) / max) * plotHeight;
  const every = Math.max(1, Math.ceil(count / Math.max(2, Math.floor(plotWidth / 64))));
  const chars = Math.max(4, Math.floor((slot * every) / 7));
  return (
    <div className="chart" ref={box}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={labels.map((label, index) => `${label}: ${format(values[index])}`).join("; ")}
        onMouseLeave={() => setHover(undefined)}
      >
        {[0, 1, 2, 3, 4].map((tick) => (
          <g key={tick}>
            <line className="chart-grid" x1={left} x2={width - right} y1={y(tick * step)} y2={y(tick * step)} />
            <text className="chart-axis" x={left - 8} y={y(tick * step) + 4} textAnchor="end">
              {format(tick * step)}
            </text>
          </g>
        ))}
        {band && (
          <rect className="chart-band" x={left} y={y(band.high)} width={plotWidth} height={Math.max(1, y(band.low) - y(band.high))}>
            <title>{band.label}</title>
          </rect>
        )}
        {values.map((value, index) => (
          <g key={index} onMouseEnter={() => setHover(index)}>
            <rect className="chart-hit" x={left + slot * index} y={top} width={slot} height={plotHeight} />
            <rect
              className={`chart-column ${hover === index ? "on" : ""}`}
              x={x(index) - barWidth / 2}
              y={y(value)}
              width={barWidth}
              height={Math.max(value > 0 ? 1 : 0, y(0) - y(value))}
              rx={3}
              fill={color || colorAt(0)}
            >
              <title>{`${labels[index]}: ${format(value)}`}</title>
            </rect>
          </g>
        ))}
        {labels.map((label, index) =>
          index % every === 0 || index === count - 1 ? (
            <text key={index} className="chart-axis" x={x(index)} y={height - 8} textAnchor="middle">
              {shorten(label, chars)}
            </text>
          ) : null,
        )}
        {reference && (
          <g>
            <line className="chart-reference" x1={left} x2={width - right} y1={y(reference.value)} y2={y(reference.value)} />
            <text className="chart-reference-label" x={width - right} y={y(reference.value) - 6} textAnchor="end">
              {reference.label}
            </text>
          </g>
        )}
      </svg>
      {hover !== undefined && (
        <div className="chart-tip" style={{ left: Math.max(4, Math.min(x(hover) + 12, width - 190)) }}>
          <strong>{labels[hover]}</strong>
          <span>{format(values[hover])}</span>
        </div>
      )}
      {band && (
        <div className="chart-legend">
          <span>
            <i className="band" />
            {band.label}
          </span>
        </div>
      )}
    </div>
  );
}

export interface ScatterPoint {
  /** Time in milliseconds. */
  x: number;
  y: number;
  label: string;
  url?: string;
}

interface ScatterChartProps {
  points: ScatterPoint[];
  /** Horizontal lines such as percentiles. */
  lines: { value: number; label: string }[];
  format: (value: number) => string;
  xFormat: (time: number) => string;
  height?: number;
}

export function ScatterChart({ points, lines, format, xFormat, height = 240 }: ScatterChartProps): React.JSX.Element {
  const box = React.useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const left = 48;
  const right = 120;
  const top = 12;
  const bottom = 26;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const times = points.map((point) => point.x);
  const first = Math.min(...times);
  const last = Math.max(...times);
  const span = Math.max(86_400_000, last - first);
  const { max, step } = axisScale(Math.max(1, ...lines.map((line) => line.value), ...points.map((point) => point.y)));
  const x = (time: number) => left + ((time - first) / span) * plotWidth;
  const y = (value: number) => top + plotHeight - (Math.max(0, value) / max) * plotHeight;
  const ticks = Math.max(2, Math.min(6, Math.floor(plotWidth / 90)));
  return (
    <div className="chart" ref={box}>
      <svg width={width} height={height} role="img" aria-label={lines.map((line) => line.label).join("; ")}>
        {[0, 1, 2, 3, 4].map((tick) => (
          <g key={tick}>
            <line className="chart-grid" x1={left} x2={left + plotWidth} y1={y(tick * step)} y2={y(tick * step)} />
            <text className="chart-axis" x={left - 8} y={y(tick * step) + 4} textAnchor="end">
              {format(tick * step)}
            </text>
          </g>
        ))}
        {Array.from({ length: ticks + 1 }, (_, index) => first + (span * index) / ticks).map((time) => (
          <text key={time} className="chart-axis" x={x(time)} y={height - 8} textAnchor="middle">
            {xFormat(time)}
          </text>
        ))}
        {points.map((point, index) => {
          const dot = (
            <circle className="chart-dot" cx={x(point.x)} cy={y(point.y)} r={4} fill={colorAt(1)}>
              <title>{point.label}</title>
            </circle>
          );
          return safeHref(point.url) ? (
            <a key={index} href={safeHref(point.url)} target="_blank" rel="noopener noreferrer">
              {dot}
            </a>
          ) : (
            <g key={index}>{dot}</g>
          );
        })}
        {lines.map((line, index) => (
          <g key={line.label}>
            <line
              className="chart-reference"
              x1={left}
              x2={left + plotWidth}
              y1={y(line.value)}
              y2={y(line.value)}
              style={{ stroke: colorAt(index === 1 ? 3 : index === 2 ? 4 : 0) }}
            />
            <text
              className="chart-reference-label"
              x={left + plotWidth + 6}
              y={y(line.value) + 4}
              style={{ fill: ["var(--ai-accent)", "var(--ai-danger-text)", "var(--ai-purple-text)"][index] || "var(--ai-text)" }}
            >
              {line.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

interface StackedAreaProps {
  labels: string[];
  /** Bottom band first. */
  series: { name: string; values: number[]; color?: string }[];
  format: (value: number) => string;
  height?: number;
}

export function StackedAreaChart({ labels, series, format, height = 260 }: StackedAreaProps): React.JSX.Element {
  const box = React.useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const [hover, setHover] = React.useState<number>();
  const left = 48;
  const right = 12;
  const top = 12;
  const bottom = 26;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const count = Math.max(1, labels.length);
  const stacks = labels.map((_, index) => {
    let sum = 0;
    return series.map((line) => (sum += line.values[index] || 0));
  });
  const { max, step } = axisScale(Math.max(1, ...stacks.map((stack) => stack[stack.length - 1] || 0)));
  const x = (index: number) => left + (count === 1 ? plotWidth / 2 : (index * plotWidth) / (count - 1));
  const y = (value: number) => top + plotHeight - (value / max) * plotHeight;
  const every = Math.max(1, Math.ceil(count / Math.max(2, Math.floor(plotWidth / 56))));
  const colors = series.map((line, index) => line.color || colorAt(index));
  const band = (level: number) => {
    const upper = labels.map((_, index) => `${x(index).toFixed(1)},${y(stacks[index][level]).toFixed(1)}`);
    const lower = labels.map((_, index) => `${x(index).toFixed(1)},${y(level ? stacks[index][level - 1] : 0).toFixed(1)}`).reverse();
    return `M${upper.join("L")}L${lower.join("L")}Z`;
  };
  const onMove = (event: React.MouseEvent<SVGSVGElement>) => {
    const index = Math.round(((pointerX(event, event.currentTarget, width) - left) / plotWidth) * (count - 1));
    setHover(index >= 0 && index < count ? index : undefined);
  };
  return (
    <div className="chart" ref={box}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={series.map((line) => line.name).join(", ")}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(undefined)}
      >
        {[0, 1, 2, 3, 4].map((tick) => (
          <g key={tick}>
            <line className="chart-grid" x1={left} x2={width - right} y1={y(tick * step)} y2={y(tick * step)} />
            <text className="chart-axis" x={left - 8} y={y(tick * step) + 4} textAnchor="end">
              {format(tick * step)}
            </text>
          </g>
        ))}
        {series.map((line, level) => (
          <path
            key={line.name}
            className="chart-stack"
            d={band(level)}
            fill={colors[level]}
            fillOpacity={0.78}
            stroke={colors[level]}
            strokeWidth={1}
          />
        ))}
        {labels.map((label, index) =>
          index % every === 0 || index === count - 1 ? (
            <text key={index} className="chart-axis" x={x(index)} y={height - 8} textAnchor="middle">
              {label}
            </text>
          ) : null,
        )}
        {hover !== undefined && <line className="chart-cursor" x1={x(hover)} x2={x(hover)} y1={top} y2={top + plotHeight} />}
      </svg>
      {hover !== undefined && (
        <div className="chart-tip" style={{ left: Math.max(4, Math.min(x(hover) + 12, width - 190)) }}>
          <strong>{labels[hover]}</strong>
          {[...series].reverse().map((line) => (
            <span key={line.name}>
              <i style={{ background: colors[series.indexOf(line)] }} />
              {line.name}: {format(line.values[hover] || 0)}
            </span>
          ))}
        </div>
      )}
      <Legend items={[...series].reverse().map((line) => ({ label: line.name, color: colors[series.indexOf(line)] }))} />
    </div>
  );
}

export function Tile({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "good" | "warning" | "bad";
}): React.JSX.Element {
  return (
    <div className={`tile ${tone || ""}`}>
      <span className="tile-label">{label}</span>
      <strong className="tile-value">{value}</strong>
      {detail && <span className="tile-detail">{detail}</span>}
    </div>
  );
}

/** CSV that opens correctly in Excel; text cells that look like formulas are neutralized. */
export function toCsv(rows: (string | number | undefined)[][]): string {
  const cell = (value: string | number | undefined) => {
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    let text = value ?? "";
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}`;
}

export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const fileSafe = (name: string) =>
  name
    .replace(/[^\w-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase() || "strideai";

/** Copies computed colors and fonts onto the clone, because a standalone SVG can't resolve the page's CSS. */
function inlineStyles(source: Element, target: Element): void {
  const style = getComputedStyle(source);
  for (const property of [
    "fill",
    "fill-opacity",
    "stroke",
    "stroke-width",
    "stroke-dasharray",
    "opacity",
    "font-size",
    "font-family",
    "font-weight",
  ]) {
    (target as SVGElement).style.setProperty(property, style.getPropertyValue(property));
  }
  Array.from(source.children).forEach((child, index) => {
    if (target.children[index]) inlineStyles(child, target.children[index]);
  });
}

function svgImage(svg: SVGSVGElement): Promise<HTMLImageElement> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  inlineStyles(svg, clone);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml;charset=utf-8" }));
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The chart could not be drawn."));
    };
    image.src = url;
  });
}

/** Draws the charts in root onto a canvas at twice the size, keeping their layout; with a title above when given. Always light, like a printed page. */
async function drawCharts(
  root: HTMLElement,
  title?: string,
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number } | undefined> {
  const lightened = !root.classList.contains("export-light");
  root.classList.add("export-light");
  try {
    return await drawChartsNow(root, title);
  } finally {
    if (lightened) root.classList.remove("export-light");
  }
}

async function drawChartsNow(
  root: HTMLElement,
  title?: string,
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number } | undefined> {
  const svgs = Array.from(root.querySelectorAll("svg")).filter(
    (svg) => !svg.closest(".visual-tools") && svg.getBoundingClientRect().width > 40,
  );
  if (!svgs.length) return undefined;
  // Charts keep their layout, side by side or stacked, and scrolled charts are drawn in full.
  const origin = root.getBoundingClientRect();
  // Rects are on-screen sizes; under CSS zoom they are scaled, while the charts draw in layout pixels.
  const zoom = zoomOf(root);
  const placed = svgs.map((svg) => {
    const rect = svg.getBoundingClientRect();
    let scrollLeft = 0;
    let scrollTop = 0;
    for (let element = svg.parentElement; element && element !== root; element = element.parentElement) {
      scrollLeft += element.scrollLeft;
      scrollTop += element.scrollTop;
    }
    return {
      svg,
      x: (rect.left - origin.left) / zoom + scrollLeft,
      y: (rect.top - origin.top) / zoom + scrollTop,
      width: svg.width.baseVal.value || rect.width / zoom,
      height: svg.height.baseVal.value || rect.height / zoom,
    };
  });
  const pad = 16;
  const titleHeight = title ? 30 : 0;
  const left = Math.min(...placed.map((item) => item.x));
  const top = Math.min(...placed.map((item) => item.y));
  const width = Math.ceil(Math.max(...placed.map((item) => item.x - left + item.width)) + pad * 2);
  const height = Math.ceil(Math.max(...placed.map((item) => item.y - top + item.height)) + titleHeight + pad * 2);
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.scale(scale, scale);
  const style = getComputedStyle(root);
  context.fillStyle = style.getPropertyValue("--ai-bg").trim() || "#ffffff";
  context.fillRect(0, 0, width, height);
  if (title) {
    context.fillStyle = style.color || "#000000";
    context.font = `600 15px ${style.fontFamily}`;
    context.fillText(title, pad, pad + 14);
  }
  for (const item of placed) {
    context.drawImage(await svgImage(item.svg), pad + item.x - left, titleHeight + pad + item.y - top, item.width, item.height);
  }
  return { canvas, width, height };
}

async function downloadPng(title: string, root: HTMLElement): Promise<void> {
  const drawn = await drawCharts(root, title);
  drawn?.canvas.toBlob((blob) => {
    if (blob) saveFile(blob, `${fileSafe(title)}.png`);
  }, "image/png");
}

/** The charts in root as PNG bytes, for documents; undefined when there is nothing to draw. */
export async function chartPng(root: HTMLElement): Promise<{ png: Uint8Array<ArrayBuffer>; width: number; height: number } | undefined> {
  const drawn = await drawCharts(root);
  if (!drawn) return undefined;
  const blob = await new Promise<Blob | null>((resolve) => drawn.canvas.toBlob(resolve, "image/png"));
  return blob ? { png: new Uint8Array(await blob.arrayBuffer()), width: drawn.width, height: drawn.height } : undefined;
}

interface VisualCardProps {
  title: string;
  hint?: string;
  /** Explains where the numbers come from, behind the info button. */
  how?: string;
  csv?: () => (string | number | undefined)[][];
  /** Controls shown under the title, such as metric switches. */
  controls?: React.ReactNode;
  /** False for cards without SVG charts, which have no image to download. */
  image?: boolean;
  children: React.ReactNode;
}

/** A card around a visual with a toolbar: how it's calculated, CSV, image, and full screen. */
export function VisualCard({ title, hint, how, csv, controls, image = true, children }: VisualCardProps): React.JSX.Element {
  const [full, setFull] = React.useState(false);
  const [showHow, setShowHow] = React.useState(false);
  const [pinning, setPinning] = React.useState(false);
  const pinTarget = React.useContext(PinTargetContext);
  const pinActions = React.useContext(PinActionsContext);
  const body = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!full) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);
  return (
    <section className={`card visual-card ${full ? "full" : ""}`} aria-label={title}>
      <div className="visual-head">
        <div className="grow">
          <h2>{title}</h2>
          {hint && <p className="hint">{hint}</p>}
        </div>
        <div className="visual-tools">
          {pinTarget && pinActions && (
            <button
              type="button"
              className={`icon-button small ${pinning ? "active" : ""}`}
              aria-label={t("pinTitle")}
              title={t("pinTitle")}
              aria-expanded={pinning}
              onClick={() => setPinning(!pinning)}
            >
              <IconPin size={15} />
            </button>
          )}
          {how && (
            <button
              type="button"
              className={`icon-button small ${showHow ? "active" : ""}`}
              aria-label={t("visualHow")}
              title={t("visualHow")}
              aria-expanded={showHow}
              onClick={() => setShowHow(!showHow)}
            >
              <IconInfo size={15} />
            </button>
          )}
          {csv && (
            <button
              type="button"
              className="icon-button small"
              aria-label={t("visualCsv")}
              title={t("visualCsv")}
              onClick={() => saveFile(new Blob([toCsv(csv())], { type: "text/csv;charset=utf-8" }), `${fileSafe(title)}.csv`)}
            >
              <IconDownload size={15} />
            </button>
          )}
          {image && (
            <button
              type="button"
              className="icon-button small"
              aria-label={t("visualPng")}
              title={t("visualPng")}
              onClick={() => {
                if (body.current) void downloadPng(title, body.current).catch(() => undefined);
              }}
            >
              <IconImage size={15} />
            </button>
          )}
          <button
            type="button"
            className="icon-button small visual-full"
            aria-label={full ? t("visualClose") : t("visualFull")}
            title={full ? t("visualClose") : t("visualFull")}
            onClick={() => setFull(!full)}
          >
            {full ? <IconClose size={15} /> : <IconExpand size={15} />}
          </button>
        </div>
      </div>
      {pinning && pinTarget && pinActions && (
        <PinPanel target={pinTarget} title={title} actions={pinActions} onClose={() => setPinning(false)} />
      )}
      {showHow && how && <p className="visual-how">{how}</p>}
      {controls && <div className="visual-controls">{controls}</div>}
      <div className="visual-body" ref={body}>
        {children}
      </div>
    </section>
  );
}
