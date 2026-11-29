// Wireframe: a screen spec the model writes (regions and components) becomes a low-fidelity drawing.
// The layout is a list of primitives, so the chat renders it as SVG elements and the same list becomes an SVG file.

export const SCREEN_SIZES = { phone: 360, tablet: 768, desktop: 1100 } as const;
export type ScreenSize = keyof typeof SCREEN_SIZES;

export const COMPONENT_TYPES = [
  "heading",
  "text",
  "button",
  "input",
  "textarea",
  "select",
  "checkbox",
  "radio",
  "toggle",
  "search",
  "table",
  "list",
  "card",
  "image",
  "tabs",
  "badge",
  "link",
  "divider",
  "avatar",
  "chart",
] as const;
export type ComponentType = (typeof COMPONENT_TYPES)[number];

export const REGION_TYPES = ["header", "nav", "sidebar", "content", "footer"] as const;
export type RegionType = (typeof REGION_TYPES)[number];

export interface Component {
  type: ComponentType;
  label?: string;
  /** Options, tabs, list rows, or button labels in a row. */
  items?: string[];
  /** Table columns. */
  columns?: string[];
  /** Table or list rows to draw. */
  rows?: number;
  primary?: boolean;
  /** A callout drawn in the margin, numbered. */
  note?: string;
  /** Width share in a row of components, 1 to 12; defaults to the full row. */
  span?: number;
}

export interface Region {
  type: RegionType;
  components: Component[];
}

export interface Screen {
  id: string;
  name: string;
  size: ScreenSize;
  regions: Region[];
  /** Screens this one leads to, by id, drawn as arrows in the flow strip. */
  next?: string[];
}

export interface Wireframe {
  title: string;
  screens: Screen[];
}

export const MAX_SCREENS = 6;
export const MAX_COMPONENTS = 40;

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

const text = (value: unknown, max = 80) =>
  String(value ?? "")
    .trim()
    .slice(0, max);
const list = (value: unknown, max = 12) =>
  Array.isArray(value)
    ? value
        .map((item) => text(item, 40))
        .filter(Boolean)
        .slice(0, max)
    : undefined;

/** Cleans the model's spec: known types, bounded sizes, unique screen ids, valid links. */
export function cleanWireframe(raw: unknown): { wireframe?: Wireframe; issues: string[] } {
  const issues: string[] = [];
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const screens: Screen[] = [];
  const ids = new Set<string>();
  for (const [index, entry] of (Array.isArray(source.screens) ? source.screens : []).entries()) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    let id =
      text(item.id, 40)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "") || `screen-${index + 1}`;
    if (!ID.test(id)) id = `screen-${index + 1}`;
    let n = 2;
    while (ids.has(id)) id = `${id}-${n++}`;
    ids.add(id);
    const size: ScreenSize = item.size === "phone" || item.size === "tablet" ? item.size : "desktop";
    const regions: Region[] = [];
    let count = 0;
    for (const rawRegion of Array.isArray(item.regions) ? item.regions : []) {
      if (!rawRegion || typeof rawRegion !== "object") continue;
      const region = rawRegion as Record<string, unknown>;
      const type = REGION_TYPES.includes(region.type as RegionType) ? (region.type as RegionType) : "content";
      const components: Component[] = [];
      for (const rawComponent of Array.isArray(region.components) ? region.components : []) {
        if (!rawComponent || typeof rawComponent !== "object") continue;
        const component = rawComponent as Record<string, unknown>;
        if (!COMPONENT_TYPES.includes(component.type as ComponentType)) {
          issues.push(`Screen "${id}": component type "${text(component.type, 30)}" is not supported and was drawn as text.`);
        }
        const rows = Number(component.rows);
        const span = Number(component.span);
        components.push({
          type: COMPONENT_TYPES.includes(component.type as ComponentType) ? (component.type as ComponentType) : "text",
          label: text(component.label, 120) || undefined,
          items: list(component.items),
          columns: list(component.columns, 8),
          rows: Number.isFinite(rows) ? Math.min(8, Math.max(1, Math.round(rows))) : undefined,
          primary: component.primary === true,
          note: text(component.note, 160) || undefined,
          span: Number.isFinite(span) ? Math.min(12, Math.max(1, Math.round(span))) : undefined,
        });
        if (++count >= MAX_COMPONENTS) break;
      }
      if (components.length) regions.push({ type, components });
      if (count >= MAX_COMPONENTS) {
        issues.push(`Screen "${id}": only the first ${MAX_COMPONENTS} components are drawn.`);
        break;
      }
    }
    if (!regions.length) {
      issues.push(`Screen "${id}" has no components and was left out.`);
      continue;
    }
    screens.push({ id, name: text(item.name, 60) || id, size, regions, next: list(item.next, 6)?.map((next) => next.toLowerCase()) });
    if (screens.length >= MAX_SCREENS) {
      issues.push(`Only the first ${MAX_SCREENS} screens are drawn.`);
      break;
    }
  }
  for (const screen of screens) {
    if (screen.next) {
      const unknown = screen.next.filter((next) => !ids.has(next));
      if (unknown.length) issues.push(`Screen "${screen.id}" points to unknown screens: ${unknown.join(", ")}.`);
      screen.next = screen.next.filter((next) => ids.has(next) && next !== screen.id);
      if (!screen.next.length) delete screen.next;
    }
  }
  if (!screens.length) return { issues: [...issues, "The wireframe has no screens with components."] };
  return { wireframe: { title: text(source.title, 100) || "Wireframe", screens }, issues };
}

