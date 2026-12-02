import type en from "../messages.en";

const pt: typeof en = {
  toolDesignBacklog: "Desenhando um backlog a partir de {source}",
  toolCreateBacklog: "Criando o backlog de {source}",
  toolRecycleBacklog: "Movendo {count} itens de trabalho para a Lixeira",

  backlogDraftMissing: "Este rascunho não está neste navegador. Um desenho de backlog fica no navegador onde foi feito até ser criado.",
  backlogNothingToCreate: "Nada está selecionado para criar.",
  backlogFooter: "Desenhado pelo StrideAI a partir de {name}.",
  backlogPrecheckFailed: "O Azure DevOps recusaria {count} itens, então nada foi criado. Abra o designer para corrigi-los.",
  backlogCreateStopped: "{done} de {total} itens criados, depois parou em “{title}”: {reason}",
  backlogCreatedBrief: "{count} itens de trabalho criados e {updated} atualizados.",
  backlogRecycleFailed: "{count} itens não puderam ser movidos para a Lixeira.",
  backlogRecycledBrief: "{count} itens de trabalho movidos para a Lixeira.",

  backlogApproveTitle: "Criar o backlog de {source}",
  backlogApproveVerb: "Criar {count}",
  backlogApproveUpdates: "{count} atualizações em itens criados antes a partir deste documento",
  backlogApproveSprints: "As histórias vão para os sprints sugeridos.",
  backlogApproveNoSprints: "Os sprints ficam como o backlog da equipe.",
  backlogApprovePrecheck: "O Azure DevOps confere cada item primeiro; se algum fosse recusado, nada é criado.",
  backlogRecycleApproveTitle: "Desfazer: mover {count} itens de trabalho para a Lixeira",
  backlogRecycleApproveVerb: "Mover {count}",
  backlogRecycleApproveHint: "Eles podem ser restaurados da Lixeira:",
  riskRecyclesItems: "Move {count} itens de trabalho para a Lixeira.",

  backlogAttachmentComment: "O documento a partir do qual este backlog foi desenhado (só texto).",
};

export default pt;
