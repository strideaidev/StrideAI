import type en from "../messages.en";

const cs: typeof en = {
  toolDesignBacklog: "Navrhuje se backlog z {source}",
  toolCreateBacklog: "Vytváří se backlog z {source}",
  toolRecycleBacklog: "Přesouvá se {count} pracovních položek do Koše",

  backlogDraftMissing: "Tento koncept v tomto prohlížeči není. Návrh backlogu zůstává v prohlížeči, kde vznikl, dokud se nevytvoří.",
  backlogNothingToCreate: "Nic není vybráno k vytvoření.",
  backlogFooter: "Navrženo nástrojem StrideAI z {name}.",
  backlogPrecheckFailed: "Azure DevOps by odmítl {count} položek, takže se nic nevytvořilo. Otevřete návrhář a opravte je.",
  backlogCreateStopped: "Vytvořeno {done} z {total} položek, pak se zastavilo u „{title}“: {reason}",
  backlogCreatedBrief: "Vytvořeno {count} pracovních položek a aktualizováno {updated}.",
  backlogRecycleFailed: "{count} položek se nepodařilo přesunout do Koše.",
  backlogRecycledBrief: "Přesunuto {count} pracovních položek do Koše.",

  backlogApproveTitle: "Vytvořit backlog z {source}",
  backlogApproveVerb: "Vytvořit {count}",
  backlogApproveUpdates: "{count} aktualizací položek vytvořených dříve z tohoto dokumentu",
  backlogApproveSprints: "Příběhy půjdou do navržených sprintů.",
  backlogApproveNoSprints: "Sprinty zůstanou jako backlog týmu.",
  backlogApprovePrecheck: "Azure DevOps nejprve zkontroluje každou položku; kdyby některou odmítl, nevytvoří se nic.",
  backlogRecycleApproveTitle: "Zpět: přesunout {count} pracovních položek do Koše",
  backlogRecycleApproveVerb: "Přesunout {count}",
  backlogRecycleApproveHint: "Lze je obnovit z Koše:",
  riskRecyclesItems: "Přesune {count} pracovních položek do Koše.",

  backlogAttachmentComment: "Dokument, ze kterého byl tento backlog navržen (jen text).",
};

export default cs;
