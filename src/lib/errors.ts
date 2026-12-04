/**
 * Azure DevOps' data service starts its messages with a database marker (`%error="1660002";%:`) and often sends the
 * same line twice. Only the sentence is for people.
 */
function plain(text: string): string {
  const marker = /%error="\d+";%:/;
  if (!marker.test(text)) return text;
  const parts = text
    .split(marker)
    .map((part) => part.trim())
    .filter(Boolean);
  return [...new Set(parts)].join(" ") || text;
}

/**
 * The message of an error or rejection reason, whatever was thrown. Azure DevOps' own services reject with an object
 * that carries the server's answer as text instead of an Error, which would otherwise read "[object Object]".
 */
export function errorText(error: unknown): string {
  if (error instanceof Error) return plain(error.message);
  if (!error || typeof error !== "object") return String(error);
  const detail = error as { message?: unknown; responseText?: unknown; status?: unknown };
  if (typeof detail.message === "string" && detail.message) return plain(detail.message);
  if (typeof detail.responseText === "string" && detail.responseText) {
    try {
      const message = (JSON.parse(detail.responseText) as { message?: unknown }).message;
      if (typeof message === "string" && message) return plain(message);
    } catch {
      // Not JSON: the text itself is the answer.
    }
    return plain(detail.responseText).slice(0, 300);
  }
  return typeof detail.status === "number" ? `Azure DevOps answered ${detail.status}.` : String(error);
}
