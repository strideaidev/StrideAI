import type en from "../messages.en";

const es: typeof en = {
  toolDesignBacklog: "Diseñando un backlog a partir de {source}",
  toolCreateBacklog: "Creando el backlog de {source}",
  toolRecycleBacklog: "Moviendo {count} elementos de trabajo a la papelera de reciclaje",

  backlogDraftMissing:
    "Este borrador no está en este navegador. Un diseño de backlog se queda en el navegador donde se hizo hasta que se crea.",
  backlogNothingToCreate: "No hay nada seleccionado para crear.",
  backlogFooter: "Diseñado por StrideAI a partir de {name}.",
  backlogPrecheckFailed: "Azure DevOps rechazaría {count} elementos, así que no se creó nada. Abra el diseñador para corregirlos.",
  backlogCreateStopped: "Se crearon {done} de {total} elementos y se detuvo en “{title}”: {reason}",
  backlogCreatedBrief: "Se crearon {count} elementos de trabajo y se actualizaron {updated}.",
  backlogRecycleFailed: "{count} elementos no se pudieron mover a la papelera de reciclaje.",
  backlogRecycledBrief: "Se movieron {count} elementos de trabajo a la papelera de reciclaje.",

  backlogApproveTitle: "Crear el backlog de {source}",
  backlogApproveVerb: "Crear {count}",
  backlogApproveUpdates: "{count} actualizaciones de elementos creados antes desde este documento",
  backlogApproveSprints: "Las historias van a los sprints sugeridos.",
  backlogApproveNoSprints: "Los sprints quedan como el backlog del equipo.",
  backlogApprovePrecheck: "Azure DevOps comprueba primero cada elemento; si alguno se rechazaría, no se crea nada.",
  backlogRecycleApproveTitle: "Deshacer: mover {count} elementos de trabajo a la papelera de reciclaje",
  backlogRecycleApproveVerb: "Mover {count}",
  backlogRecycleApproveHint: "Se pueden restaurar desde la papelera de reciclaje:",
  riskRecyclesItems: "Mueve {count} elementos de trabajo a la papelera de reciclaje.",

  backlogAttachmentComment: "El documento a partir del cual se diseñó este backlog (solo texto).",
};

export default es;
