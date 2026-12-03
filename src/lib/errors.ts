/**
 * The message of an error or rejection reason, whatever was thrown. Azure DevOps' own services reject with an object
 * that carries the server's answer as text instead of an Error, which would otherwise read "[object Object]".
 */
export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (!error || typeof error !== "object") return String(error);
  const detail = error as { message?: unknown; responseText?: unknown; status?: unknown };
  if (typeof detail.message === "string" && detail.message) return detail.message;
  if (typeof detail.responseText === "string" && detail.responseText) {
    try {
      const message = (JSON.parse(detail.responseText) as { message?: unknown }).message;
      if (typeof message === "string" && message) return message;
    } catch {
      // Not JSON: the text itself is the answer.
    }
    return detail.responseText.slice(0, 300);
  }
  return typeof detail.status === "number" ? `Azure DevOps answered ${detail.status}.` : String(error);
}
