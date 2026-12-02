import type en from "../messages.en";

const it: typeof en = {
  toolDesignBacklog: "Progettazione di un backlog da {source}",
  toolCreateBacklog: "Creazione del backlog da {source}",
  toolRecycleBacklog: "Spostamento di {count} elementi di lavoro nel Cestino",

  backlogDraftMissing:
    "Questa bozza non è in questo browser. Un progetto di backlog resta nel browser in cui è stato fatto finché non viene creato.",
  backlogNothingToCreate: "Nulla è selezionato da creare.",
  backlogFooter: "Progettato da StrideAI a partire da {name}.",
  backlogPrecheckFailed: "Azure DevOps rifiuterebbe {count} elementi, quindi non è stato creato nulla. Apri il designer per correggerli.",
  backlogCreateStopped: "Creati {done} elementi su {total}, poi fermato su “{title}”: {reason}",
  backlogCreatedBrief: "Creati {count} elementi di lavoro e aggiornati {updated}.",
  backlogRecycleFailed: "{count} elementi non sono stati spostati nel Cestino.",
  backlogRecycledBrief: "Spostati {count} elementi di lavoro nel Cestino.",

  backlogApproveTitle: "Crea il backlog da {source}",
  backlogApproveVerb: "Crea {count}",
  backlogApproveUpdates: "{count} aggiornamenti a elementi creati prima da questo documento",
  backlogApproveSprints: "Le storie vanno negli sprint suggeriti.",
  backlogApproveNoSprints: "Gli sprint restano quelli del backlog del team.",
  backlogApprovePrecheck: "Azure DevOps controlla prima ogni elemento; se uno venisse rifiutato, non si crea nulla.",
  backlogRecycleApproveTitle: "Annulla: sposta {count} elementi di lavoro nel Cestino",
  backlogRecycleApproveVerb: "Sposta {count}",
  backlogRecycleApproveHint: "Si possono ripristinare dal Cestino:",
  riskRecyclesItems: "Sposta {count} elementi di lavoro nel Cestino.",

  backlogAttachmentComment: "Il documento da cui è stato progettato questo backlog (solo testo).",
};

export default it;
