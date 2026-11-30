// Output for managers: the capacity overview as CSV, as a table to paste into email or a chat, as a PNG image and as a
// one-page PDF. The image is drawn from the data (not from the screen), so it looks the same in light and dark themes.
import { getLanguage, MessageKey, t } from "../../i18n";
import { copyText } from "../../lib/clipboard";
import { pdfFromJpeg } from "../../lib/pdfImage";
import { Load, loadPercent, loadStatus, UNASSIGNED } from "./capacity";
import type { CapacityOverview } from "./loadCapacity";

export type CapacityView = "team" | "person" | "activity";
export const CAPACITY_VIEWS: CapacityView[] = ["team", "person", "activity"];

export interface CapacityFilter {
  /** Activities to show; empty shows all. */
  activities?: string[];
  /** People to show by name; empty shows all. */
  people?: string[];
  onlyOver?: boolean;
}

/** A row as every view and export sees it. */
export interface CapacityRow extends Load {
  key: string;
  name: string;
  /** Under the name: the sprint and days left of a team, or the teams of a person or activity. */
  detail: string;
  /** Rows shown when the row is opened: a team's people, or a person's or activity's teams. */
  children: CapacityRow[];
}

const number = (value: number) => new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: 1 }).format(value);

export const hoursText = (value: number) => t("cardHours", { hours: number(value) });

/** "41.5 of 36 h (115%)", or just the hours when no capacity is set. */
export function loadText(load: Load): string {
  if (load.capacity === undefined) return hoursText(load.work);
  const percent = loadPercent(load);
  return t(percent === undefined ? "capacityLoadNoPercent" : "capacityLoad", {
    work: number(load.work),
    capacity: number(load.capacity),
    percent: percent ?? 0,
  });
}

export const personLabel = (name: string) => name || t("capacityUnassigned");
export const activityLabel = (name: string) => (name === UNASSIGNED ? t("capacityNoActivity") : name);

export function shortDay(iso?: string): string {
  if (!iso) return "";
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(getLanguage(), { day: "numeric", month: "short", timeZone: "UTC" });
}

function matches(filter: CapacityFilter | undefined, row: Load, name: string, list?: string[]): boolean {
  if (filter?.onlyOver && loadStatus(row) !== "over") return false;
  return !list?.length || list.some((wanted) => wanted.toLowerCase() === name.toLowerCase());
}

/** The rows of a view, filtered; children are only filled where opening a row shows something new. */
export function viewRows(data: CapacityOverview, view: CapacityView, filter?: CapacityFilter): CapacityRow[] {
  if (view === "team") {
    return data.teams
      .filter((team) => !filter?.onlyOver || loadStatus(team) === "over")
      .map((team) => ({
        key: team.teamId,
        name: team.team,
        work: team.work,
        capacity: team.capacity,
        detail: t("capacityTeamDetail", {
          sprint: team.sprint.name,
          dates: team.sprint.start ? `${shortDay(team.sprint.start)} – ${shortDay(team.sprint.finish)}` : "",
          left: team.daysLeft,
          total: team.workDays,
        }),
        children: team.people
          .filter((person) => matches(filter, person, person.name, filter?.people))
          .map((person) => ({
            key: `${team.teamId}|${person.key}`,
            name: personLabel(person.name),
            work: person.work,
            capacity: person.capacity,
            detail: person.activities.join(", "),
            children: [],
          })),
      }));
  }
  const several = data.teams.length > 1;
  const share = (key: string, parts: { team: string; work: number; capacity?: number }[]) =>
    several
      ? parts.map((part) => ({
          key: `${key}|${part.team}`,
          name: part.team,
          work: part.work,
          capacity: part.capacity,
          detail: "",
          children: [],
        }))
      : [];
  if (view === "person") {
    return data.people
      .filter((person) => matches(filter, person, person.name, filter?.people))
      .map((person) => ({
        key: person.key,
        name: personLabel(person.name),
        work: person.work,
        capacity: person.capacity,
        detail: [several ? person.teams.map((part) => part.team).join(", ") : "", person.activities.join(", ")].filter(Boolean).join(" · "),
        children: share(person.key, person.teams),
      }));
  }
  return data.activities
    .filter((entry) => matches(filter, entry, entry.name, filter?.activities))
    .map((entry) => ({
      key: `activity|${entry.name}`,
      name: activityLabel(entry.name),
      work: entry.work,
      capacity: entry.capacity,
      detail: several ? entry.teams.map((part) => part.team).join(", ") : "",
      children: share(`activity|${entry.name}`, entry.teams),
    }));
}

