import type en from "../messages.en";

const tr: typeof en = {
  toolDesignBacklog: "{source} için backlog tasarlanıyor",
  toolCreateBacklog: "{source} backlog'u oluşturuluyor",
  toolRecycleBacklog: "{count} iş öğesi Geri Dönüşüm Kutusu'na taşınıyor",

  backlogDraftMissing: "Bu taslak bu tarayıcıda yok. Bir backlog tasarımı, oluşturulana kadar hazırlandığı tarayıcıda kalır.",
  backlogNothingToCreate: "Oluşturmak için hiçbir şey seçili değil.",
  backlogFooter: "StrideAI tarafından {name} belgesinden tasarlandı.",
  backlogPrecheckFailed: "Azure DevOps {count} öğeyi reddedecekti, bu yüzden hiçbir şey oluşturulmadı. Düzeltmek için tasarımcıyı açın.",
  backlogCreateStopped: "{total} öğenin {done} tanesi oluşturuldu, sonra “{title}” öğesinde durdu: {reason}",
  backlogCreatedBrief: "{count} iş öğesi oluşturuldu, {updated} tanesi güncellendi.",
  backlogRecycleFailed: "{count} öğe Geri Dönüşüm Kutusu'na taşınamadı.",
  backlogRecycledBrief: "{count} iş öğesi Geri Dönüşüm Kutusu'na taşındı.",

  backlogApproveTitle: "{source} belgesinden backlog oluştur",
  backlogApproveVerb: "{count} oluştur",
  backlogApproveUpdates: "Bu belgeden daha önce oluşturulan öğelere {count} güncelleme",
  backlogApproveSprints: "Hikayeler önerilen sprintlere gider.",
  backlogApproveNoSprints: "Sprintler ekibin backlog'u olarak kalır.",
  backlogApprovePrecheck: "Azure DevOps önce her öğeyi kontrol eder; biri reddedilecekse hiçbir şey oluşturulmaz.",
  backlogRecycleApproveTitle: "Geri al: {count} iş öğesini Geri Dönüşüm Kutusu'na taşı",
  backlogRecycleApproveVerb: "{count} taşı",
  backlogRecycleApproveHint: "Geri Dönüşüm Kutusu'ndan geri yüklenebilirler:",
  riskRecyclesItems: "{count} iş öğesini Geri Dönüşüm Kutusu'na taşır.",

  backlogAttachmentComment: "Bu backlog'un tasarlandığı belge (yalnızca metin).",
};

export default tr;
