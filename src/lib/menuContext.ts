// What a context menu hands an extension. Older pages pass the picked items when they ask for the menu; the current
// backlogs, boards and query results ask with only the menu's name and pass the picked items to the entry that is clicked.
// Anything can arrive, so nothing here trusts its shape.

interface MenuContext {
  workItemIds?: unknown;
  workItemId?: unknown;
  id?: unknown;
  ids?: unknown;
  query?: { id?: unknown; isFolder?: unknown };
  queryId?: unknown;
}

const asContext = (context: unknown): MenuContext => (context && typeof context === "object" ? (context as MenuContext) : {});

/** The picked work item IDs, once each, at most `limit`. */
export function pickedIds(context: unknown, limit = 60): number[] {
  const picked = asContext(context);
  const list = [picked.workItemIds, picked.ids].find(Array.isArray) || [picked.workItemId ?? picked.id];
  return [...new Set((list as unknown[]).map(Number).filter((id) => id > 0 && Number.isSafeInteger(id)))].slice(0, limit);
}

/** The query the menu was opened on, if any. A folder of the query tree is not a query. */
export function pickedQuery(context: unknown): string | undefined {
  const picked = asContext(context);
  if (picked.query?.isFolder) return undefined;
  const id = picked.query?.id || picked.queryId;
  return typeof id === "string" && id ? id : undefined;
}

/** The picked items from the click when the page hands them over then, otherwise from when the menu was asked for. */
export function pickedAtClick(clicked: unknown, shown: unknown, limit?: number): number[] {
  const now = pickedIds(clicked, limit);
  return now.length ? now : pickedIds(shown, limit);
}
