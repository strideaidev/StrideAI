import * as React from "react";
import type { AdoProject } from "../../platform/ado";
import { TOOLS, WRITE_TOOLS } from "../../assistant/agent";
import { registerPlaybooks, SKILL_IDS } from "../../assistant/skills";
import type { TeammateSettings } from "../../settings/settingsStore";
import { loadTeammateLibrary } from "./loader";
import { LibraryFile, listLibraryFiles } from "./libraryStore";
import { EMPTY_LIBRARY, KnownNames, TeammateLibrary } from "./spec";

const listeners = new Set<() => void>();

/** Tells every open StrideAI page on this tab that the project library changed, so chats pick it up at once. */
export function libraryChanged(): void {
  listeners.forEach((listener) => listener());
}

export const KNOWN_NAMES: KnownNames = {
  tools: new Set(TOOLS.map((tool) => tool.function.name)),
  writeTools: WRITE_TOOLS,
  skills: new Set<string>(SKILL_IDS),
};

const SEPARATOR = "\n";
const settingsKey = (settings: TeammateSettings) =>
  [String(settings.enabled), String(settings.wiki), settings.wikiRoot, ...settings.repositories].join(SEPARATOR);
function settingsFromKey(key: string): TeammateSettings {
  const [enabled, wiki, wikiRoot, ...repositories] = key.split(SEPARATOR);
  return {
    enabled: enabled === "true",
    wiki: wiki === "true",
    wikiRoot: wikiRoot || "/StrideAI",
    repositories: repositories.filter(Boolean),
  };
}

interface Loaded {
  stamp: string;
  library: TeammateLibrary;
  files: LibraryFile[];
  error: string;
}

/**
 * The teammates and playbooks of the project, loaded once per settings change and on demand. The first time, `library`
 * already holds the ones found so far while the rest are still being read; `settled` is only ever a complete list, for
 * work that must not start on half of one.
 */
export function useTeammates(
  project: AdoProject | undefined,
  settings: TeammateSettings,
): {
  library: TeammateLibrary;
  settled: TeammateLibrary;
  files: LibraryFile[];
  loading: boolean;
  error: string;
  reload: () => void;
} {
  const [round, setRound] = React.useState(0);
  const [early, setEarly] = React.useState<TeammateLibrary>(EMPTY_LIBRARY);
  const [loaded, setLoaded] = React.useState<Loaded>({ stamp: "", library: EMPTY_LIBRARY, files: [], error: "" });
  const key = settingsKey(settings);
  const stamp = `${project?.id || ""}|${round}|${key}`;
  React.useEffect(() => {
    if (!project) return;
    let live = true;
    listLibraryFiles(project.id)
      .catch(() => [] as LibraryFile[])
      .then(async (files) => {
        const showEarly = (found: TeammateLibrary) => {
          if (!live) return;
          registerPlaybooks(found.playbooks);
          setEarly(found);
        };
        const library = await loadTeammateLibrary(
          project,
          settingsFromKey(key),
          KNOWN_NAMES,
          round > 0,
          files,
          round > 0 ? undefined : showEarly,
        );
        if (!live) return;
        registerPlaybooks(library.playbooks);
        setLoaded({ stamp, library, files, error: "" });
      })
      .catch((reason: unknown) => {
        if (live) setLoaded((previous) => ({ ...previous, stamp, error: reason instanceof Error ? reason.message : String(reason) }));
      });
    return () => {
      live = false;
    };
  }, [project, key, round, stamp]);
  const reload = React.useCallback(() => setRound((value) => value + 1), []);
  React.useEffect(() => {
    listeners.add(reload);
    return () => {
      listeners.delete(reload);
    };
  }, [reload]);
  return {
    library: loaded.stamp ? loaded.library : early,
    settled: loaded.library,
    files: loaded.files,
    loading: !!project && loaded.stamp !== stamp,
    error: loaded.error,
    reload,
  };
}
