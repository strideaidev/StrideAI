import type en from "../messages.en";

const pl: typeof en = {
  toolDesignBacklog: "Projektowanie backlogu z {source}",
  toolCreateBacklog: "Tworzenie backlogu z {source}",
  toolRecycleBacklog: "Przenoszenie {count} elementów roboczych do Kosza",

  backlogDraftMissing:
    "Tego szkicu nie ma w tej przeglądarce. Projekt backlogu zostaje w przeglądarce, w której powstał, aż do utworzenia.",
  backlogNothingToCreate: "Nic nie jest wybrane do utworzenia.",
  backlogFooter: "Zaprojektowane przez StrideAI na podstawie {name}.",
  backlogPrecheckFailed: "Azure DevOps odrzuciłby {count} elementów, więc nic nie utworzono. Otwórz projektant, aby je poprawić.",
  backlogCreateStopped: "Utworzono {done} z {total} elementów, potem zatrzymano na „{title}”: {reason}",
  backlogCreatedBrief: "Utworzono {count} elementów roboczych i zaktualizowano {updated}.",
  backlogRecycleFailed: "Nie udało się przenieść {count} elementów do Kosza.",
  backlogRecycledBrief: "Przeniesiono {count} elementów roboczych do Kosza.",

  backlogApproveTitle: "Utwórz backlog z {source}",
  backlogApproveVerb: "Utwórz {count}",
  backlogApproveUpdates: "{count} aktualizacji elementów utworzonych wcześniej z tego dokumentu",
  backlogApproveSprints: "Historyjki trafią do sugerowanych sprintów.",
  backlogApproveNoSprints: "Sprinty zostają jak w backlogu zespołu.",
  backlogApprovePrecheck: "Azure DevOps najpierw sprawdza każdy element; jeśli któryś zostałby odrzucony, nic nie powstanie.",
  backlogRecycleApproveTitle: "Cofnij: przenieś {count} elementów roboczych do Kosza",
  backlogRecycleApproveVerb: "Przenieś {count}",
  backlogRecycleApproveHint: "Można je przywrócić z Kosza:",
  riskRecyclesItems: "Przenosi {count} elementów roboczych do Kosza.",

  backlogAttachmentComment: "Dokument, z którego zaprojektowano ten backlog (tylko tekst).",
};

export default pl;
