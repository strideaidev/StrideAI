// The repositories a person last chose for Code impact and Find in code, per project, in this browser. Browser storage
// can be blocked or cleared, so every read and write is guarded and an empty answer means "all repositories".
const KEY = "strideai.codeScope.";

export function rememberedRepositories(projectId: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY + projectId) || "[]");
    return Array.isArray(value) ? value.filter((name): name is string => typeof name === "string").slice(0, 200) : [];
  } catch {
    return [];
  }
}

export function rememberRepositories(projectId: string, names: string[]): void {
  try {
    if (names.length) localStorage.setItem(KEY + projectId, JSON.stringify(names.slice(0, 200)));
    else localStorage.removeItem(KEY + projectId);
  } catch {
    // Not remembered; the choice still applies to this run.
  }
}
