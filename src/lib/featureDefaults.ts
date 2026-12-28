// Which Features switches are on when nothing says otherwise. Kept in lib so pages too small to load the settings,
// such as the context menu, read a switch the same way Settings does.

/** The defaults version saved with the switches; see FeatureSettings.defaults. */
export const FEATURE_DEFAULTS = 2;

/** The newer switches, off by default before 0.98.0 and on since. */
export const NEWER_SWITCHES = [
  "quickSums",
  "taskTemplates",
  "sprintGoals",
  "checklists",
  "related",
  "dashboards",
  "alerts",
  "tagCleanup",
  "printCards",
] as const;

/**
 * Whether a newer switch is on in saved settings: on unless saved as false under the current defaults. A false saved
 * before 0.98.0 was the old default, not a choice, so the feature comes on.
 */
export function newerOn(saved: { defaults?: unknown; [key: string]: unknown } | undefined, name: string): boolean {
  if (!saved) return true;
  const current = typeof saved.defaults === "number" && saved.defaults >= FEATURE_DEFAULTS;
  return current ? saved[name] !== false : true;
}
