// Personal favourites and recent prompts for the Explore panel. Kept in this browser only (localStorage), so no
// permission or project setting is involved; a favourite is the prompt text itself, so it survives renamed entries.
export interface Favourite {
  title: string;
  prompt: string;
  /** Whether picking it should open the prompt for editing first. */
  edit?: boolean;
}

const MAX_FAVOURITES = 30;
const MAX_RECENTS = 8;

const favKey = (projectId: string) => `strideai:favourites:${projectId}`;
const recentKey = (projectId: string) => `strideai:recent:${projectId}`;

function read(key: string): Favourite[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]") as unknown;
    return Array.isArray(parsed)
      ? parsed
          .filter((entry): entry is Favourite => !!entry && typeof entry === "object" && typeof (entry as Favourite).prompt === "string")
          .map((entry) => ({
            title: String(entry.title || "").slice(0, 120),
            prompt: entry.prompt.slice(0, 4000),
            ...(entry.edit ? { edit: true } : {}),
          }))
      : [];
  } catch {
    return [];
  }
}

function write(key: string, list: Favourite[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Storage may be full or blocked; the list still applies to this page.
  }
}

export function loadFavourites(projectId: string): Favourite[] {
  return read(favKey(projectId));
}

export function isFavourite(list: readonly Favourite[], prompt: string): boolean {
  return list.some((entry) => entry.prompt === prompt);
}

/** Adds the prompt, or removes it when it is already a favourite; returns the new list. */
export function toggleFavourite(projectId: string, list: readonly Favourite[], entry: Favourite): Favourite[] {
  const next = isFavourite(list, entry.prompt)
    ? list.filter((item) => item.prompt !== entry.prompt)
    : [entry, ...list].slice(0, MAX_FAVOURITES);
  write(favKey(projectId), next);
  return next;
}

export function loadRecents(projectId: string): Favourite[] {
  return read(recentKey(projectId));
}

/** Remembers a prompt the person just used; the newest comes first and duplicates move up. */
export function rememberRecent(projectId: string, prompt: string): Favourite[] {
  const text = prompt.trim();
  if (!text || text.length > 4000) return loadRecents(projectId);
  const title = text.split("\n")[0].slice(0, 80);
  const next = [{ title, prompt: text }, ...loadRecents(projectId).filter((entry) => entry.prompt !== text)].slice(0, MAX_RECENTS);
  write(recentKey(projectId), next);
  return next;
}
