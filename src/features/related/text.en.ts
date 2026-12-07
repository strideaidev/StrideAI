// The Similar items and parent summary words: the Related section of the StrideAI box. They load with it, not with the
// chat page.
const en = {
  featureTitle: "Similar items and parent summary",
  featureHint:
    "Two lines in the StrideAI box: the parent's title, state and how far its children have come, and up to three items that read most like this one, each with how alike they are. Mark as duplicate adds the link to the open form, and nothing is saved until you save the item.",
  parent: "Parent",
  parentProgress: "{percent}% done",
  similar: "Looks like",
  likely: "likely duplicate",
  alike: "{percent}% alike",
  linked: "already linked as duplicate",
  markDuplicate: "Mark as duplicate",
  confirm: "Link this item as a duplicate of #{id}? The link goes into the form; save the item to keep it.",
  yes: "Add the link",
  cancel: "Cancel",
  added: "Link added to the form. Save the item to keep it.",
  addFailed: "The link could not be added: {error}",
  loadFailed: "Related items could not be read: {error}",
};

export type RelatedTextKey = keyof typeof en;
export default en;
