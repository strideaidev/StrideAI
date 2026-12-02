import type en from "../messages.en";

const fr: typeof en = {
  toolDesignBacklog: "Conception d'un backlog à partir de {source}",
  toolCreateBacklog: "Création du backlog de {source}",
  toolRecycleBacklog: "Déplacement de {count} éléments de travail vers la corbeille",

  backlogDraftMissing:
    "Ce brouillon n'est pas dans ce navigateur. Une conception de backlog reste dans le navigateur où elle a été faite jusqu'à sa création.",
  backlogNothingToCreate: "Rien n'est sélectionné pour la création.",
  backlogFooter: "Conçu par StrideAI à partir de {name}.",
  backlogPrecheckFailed: "Azure DevOps refuserait {count} éléments, donc rien n'a été créé. Ouvrez le concepteur pour les corriger.",
  backlogCreateStopped: "{done} éléments sur {total} créés, puis arrêt sur « {title} » : {reason}",
  backlogCreatedBrief: "{count} éléments de travail créés et {updated} mis à jour.",
  backlogRecycleFailed: "{count} éléments n'ont pas pu être déplacés vers la corbeille.",
  backlogRecycledBrief: "{count} éléments de travail déplacés vers la corbeille.",

  backlogApproveTitle: "Créer le backlog de {source}",
  backlogApproveVerb: "Créer {count}",
  backlogApproveUpdates: "{count} mises à jour d'éléments déjà créés à partir de ce document",
  backlogApproveSprints: "Les stories vont dans les sprints suggérés.",
  backlogApproveNoSprints: "Les sprints restent sur le backlog de l'équipe.",
  backlogApprovePrecheck: "Azure DevOps vérifie d'abord chaque élément ; si l'un d'eux serait refusé, rien n'est créé.",
  backlogRecycleApproveTitle: "Annuler : déplacer {count} éléments de travail vers la corbeille",
  backlogRecycleApproveVerb: "Déplacer {count}",
  backlogRecycleApproveHint: "Ils peuvent être restaurés depuis la corbeille :",
  riskRecyclesItems: "Déplace {count} éléments de travail vers la corbeille.",

  backlogAttachmentComment: "Le document à partir duquel ce backlog a été conçu (texte seul).",
};

export default fr;
