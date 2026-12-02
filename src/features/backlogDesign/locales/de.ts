import type en from "../messages.en";

const de: typeof en = {
  toolDesignBacklog: "Backlog aus {source} wird entworfen",
  toolCreateBacklog: "Backlog aus {source} wird erstellt",
  toolRecycleBacklog: "{count} Arbeitselemente werden in den Papierkorb verschoben",

  backlogDraftMissing:
    "Dieser Entwurf ist nicht in diesem Browser. Ein Backlog-Entwurf bleibt bis zum Erstellen in dem Browser, in dem er entstand.",
  backlogNothingToCreate: "Nichts zum Erstellen ausgewählt.",
  backlogFooter: "Von StrideAI aus {name} entworfen.",
  backlogPrecheckFailed:
    "Azure DevOps würde {count} Elemente ablehnen, daher wurde nichts erstellt. Öffnen Sie den Designer, um sie zu korrigieren.",
  backlogCreateStopped: "{done} von {total} Elementen erstellt, dann bei „{title}“ gestoppt: {reason}",
  backlogCreatedBrief: "{count} Arbeitselemente erstellt und {updated} aktualisiert.",
  backlogRecycleFailed: "{count} Elemente konnten nicht in den Papierkorb verschoben werden.",
  backlogRecycledBrief: "{count} Arbeitselemente in den Papierkorb verschoben.",

  backlogApproveTitle: "Backlog aus {source} erstellen",
  backlogApproveVerb: "{count} erstellen",
  backlogApproveUpdates: "{count} Aktualisierungen an früher aus diesem Dokument erstellten Elementen",
  backlogApproveSprints: "Storys kommen in die vorgeschlagenen Sprints.",
  backlogApproveNoSprints: "Sprints bleiben auf dem Backlog des Teams.",
  backlogApprovePrecheck: "Azure DevOps prüft zuerst jedes Element; würde eines abgelehnt, wird nichts erstellt.",
  backlogRecycleApproveTitle: "Rückgängig: {count} Arbeitselemente in den Papierkorb verschieben",
  backlogRecycleApproveVerb: "{count} verschieben",
  backlogRecycleApproveHint: "Sie lassen sich aus dem Papierkorb wiederherstellen:",
  riskRecyclesItems: "Verschiebt {count} Arbeitselemente in den Papierkorb.",

  backlogAttachmentComment: "Das Dokument, aus dem dieser Backlog entworfen wurde (nur Text).",
};

export default de;
