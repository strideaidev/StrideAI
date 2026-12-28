// Reads what the cards show: the picked items' own fields, only those the project has, and their parents' titles.
import { AdoProject, getFieldDefinitions, getWorkItemsMany } from "../../platform/ado";
import { CARD_FIELDS, ESTIMATE_FIELDS, PRINT_LIMIT, PrintCard, toCard } from "./cards";

export interface LoadedCards {
  cards: PrintCard[];
  /** More items were picked than PRINT_LIMIT. */
  capped: boolean;
  /** Picked items that could not be read: in another project, deleted, or not visible to this person. */
  missing: number;
}

export async function loadCards(project: AdoProject, selected: number[]): Promise<LoadedCards> {
  const ids = selected.slice(0, PRINT_LIMIT);
  const definitions = await getFieldDefinitions(project).catch(() => new Map<string, unknown>());
  // Asking for a field the project doesn't have fails the whole read, so only its own estimate fields are requested.
  const estimates = ESTIMATE_FIELDS.filter((field) => definitions.has(field.toLowerCase()));
  const items = await getWorkItemsMany(project, ids, [...CARD_FIELDS, ...estimates]);
  const parentIds = [...new Set(items.map((item) => Number(item.fields["System.Parent"])).filter((id) => id > 0))];
  const parents = await getWorkItemsMany(project, parentIds, ["System.Title"]).catch(() => []);
  const titles = new Map(parents.map((parent) => [parent.id, String(parent.fields["System.Title"] || "")]));
  const byId = new Map(items.map((item) => [item.id, item]));
  // In the order they were picked, which is the order of the backlog or the query.
  const cards = ids.flatMap((id) => {
    const item = byId.get(id);
    return item ? [toCard(id, item.fields, titles)] : [];
  });
  return { cards, capped: selected.length > PRINT_LIMIT, missing: ids.length - cards.length };
}