// ---- Layout ----

export type Primitive =
  | { kind: "rect"; x: number; y: number; w: number; h: number; r?: number; fill?: string; stroke?: string; dash?: boolean }
  | {
      kind: "text";
      x: number;
      y: number;
      text: string;
      size?: number;
      bold?: boolean;
      muted?: boolean;
      inverse?: boolean;
      anchor?: "start" | "middle" | "end";
    }
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; dash?: boolean }
  | { kind: "circle"; x: number; y: number; r: number; fill?: string }
  | { kind: "note"; x: number; y: number; n: number };

export interface Drawing {
  width: number;
  height: number;
  primitives: Primitive[];
  notes: { n: number; text: string }[];
}

const INK = "#4a4a4a";
const SOFT = "#9a9a9a";
const FILL = "#f3f3f3";
const PRIMARY = "#5b5b5b";
const PAD = 16;
const GAP = 10;
const FONT = 13;

/** Characters that fit in a width at the body font size, for truncation. */
const fit = (value: string, width: number, size = FONT) => {
  const max = Math.max(1, Math.floor(width / (size * 0.56)));
  return value.length > max ? `${value.slice(0, Math.max(1, max - 1))}…` : value;
};

interface Cursor {
  x: number;
  y: number;
  w: number;
}

/** Draws one screen; returns the primitives, the final size, and the numbered callouts. */
export function layoutScreen(screen: Screen): Drawing {
  const width = SCREEN_SIZES[screen.size];
  const out: Primitive[] = [];
  const notes: { n: number; text: string }[] = [];
  const header = screen.regions.find((region) => region.type === "header");
  const nav = screen.regions.find((region) => region.type === "nav");
  const sidebar = screen.regions.find((region) => region.type === "sidebar");
  const footer = screen.regions.find((region) => region.type === "footer");
  const contents = screen.regions.filter((region) => region.type === "content");
  const bodyX = PAD;
  let y = 0;

  const band = (region: Region | undefined, height: number | undefined, fill: string) => {
    if (!region) return;
    const start = y;
    const cursor: Cursor = { x: bodyX, y: y + GAP, w: width - PAD * 2 };
    const end = drawComponents(region.components, cursor, out, notes, true);
    const h = Math.max(height || 0, end - start + GAP);
    out.unshift({ kind: "rect", x: 0, y: start, w: width, h, fill, stroke: SOFT });
    y = start + h;
  };
  band(header, 48, FILL);
  band(nav, 36, "#fafafa");

  const sidebarW = sidebar && screen.size !== "phone" ? Math.round(width * 0.24) : 0;
  const contentTop = y + GAP;
  let sidebarEnd = contentTop;
  if (sidebar) {
    if (sidebarW) {
      const cursor: Cursor = { x: PAD, y: contentTop + GAP, w: sidebarW - PAD * 2 };
      sidebarEnd = drawComponents(sidebar.components, cursor, out, notes, false) + GAP;
      out.push({ kind: "line", x1: sidebarW, y1: y, x2: sidebarW, y2: 0, dash: false });
    } else contents.unshift(sidebar);
  }
  const cursor: Cursor = { x: sidebarW + PAD, y: contentTop + GAP, w: width - sidebarW - PAD * 2 };
  for (const region of contents) cursor.y = drawComponents(region.components, cursor, out, notes, false) + GAP;
  const contentEnd = cursor.y;
  y = Math.max(contentEnd, sidebarEnd) + GAP;
  if (sidebarW) {
    const line = out.find((primitive) => primitive.kind === "line" && primitive.x1 === sidebarW && primitive.x2 === sidebarW) as
      Extract<Primitive, { kind: "line" }> | undefined;
    if (line) {
      line.y1 = contentTop - GAP;
      line.y2 = y;
    }
  }
  if (footer) {
    const start = y;
    const cursor: Cursor = { x: bodyX, y: y + GAP, w: width - PAD * 2 };
    const end = drawComponents(footer.components, cursor, out, notes, true);
    const h = Math.max(40, end - start + GAP);
    out.push({ kind: "rect", x: 0, y: start, w: width, h, fill: FILL, stroke: SOFT });
    y = start + h;
  }
  const height = Math.max(y, 120);
  // Frame last so it sits on top of the bands.
  out.push({ kind: "rect", x: 0.5, y: 0.5, w: width - 1, h: height - 1, r: 6, stroke: INK });
  return { width, height, primitives: out, notes };
}

