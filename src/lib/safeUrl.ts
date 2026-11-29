/** An http(s) link target, or undefined; keeps javascript:, data:, and other schemes from tool results or shared data out of links. */
export function safeHref(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}
