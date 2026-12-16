// A Features switch as the context menu needs it: answered at once. The menu's page is loaded again on every page of
// Azure DevOps, and reading the project's settings takes a second or more, so the last answer is kept in this browser
// and used while the settings are read again. The menu gives that read a moment to come back first, and Settings writes a
// switch it saves straight into this browser's memory, so a switch you just changed shows on your first right-click. Only
// the very first time in a browser does the menu wait longer for the read, and then not for long.

/** How long the menu waits for the first answer before it shows without the entry. */
const FIRST_WAIT_MS = 3000;
/** How long the menu gives a fresh read before it uses the remembered answer. Short enough not to be noticed. */
const FRESH_WAIT_MS = 400;

/** Where the context menu remembers a project's switch in this browser. */
export function menuSwitchKey(projectId: string | undefined, name: string): string | undefined {
  return projectId ? `strideai:menu:${name}:${projectId}` : undefined;
}

export interface SwitchMemory {
  get(): boolean | undefined;
  set(on: boolean): void;
}

/** The answer kept in the browser's storage under `key`; forgets nothing and fails quietly where storage is blocked. */
export function browserMemory(
  key: string | undefined,
  storage: () => Pick<Storage, "getItem" | "setItem"> = () => localStorage,
): SwitchMemory {
  return {
    get() {
      try {
        const value = key ? storage().getItem(key) : null;
        return value === "1" ? true : value === "0" ? false : undefined;
      } catch {
        return undefined;
      }
    },
    set(on) {
      try {
        if (key) storage().setItem(key, on ? "1" : "0");
      } catch {
        // A private window may block storage; the menu then asks again on each page.
      }
    },
  };
}

/**
 * Starts reading the switch and returns how to ask for it: the fresh answer once it is there; before that, the fresh
 * answer if it comes within a moment, else the remembered one; with neither, a short wait that ends in the fallback. A
 * read that fails counts as the fallback, off unless given.
 */
export function menuSwitch(
  read: () => Promise<boolean>,
  memory: SwitchMemory,
  waitMs = FIRST_WAIT_MS,
  fallback = false,
  freshWaitMs = FRESH_WAIT_MS,
): () => Promise<boolean> {
  let answer: boolean | undefined;
  const fresh = read()
    .catch(() => fallback)
    .then((on) => {
      answer = on;
      memory.set(on);
      return on;
    });
  return () => {
    if (answer !== undefined) return Promise.resolve(answer);
    const known = memory.get();
    const wait = known === undefined ? waitMs : freshWaitMs;
    return Promise.race([fresh, new Promise<boolean>((resolve) => setTimeout(() => resolve(known ?? fallback), wait))]);
  };
}