/** Lays components out in rows (span adds up to 12 per row) and returns the y after the last one. */
function drawComponents(
  components: Component[],
  cursor: Cursor,
  out: Primitive[],
  notes: { n: number; text: string }[],
  inline: boolean,
): number {
  let x = cursor.x;
  let rowTop = cursor.y;
  let rowBottom = cursor.y;
  let used = 0;
  const unit = (cursor.w - GAP * 11) / 12;
  for (const component of components) {
    const span =
      component.span ||
      (inline
        ? Math.max(2, Math.min(12, Math.ceil((component.label || "Label").length / (component.type === "heading" ? 3 : 6)) + 1))
        : 12);
    if (used + span > 12 && used > 0) {
      x = cursor.x;
      rowTop = rowBottom + GAP;
      used = 0;
    }
    const w = span === 12 && used === 0 ? cursor.w : Math.max(unit, unit * span + GAP * (span - 1));
    const h = drawComponent(component, x, rowTop, Math.min(w, cursor.x + cursor.w - x), out, notes);
    rowBottom = Math.max(rowBottom, rowTop + h);
    used += span;
    x += w + GAP;
    if (used >= 12) {
      x = cursor.x;
      rowTop = rowBottom + GAP;
      used = 0;
    }
  }
  return rowBottom;
}

