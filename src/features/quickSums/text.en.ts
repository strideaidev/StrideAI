// The Quick sums dialog's own words. They load with the dialog and with Settings, not with the chat.
const en = {
  featureTitle: "Quick sums on a selection",
  featureHint:
    "A Quick sums entry in the StrideAI menu on backlogs, boards and query results: the totals of points, effort and hours for the selected items, and how far they have come. It only reads and uses no AI.",
  off: "Quick sums is turned off for this project. A project administrator can turn it on in StrideAI Settings > Features.",
  none: "No work items were selected.",
  failed: "The selected items could not be read: {error}",
  percentDone: "{percent}% done",
  doneItems: "{done} of {total} items done",
  hoursDone: "{percent}% by hours",
  hoursHow: "Completed Work out of Completed Work plus Remaining Work.",
  removed: "{count} removed, left out of the percentage",
  colField: "Field",
  colTotal: "Total",
  colItems: "Items with a value",
  noNumbers: "None of these items has points, effort or hours.",
  capped: "Only the first {count} selected items were counted.",
  missing: "{count} selected items could not be read. They may be in another project.",
};

export type SumsTextKey = keyof typeof en;
export default en;
