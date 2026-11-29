import en from "./messages.en";
export const DELIVERY_MESSAGES = {
  en,
  de: {
    toolReleaseReadiness:
      "Erstelle eine evidenzbasierte Release-Bereitschaftsansicht nach Feature für den ausgewählten Sprint. Fehlende Nachweise sind unbekannt, niemals grün.",
    labelReleaseReadiness: "Release-Bereitschaft wird geprüft",
    toolReviewAcceptance:
      "Prüfe die Abnahmekriterien eines Arbeitselements anhand verknüpfter abgeschlossener Pull Requests und tatsächlicher Testplan-Ergebnisse. Nur lesend; ein Statusupdate wird nur vorgeschlagen, wenn jedes Kriterium durch einen bestandenen verknüpften Test belegt ist und genau ein abgeschlossener Status existiert.",
    labelReviewAcceptance: "Abnahmenachweise werden geprüft",
    toolFeatureOutcomes:
      "Lies optionale zugeordnete Felder für Hypothese, KPI und Nachweis ausgewählter Arbeitselemente. Nicht zugeordnete Felder bleiben unbekannt; Ergebnisse werden nicht abgeleitet.",
    labelFeatureOutcomes: "Feature-Ergebnisse werden gelesen",
    toolDemoDigest:
      "Fasse abgeschlossene Pull Requests, verknüpfte Arbeitselemente und Pipeline-Testergebnisse im Zeitraum seit der letzten Demo zusammen. Dokument- oder Wiki-Aktionen werden nur vorgeschlagen.",
    labelDemoDigest: "Demo-Zusammenfassung wird erstellt",
    toolSprintRisks:
      "Analysiere Umfangsänderungen, WIP und Kapazität, Blockierungsdauer, nicht zugewiesene Arbeit und wahrscheinliche Überträge anhand zugeordneter Statuskategorien und klarer Regeln.",
    labelSprintRisks: "Sprint-Risiken werden geprüft",
    toolImpediments:
      "Liste erkannte blockierte Arbeit und optionale manuelle Arbeitselement-IDs mit beobachtetem oder geschätztem Alter. Schlage nur bestehende Kommentaraktionen vor.",
    labelImpediments: "Hindernisse werden gesammelt",
    toolRetroFacts:
      "Erstelle ein Faktenpaket für die Retrospektive anhand des vorhandenen Sprintberichts. Zeige Beobachtungen statt abgeleiteter Ursachen oder Stimmungen; Dokument-/Wiki-Aktionen werden nur vorgeschlagen.",
    labelRetroFacts: "Retrospektiven-Fakten werden gesammelt",
    toolStandupBrief:
      "Erstelle ein tägliches Stand-up-Briefing aus Änderungen und Hinweisen des vorhandenen Sprintberichts. Es werden keine Zuweisungen oder Änderungen vorgenommen.",
    labelStandupBrief: "Stand-up-Briefing wird erstellt",
    readinessUnknown: "Unbekannt",
    readinessReady: "Bereit",
    readinessAtRisk: "Gefährdet",
    noEvidence: "Kein Nachweis",
    saveWikiAction: "Fakten im Wiki speichern",
    createDocumentAction: "Als Dokument anzeigen",
    observed: "Beobachtet",
    inferred: "Abgeleitet",
    notAssessed: "Nicht bewertet",
  },
  es: {
    toolReleaseReadiness:
      "Crea un panel de preparación del lanzamiento basado en evidencias por función para el sprint seleccionado. La evidencia ausente es desconocida, nunca verde.",
    labelReleaseReadiness: "Comprobando la preparación del lanzamiento",
    toolReviewAcceptance:
      "Revisa los criterios de aceptación de un elemento de trabajo frente a solicitudes de incorporación completadas vinculadas y resultados reales de Test Plans. Solo lectura; propone un cambio de estado únicamente si cada criterio tiene evidencia de una prueba vinculada aprobada y existe un único estado Completed.",
    labelReviewAcceptance: "Revisando evidencia de aceptación",
    toolFeatureOutcomes:
      "Lee los campos opcionales asignados de hipótesis, KPI y evidencia para los elementos seleccionados. Los campos sin asignar siguen siendo desconocidos; no se infieren resultados.",
    labelFeatureOutcomes: "Leyendo resultados de funciones",
    toolDemoDigest:
      "Resume las solicitudes completadas, los elementos vinculados y los resultados de pruebas de canalización en el período desde la última demostración. Sugiere acciones de documento o wiki, sin escribir automáticamente.",
    labelDemoDigest: "Creando el resumen de demostración",
    toolSprintRisks:
      "Analiza cambios de alcance, WIP y capacidad, antigüedad de bloqueos, trabajo sin asignar y probable arrastre usando categorías de estado asignadas y reglas explícitas.",
    labelSprintRisks: "Comprobando riesgos del sprint",
    toolImpediments:
      "Enumera el trabajo bloqueado detectado y los IDs manuales opcionales con antigüedad observada o estimada. Solo sugiere acciones de comentario existentes.",
    labelImpediments: "Recopilando impedimentos",
    toolRetroFacts:
      "Crea un paquete de hechos para la retrospectiva a partir del informe de sprint existente. Muestra observaciones, no causas ni sentimientos inferidos; solo sugiere acciones de documento/wiki.",
    labelRetroFacts: "Recopilando hechos retrospectivos",
    toolStandupBrief:
      "Crea un resumen diario a partir de los cambios y alertas del informe de sprint existente. No se asigna ni actualiza trabajo.",
    labelStandupBrief: "Preparando el resumen diario",
    readinessUnknown: "Desconocido",
    readinessReady: "Listo",
    readinessAtRisk: "En riesgo",
    noEvidence: "Sin evidencia",
    saveWikiAction: "Guardar hechos en el wiki",
    createDocumentAction: "Previsualizar como documento",
    observed: "Observado",
    inferred: "Inferido",
    notAssessed: "No evaluado",
  },
  fr: {
    toolReleaseReadiness:
      "Créez un tableau de préparation à la mise en production fondé sur les preuves par fonctionnalité pour le sprint sélectionné. Une preuve manquante est inconnue, jamais verte.",
    labelReleaseReadiness: "Vérification de la préparation de la version",
    toolReviewAcceptance:
      "Examinez les critères d’acceptation d’un élément à partir des demandes de tirage terminées associées et des résultats réels de Test Plans. Lecture seule ; ne proposez un changement d’état que si chaque critère a une preuve de test associé réussie et qu’un seul état Completed existe.",
    labelReviewAcceptance: "Examen des preuves d’acceptation",
    toolFeatureOutcomes:
      "Lisez les champs facultatifs mappés d’hypothèse, de KPI et de preuve pour les éléments sélectionnés. Les champs non mappés restent inconnus ; aucun résultat n’est déduit.",
    labelFeatureOutcomes: "Lecture des résultats de fonctionnalité",
    toolDemoDigest:
      "Résumez les demandes terminées, les éléments associés et les résultats de tests du pipeline depuis la dernière démonstration. Suggérez des actions de document ou de wiki sans écrire automatiquement.",
    labelDemoDigest: "Création du résumé de démonstration",
    toolSprintRisks:
      "Analysez les changements de périmètre, le WIP et la capacité, l’ancienneté des blocages, le travail non attribué et le report probable à l’aide des catégories d’état mappées et de règles explicites.",
    labelSprintRisks: "Vérification des risques du sprint",
    toolImpediments:
      "Répertoriez le travail bloqué détecté et les identifiants manuels facultatifs avec un âge observé ou estimé. Suggérez uniquement des actions de commentaire existantes.",
    labelImpediments: "Collecte des obstacles",
    toolRetroFacts:
      "Créez un ensemble de faits rétrospectifs à partir du rapport de sprint existant. Présentez des observations, pas des causes ou sentiments déduits ; suggérez uniquement des actions de document/wiki.",
    labelRetroFacts: "Collecte des faits rétrospectifs",
    toolStandupBrief:
      "Créez un compte rendu quotidien à partir des changements et alertes du rapport de sprint existant. Aucune attribution ou mise à jour n’est effectuée.",
    labelStandupBrief: "Préparation du compte rendu quotidien",
    readinessUnknown: "Inconnu",
    readinessReady: "Prêt",
    readinessAtRisk: "À risque",
    noEvidence: "Aucune preuve",
    saveWikiAction: "Enregistrer les faits dans le wiki",
    createDocumentAction: "Prévisualiser en document",
    observed: "Observé",
    inferred: "Déduit",
    notAssessed: "Non évalué",
  },
  tr: {
    toolReleaseReadiness:
      "Seçilen sprint için özellik bazında kanıta dayalı sürüm hazırlık panosu oluşturur. Eksik kanıt bilinmiyor olarak kalır, asla yeşil sayılmaz.",
    labelReleaseReadiness: "Sürüm hazırlığı denetleniyor",
    toolReviewAcceptance:
      "Bir iş öğesinin kabul ölçütlerini bağlantılı tamamlanmış PR'lar ve gerçek Test Plans sonuçlarıyla inceler. Salt okunurdur; yalnızca her ölçüt için başarılı bağlantılı test kanıtı ve tek bir Completed durumu varsa durum değişikliği önerir.",
    labelReviewAcceptance: "Kabul kanıtı inceleniyor",
    toolFeatureOutcomes:
      "Seçili iş öğelerinin isteğe bağlı eşlenmiş hipotez, KPI ve kanıt alanlarını okur. Eşlenmemiş alanlar bilinmiyor kalır; sonuç çıkarımı yapılmaz.",
    labelFeatureOutcomes: "Özellik sonuçları okunuyor",
    toolDemoDigest:
      "Son demodan bu yana tamamlanan PR'ları, bağlantılı iş öğelerini ve işlem hattı test sonuçlarını özetler. Belge veya wiki eylemleri önerir, otomatik yazmaz.",
    labelDemoDigest: "Demo özeti hazırlanıyor",
    toolSprintRisks:
      "Eşlenmiş durum kategorileri ve açık kurallarla kapsam değişimini, WIP ve kapasiteyi, engel yaşını, atanmamış işleri ve olası devri analiz eder.",
    labelSprintRisks: "Sprint riskleri denetleniyor",
    toolImpediments:
      "Algılanan engelli işleri ve isteğe bağlı manuel iş öğesi kimliklerini gözlenen veya tahmini yaşla listeler. Yalnızca mevcut yorum eylemlerini önerir.",
    labelImpediments: "Engeller toplanıyor",
    toolRetroFacts:
      "Mevcut sprint raporundan retrospektif için olguları derler. Çıkarılmış neden veya duygu yerine gözlemleri gösterir; yalnızca belge/wiki eylemleri önerir.",
    labelRetroFacts: "Retrospektif olguları toplanıyor",
    toolStandupBrief:
      "Mevcut sprint raporundaki değişiklik ve dikkat listelerinden günlük ayaküstü toplantı özeti hazırlar. Atama veya güncelleme yapmaz.",
    labelStandupBrief: "Günlük özet hazırlanıyor",
    readinessUnknown: "Bilinmiyor",
    readinessReady: "Hazır",
    readinessAtRisk: "Risk altında",
    noEvidence: "Kanıt yok",
    saveWikiAction: "Olguları wiki'ye kaydet",
    createDocumentAction: "Belge olarak önizle",
    observed: "Gözlenen",
    inferred: "Çıkarılan",
    notAssessed: "Değerlendirilmedi",
  },
};