/** Draws one component at x, y with width w and returns its height. */
function drawComponent(
  component: Component,
  x: number,
  y: number,
  w: number,
  out: Primitive[],
  notes: { n: number; text: string }[],
): number {
  const label = component.label || "";
  let h = 0;
  const callout = (height: number) => {
    if (component.note) {
      const n = notes.length + 1;
      notes.push({ n, text: component.note });
      out.push({ kind: "note", x: x + w - 10, y: y + Math.min(12, height / 2), n });
    }
  };
  switch (component.type) {
    case "heading":
      out.push({ kind: "text", x, y: y + 20, text: fit(label || "Heading", w, 18), size: 18, bold: true });
      h = 28;
      break;
    case "text": {
      if (label) {
        // Real text wraps onto as many lines as it needs, up to four.
        const perLine = Math.max(8, Math.floor(w / (FONT * 0.56)));
        const words = label.split(/\s+/);
        const lines: string[] = [];
        let current = "";
        for (const word of words) {
          if ((current + " " + word).trim().length > perLine && current) {
            lines.push(current);
            current = word;
          } else current = (current + " " + word).trim();
          if (lines.length === 4) break;
        }
        if (current && lines.length < 4) lines.push(current);
        lines.forEach((line, index) => out.push({ kind: "text", x, y: y + 14 + index * 18, text: fit(line, w) }));
        h = lines.length * 18 + 2;
      } else {
        // Placeholder paragraph: grey bars.
        for (let line = 0; line < 3; line++)
          out.push({ kind: "rect", x, y: y + line * 16 + 3, w: line === 2 ? Math.round(w * 0.6) : w, h: 8, r: 4, fill: "#e4e4e4" });
        h = 50;
      }
      break;
    }
    case "button": {
      const items = component.items?.length ? component.items : [label || "Button"];
      let bx = x;
      for (const [index, item] of items.entries()) {
        const bw = Math.min(w - (bx - x), Math.max(72, item.length * 8 + 24));
        const primary = component.primary && index === 0;
        out.push({ kind: "rect", x: bx, y, w: bw, h: 32, r: 6, fill: primary ? PRIMARY : "#fff", stroke: INK });
        out.push({ kind: "text", x: bx + bw / 2, y: y + 21, text: fit(item, bw - 16), anchor: "middle", bold: primary, inverse: primary });
        bx += bw + GAP;
        if (bx > x + w) break;
      }
      h = 32;
      break;
    }
    case "input":
    case "search":
    case "select":
      if (label) out.push({ kind: "text", x, y: y + 12, text: fit(label, w), size: 12, muted: true });
      out.push({ kind: "rect", x, y: y + (label ? 18 : 0), w, h: 32, r: 6, fill: "#fff", stroke: SOFT });
      if (component.type === "search") out.push({ kind: "circle", x: x + 16, y: y + (label ? 18 : 0) + 16, r: 5 });
      if (component.type === "select")
        out.push({ kind: "text", x: x + w - 10, y: y + (label ? 18 : 0) + 21, text: "▾", anchor: "end", muted: true });
      out.push({
        kind: "text",
        x: x + (component.type === "search" ? 30 : 10),
        y: y + (label ? 18 : 0) + 21,
        text: fit(component.items?.[0] || (component.type === "search" ? "Search…" : component.type === "select" ? "Select…" : ""), w - 40),
        muted: true,
      });
      h = 32 + (label ? 18 : 0);
      break;
    case "textarea":
      if (label) out.push({ kind: "text", x, y: y + 12, text: fit(label, w), size: 12, muted: true });
      out.push({ kind: "rect", x, y: y + (label ? 18 : 0), w, h: 72, r: 6, fill: "#fff", stroke: SOFT });
      h = 72 + (label ? 18 : 0);
      break;
    case "checkbox":
    case "radio":
    case "toggle": {
      const items = component.items?.length ? component.items : [label || "Option"];
      for (const [index, item] of items.entries()) {
        const cy = y + index * 24;
        if (component.type === "radio") out.push({ kind: "circle", x: x + 8, y: cy + 10, r: 7 });
        else if (component.type === "toggle") {
          out.push({ kind: "rect", x, y: cy + 3, w: 30, h: 16, r: 8, fill: index === 0 ? PRIMARY : "#fff", stroke: INK });
          out.push({ kind: "circle", x: index === 0 ? x + 22 : x + 8, y: cy + 11, r: 5, fill: index === 0 ? "#fff" : INK });
        } else out.push({ kind: "rect", x, y: cy + 2, w: 16, h: 16, r: 3, fill: "#fff", stroke: INK });
        out.push({ kind: "text", x: x + (component.type === "toggle" ? 40 : 24), y: cy + 15, text: fit(item, w - 40) });
      }
      h = items.length * 24;
      break;
    }
    case "table": {
      const columns = component.columns?.length ? component.columns : ["Column", "Column", "Column"];
      const rows = component.rows || 3;
      const cw = w / columns.length;
      if (label) out.push({ kind: "text", x, y: y + 14, text: fit(label, w), bold: true });
      const top = y + (label ? 22 : 0);
      out.push({ kind: "rect", x, y: top, w, h: 28 + rows * 28, r: 4, fill: "#fff", stroke: SOFT });
      out.push({ kind: "rect", x, y: top, w, h: 28, fill: FILL, stroke: SOFT });
      columns.forEach((column, index) =>
        out.push({ kind: "text", x: x + index * cw + 8, y: top + 18, text: fit(column, cw - 16, 12), size: 12, bold: true }),
      );
      for (let row = 1; row <= rows; row++) {
        out.push({ kind: "line", x1: x, y1: top + row * 28, x2: x + w, y2: top + row * 28 });
        columns.forEach((_, index) =>
          out.push({
            kind: "rect",
            x: x + index * cw + 8,
            y: top + row * 28 + 10,
            w: Math.max(20, cw * (0.4 + ((row + index) % 3) * 0.15)),
            h: 8,
            r: 4,
            fill: "#e4e4e4",
          }),
        );
      }
      h = top - y + 28 + rows * 28;
      break;
    }
    case "list": {
      const items = component.items?.length ? component.items : Array.from({ length: component.rows || 3 }, () => "");
      if (label) out.push({ kind: "text", x, y: y + 14, text: fit(label, w), bold: true });
      const top = y + (label ? 22 : 0);
      items.forEach((item, index) => {
        const ly = top + index * 30;
        out.push({ kind: "rect", x, y: ly, w, h: 28, r: 4, fill: "#fff", stroke: "#dcdcdc" });
        if (item) out.push({ kind: "text", x: x + 10, y: ly + 18, text: fit(item, w - 20) });
        else out.push({ kind: "rect", x: x + 10, y: ly + 10, w: Math.round(w * (0.4 + (index % 3) * 0.15)), h: 8, r: 4, fill: "#e4e4e4" });
      });
      h = top - y + items.length * 30 - 2;
      break;
    }
    case "card": {
      const lines = component.items?.length ? component.items : ["", ""];
      out.push({ kind: "rect", x, y, w, h: 30 + lines.length * 18 + 10, r: 8, fill: "#fff", stroke: SOFT });
      out.push({ kind: "text", x: x + 12, y: y + 20, text: fit(label || "Card", w - 24), bold: true });
      lines.forEach((line, index) => {
        if (line) out.push({ kind: "text", x: x + 12, y: y + 38 + index * 18, text: fit(line, w - 24), size: 12, muted: true });
        else
          out.push({
            kind: "rect",
            x: x + 12,
            y: y + 30 + index * 18,
            w: Math.round((w - 24) * (0.8 - index * 0.2)),
            h: 8,
            r: 4,
            fill: "#e4e4e4",
          });
      });
      h = 30 + lines.length * 18 + 10;
      break;
    }
    case "image":
    case "chart": {
      const ih = Math.min(220, Math.max(80, Math.round(w * 0.45)));
      out.push({ kind: "rect", x, y, w, h: ih, r: 6, fill: "#fafafa", stroke: SOFT, dash: true });
      if (component.type === "image") {
        out.push({ kind: "line", x1: x, y1: y, x2: x + w, y2: y + ih });
        out.push({ kind: "line", x1: x + w, y1: y, x2: x, y2: y + ih });
      } else {
        const bars = 6;
        const bw = (w - 40) / bars - 8;
        for (let bar = 0; bar < bars; bar++) {
          const bh = Math.round(ih * (0.25 + ((bar * 7) % 5) * 0.12));
          out.push({ kind: "rect", x: x + 20 + bar * (bw + 8), y: y + ih - 12 - bh, w: bw, h: bh, fill: "#d9d9d9", stroke: SOFT });
        }
      }
      if (label) out.push({ kind: "text", x: x + w / 2, y: y + ih / 2 + 5, text: fit(label, w - 20), anchor: "middle", muted: true });
      h = ih;
      break;
    }
    case "tabs": {
      const items = component.items?.length ? component.items : ["Tab", "Tab", "Tab"];
      let tx = x;
      items.forEach((item, index) => {
        const tw = Math.max(60, item.length * 8 + 20);
        out.push({
          kind: "text",
          x: tx + tw / 2,
          y: y + 18,
          text: fit(item, tw - 8),
          anchor: "middle",
          bold: index === 0,
          muted: index !== 0,
        });
        if (index === 0) out.push({ kind: "line", x1: tx, y1: y + 28, x2: tx + tw, y2: y + 28 });
        tx += tw + 4;
      });
      out.push({ kind: "line", x1: x, y1: y + 29, x2: x + w, y2: y + 29 });
      h = 30;
      break;
    }
    case "badge":
      out.push({ kind: "rect", x, y: y + 4, w: Math.max(40, label.length * 7 + 16), h: 20, r: 10, fill: FILL, stroke: SOFT });
      out.push({
        kind: "text",
        x: x + Math.max(40, label.length * 7 + 16) / 2,
        y: y + 18,
        text: fit(label || "Badge", w),
        anchor: "middle",
        size: 11,
      });
      h = 28;
      break;
    case "link":
      out.push({ kind: "text", x, y: y + 16, text: fit(label || "Link", w), muted: false });
      out.push({ kind: "line", x1: x, y1: y + 19, x2: x + Math.min(w, (label || "Link").length * 7.3), y2: y + 19 });
      h = 24;
      break;
    case "divider":
      out.push({ kind: "line", x1: x, y1: y + 8, x2: x + w, y2: y + 8 });
      h = 16;
      break;
    case "avatar":
      out.push({ kind: "circle", x: x + 16, y: y + 16, r: 16, fill: FILL });
      if (label) out.push({ kind: "text", x: x + 40, y: y + 21, text: fit(label, w - 40) });
      h = 32;
      break;
  }
  callout(h);
  return h;
}