const VIEW_COLUMN: Record<CapacityView, MessageKey> = {
  team: "capacityColTeam",
  person: "capacityColPerson",
  activity: "capacityColActivity",
};

/** Every row followed by its opened rows, so exports hold the people of each team and the teams of each person. */
export function flatRows(data: CapacityOverview, view: CapacityView, filter?: CapacityFilter): { row: CapacityRow; parent?: string }[] {
  return viewRows(data, view, filter).flatMap((row) => [{ row }, ...row.children.map((child) => ({ row: child, parent: row.name }))]);
}

/** Header plus one line per row: name, detail, remaining work, capacity left, load % and status. */
export function capacityRows(data: CapacityOverview, view: CapacityView, filter?: CapacityFilter): (string | number)[][] {
  const status = (row: Load) =>
    t(loadStatus(row) === "over" ? "capacityStatusOver" : loadStatus(row) === "fits" ? "capacityStatusFits" : "capacityStatusNone");
  return [
    [
      t(VIEW_COLUMN[view]),
      t(view === "team" ? "capacityColSprint" : "capacityColTeams"),
      t("capacityColWork"),
      t("capacityColCapacity"),
      t("capacityColLoad"),
      t("capacityColStatus"),
    ],
    ...flatRows(data, view, filter).map(({ row, parent }) => [
      parent ? `${parent} › ${row.name}` : row.name,
      row.detail,
      row.work,
      row.capacity ?? "",
      loadPercent(row) ?? "",
      status(row),
    ]),
  ];
}

/** CSV that opens correctly in Excel; text that looks like a formula is neutralized. */
export function capacityCsv(data: CapacityOverview, view: CapacityView, filter?: CapacityFilter): string {
  const cell = (value: string | number) => {
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    let text = value;
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return `\uFEFF${capacityRows(data, view, filter)
    .map((row) => row.map(cell).join(","))
    .join("\r\n")}`;
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] || char);

/** Copies the view as a table: rich HTML for email and documents, tab-separated text for spreadsheets. */
export async function copyCapacityTable(data: CapacityOverview, view: CapacityView, title: string, filter?: CapacityFilter): Promise<void> {
  const rows = capacityRows(data, view, filter).map((row) => row.map((cell) => (typeof cell === "number" ? number(cell) : cell)));
  const tsv = [title, ...rows.map((row) => row.join("\t"))].join("\n");
  const html = `<p><b>${escapeHtml(title)}</b></p><table border="1" cellspacing="0" cellpadding="4">${rows
    .map(
      (row, index) =>
        `<tr>${row.map((cell) => (index ? `<td>${escapeHtml(String(cell))}</td>` : `<th>${escapeHtml(String(cell))}</th>`)).join("")}</tr>`,
    )
    .join("")}</table>`;
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([tsv], { type: "text/plain" }) }),
      ]);
      return;
    }
  } catch {
    // The Azure DevOps frame may block rich copy; plain text still pastes as a table into spreadsheets.
  }
  await copyText(tsv);
}

const COLORS = {
  background: "#ffffff",
  text: "#1f1f1f",
  muted: "#616161",
  track: "#ececec",
  fits: "#2e7d32",
  over: "#c62828",
  marker: "#1f1f1f",
  rule: "#e0e0e0",
};

