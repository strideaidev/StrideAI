// Zoom for StrideAI's own pages, so people on small screens can fit more in, or read larger, without zooming Azure DevOps.
// The level is kept per browser and applied with CSS zoom on the page, so the layout reflows instead of scaling as a picture.

export const ZOOM_LEVELS = [0.8, 0.9, 1, 1.1, 1.25, 1.5];
const KEY = "strideai:zoom";
const listeners = new Set<(level: number) => void>();

/** The nearest supported level; anything unreadable is 100%. */
export function clampZoom(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number <= 0) return 1;
  return ZOOM_LEVELS.reduce((best, level) => (Math.abs(level - number) < Math.abs(best - number) ? level : best), 1);
}

/** The next level up (+1) or down (-1), stopping at the ends. */
export function stepZoom(current: number, direction: 1 | -1): number {
  const index = ZOOM_LEVELS.indexOf(clampZoom(current));
  return ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, Math.max(0, index + direction))];
}

/** What a key press asks for: Ctrl or Cmd with plus, minus or zero. */
export function zoomKey(event: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): 1 | -1 | 0 | undefined {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return undefined;
  if (event.key === "+" || event.key === "=") return 1;
  if (event.key === "-" || event.key === "_") return -1;
  if (event.key === "0") return 0;
  return undefined;
}

export function savedZoom(): number {
  try {
    return clampZoom(localStorage.getItem(KEY) || 1);
  } catch {
    return 1;
  }
}

let current = 1;

export function currentZoom(): number {
  return current;
}

export function setZoom(level: number): void {
  current = clampZoom(level);
  if (typeof document !== "undefined") document.documentElement.style.setProperty("zoom", current === 1 ? "" : String(current));
  try {
    if (current === 1) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(current));
  } catch {
    // Storage may be blocked; the zoom still applies to this page.
  }
  for (const listener of listeners) listener(current);
}

export function onZoom(listener: (level: number) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Applies the saved level and handles Ctrl/Cmd +, − and 0 while focus is in StrideAI. */
export function installZoom(): void {
  setZoom(savedZoom());
  window.addEventListener("keydown", (event) => {
    const step = zoomKey(event);
    if (step === undefined) return;
    event.preventDefault();
    setZoom(step === 0 ? 1 : stepZoom(current, step));
  });
}