// ---- SVG file ----

const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The screen as a standalone SVG file, with its callouts listed under the frame. */
export function toSvg(screen: Screen, drawing = layoutScreen(screen)): string {
  const noteLines = drawing.notes.length ? drawing.notes.length * 18 + 16 : 0;
  const parts: string[] = [];
  for (const primitive of drawing.primitives) parts.push(primitiveSvg(primitive));
  drawing.notes.forEach((note, index) => {
    const ny = drawing.height + 16 + index * 18;
    parts.push(primitiveSvg({ kind: "note", x: 14, y: ny, n: note.n }));
    parts.push(primitiveSvg({ kind: "text", x: 30, y: ny + 4, text: note.text, size: 12 }));
  });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${drawing.width}" height="${drawing.height + noteLines}" viewBox="0 0 ${drawing.width} ${drawing.height + noteLines}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="${FONT}">`,
    `<title>${escape(screen.name)}</title>`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    ...parts,
    "</svg>",
  ].join("\n");
}

export function primitiveSvg(primitive: Primitive): string {
  switch (primitive.kind) {
    case "rect":
      return `<rect x="${primitive.x}" y="${primitive.y}" width="${primitive.w}" height="${primitive.h}" rx="${primitive.r || 0}" fill="${primitive.fill || "none"}" stroke="${primitive.stroke || "none"}" stroke-width="1.2"${primitive.dash ? ' stroke-dasharray="5 4"' : ""}/>`;
    case "text":
      return `<text x="${primitive.x}" y="${primitive.y}" font-size="${primitive.size || FONT}" font-weight="${primitive.bold ? 600 : 400}" fill="${primitive.inverse ? "#ffffff" : primitive.muted ? SOFT : INK}" text-anchor="${primitive.anchor || "start"}">${escape(primitive.text)}</text>`;
    case "line":
      return `<line x1="${primitive.x1}" y1="${primitive.y1}" x2="${primitive.x2}" y2="${primitive.y2}" stroke="${SOFT}" stroke-width="1.2"${primitive.dash ? ' stroke-dasharray="5 4"' : ""}/>`;
    case "circle":
      return `<circle cx="${primitive.x}" cy="${primitive.y}" r="${primitive.r}" fill="${primitive.fill || "none"}" stroke="${INK}" stroke-width="1.2"/>`;
    case "note":
      return `<g><circle cx="${primitive.x}" cy="${primitive.y}" r="9" fill="#ffd966" stroke="#8a6d00"/><text x="${primitive.x}" y="${primitive.y + 4}" font-size="11" font-weight="700" fill="#5a4600" text-anchor="middle">${primitive.n}</text></g>`;
  }
}

export { INK, SOFT, FONT };
