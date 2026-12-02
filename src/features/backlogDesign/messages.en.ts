// Backlog design texts. Placeholders in braces are filled in by t().
const en = {
  toolDesignBacklog: "Designing a backlog from {source}",
  toolCreateBacklog: "Creating the backlog from {source}",
  toolRecycleBacklog: "Moving {count} work items to the Recycle Bin",

  backlogDraftMissing: "This draft isn't in this browser. A backlog design stays in the browser where it was made until it is created.",
  backlogNothingToCreate: "Nothing is selected to create.",
  backlogFooter: "Designed by StrideAI from {name}.",
  backlogPrecheckFailed: "Azure DevOps would refuse {count} items, so nothing was created. Open the designer to fix them.",
  backlogCreateStopped: "Created {done} of {total} items, then stopped at “{title}”: {reason}",
  backlogCreatedBrief: "Created {count} work items and updated {updated}.",
  backlogRecycleFailed: "{count} items couldn't be moved to the Recycle Bin.",
  backlogRecycledBrief: "Moved {count} work items to the Recycle Bin.",

  backlogApproveTitle: "Create the backlog from {source}",
  backlogApproveVerb: "Create {count}",
  backlogApproveUpdates: "{count} updates to items created from this document before",
  backlogApproveSprints: "Stories go into the suggested sprints.",
  backlogApproveNoSprints: "Sprints are left as the team's backlog.",
  backlogApprovePrecheck: "Azure DevOps checks every item first; if any would be refused, nothing is created.",
  backlogRecycleApproveTitle: "Undo: move {count} work items to the Recycle Bin",
  backlogRecycleApproveVerb: "Move {count}",
  backlogRecycleApproveHint: "They can be restored from the Recycle Bin:",
  riskRecyclesItems: "Moves {count} work items to the Recycle Bin.",

  backlogAttachmentComment: "The document this backlog was designed from (text only).",
};

export default en;