/** The view drawn on a canvas at twice the size, for the PNG and PDF. */
export function drawCapacity(
  data: CapacityOverview,
  view: CapacityView,
  title: string,
  subtitle: string,
  filter?: CapacityFilter,
): HTMLCanvasElement {
  const rows = flatRows(data, view, filter);
  const width = 900;
  const pad = 24;
  const rowHeight = 40;
  const nameWidth = 260;
  const labelWidth = 170;
  const barWidth = width - pad * 2 - nameWidth - labelWidth - 24;
  const childHeight = 28;
  const top = 78;
  const offsets: number[] = [];
  let used = 0;
  for (const entry of rows) {
    offsets.push(used);
    used += entry.parent ? childHeight : rowHeight;
  }
  const height = top + Math.max(rowHeight, used) + pad;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  context.scale(scale, scale);
  const font = getComputedStyle(document.body).fontFamily || "Segoe UI, sans-serif";
  context.fillStyle = COLORS.background;
  context.fillRect(0, 0, width, height);
  context.fillStyle = COLORS.text;
  context.font = `600 18px ${font}`;
  context.fillText(title, pad, pad + 16);
  context.fillStyle = COLORS.muted;
  context.font = `13px ${font}`;
  context.fillText(subtitle, pad, pad + 38);
  const fit = (text: string, max: number) => {
    if (context.measureText(text).width <= max) return text;
    let cut = text;
    while (cut.length > 1 && context.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
    return `${cut}…`;
  };
  if (!rows.length) {
    context.fillText(t("capacityNothing"), pad, top + 20);
  }
  const bar = (row: Load, x: number, y: number, size: number) => {
    const status = loadStatus(row);
    if (status !== "none") {
      const capacity = row.capacity || 0;
      const span = Math.max(row.work, capacity, 0.0001);
      context.fillStyle = COLORS.track;
      context.fillRect(x, y, barWidth, size);
      context.fillStyle = status === "over" ? COLORS.over : COLORS.fits;
      context.fillRect(x, y, (row.work / span) * barWidth, size);
      context.fillStyle = COLORS.marker;
      context.fillRect(x + Math.min(barWidth - 2, (capacity / span) * barWidth), y - 4, 2, size + 8);
    }
    context.fillStyle = status === "over" ? COLORS.over : COLORS.text;
    context.font = `${status === "over" ? "600 " : ""}12px ${font}`;
    context.fillText(fit(loadText(row), labelWidth), x + barWidth + 16, y + size - 2);
  };
  if (data.teams.length) bar(data, pad + nameWidth, pad + 24, 14);
  rows.forEach(({ row, parent }, index) => {
    const y = top + offsets[index];
    if (parent) {
      context.fillStyle = COLORS.text;
      context.font = `12px ${font}`;
      context.fillText(fit(row.name, nameWidth - 24), pad + 16, y + 17);
      bar(row, pad + nameWidth, y + 8, 10);
      return;
    }
    context.strokeStyle = COLORS.rule;
    context.beginPath();
    context.moveTo(pad, y);
    context.lineTo(width - pad, y);
    context.stroke();
    context.fillStyle = COLORS.text;
    context.font = `600 13px ${font}`;
    context.fillText(fit(row.name, nameWidth - 8), pad, y + 17);
    if (row.detail) {
      context.fillStyle = COLORS.muted;
      context.font = `11px ${font}`;
      context.fillText(fit(row.detail, nameWidth - 8), pad, y + 32);
    }
    bar(row, pad + nameWidth, y + 13, 14);
  });
  return canvas;
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const fileName = (title: string) =>
  title
    .replace(/[^\w-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase() || "capacity";

export async function downloadCapacity(
  format: "csv" | "png" | "pdf",
  data: CapacityOverview,
  view: CapacityView,
  title: string,
  subtitle: string,
  filter?: CapacityFilter,
): Promise<void> {
  const name = `${fileName(title)}-${view}`;
  if (format === "csv") {
    saveBlob(new Blob([capacityCsv(data, view, filter)], { type: "text/csv;charset=utf-8" }), `${name}.csv`);
    return;
  }
  const canvas = drawCapacity(data, view, title, subtitle, filter);
  if (format === "png") {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (blob) saveBlob(blob, `${name}.png`);
    return;
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) return;
  const pdf = pdfFromJpeg(new Uint8Array(await blob.arrayBuffer()), canvas.width, canvas.height);
  saveBlob(new Blob([pdf], { type: "application/pdf" }), `${name}.pdf`);
}
