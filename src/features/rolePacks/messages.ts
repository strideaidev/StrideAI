import en from "./messages.en";
type Messages = Record<keyof typeof en, string>;
export const ROLE_MESSAGES = {
  en,
  de: {
    rolesTitle: "Qualität und Rollen",
    rolesHint: "Visuelle Projektnachweise. KI erklärt Risiken; Sie genehmigen jede Änderung.",
    rolesQuality: "QA-Qualität",
    rolesQualityInsights: "QA-Erkenntnisse",
    rolesPo: "Product Owner",
    rolesSm: "Scrum Master",
    rolesManager: "Management",
    rolesRte: "Release Train Engineer",
    rolesPipeline: "Pipeline-Qualität",
    rolesRun: "Visuellen Bericht erstellen",
    rolesRefresh: "Zugriff aktualisieren",
    rolesWorking: "Projektnachweise werden gelesen...",
    rolesEvidence: "Warum diese Antwort",
    rolesUnknown: "Unbekannt",
    rolesNoData: "Für diesen Abschnitt liegen keine Nachweise vor.",
    rolesLocked: "Diese Funktion ist für dieses Projekt ausgeschaltet. Ein Projektadministrator kann sie in den Einstellungen einschalten.",
    rolesAllOff: "Alle Rollenbereiche sind deaktiviert. Aktivierung unter Einstellungen > Funktionen.",
    rolesPipelineInput: "Pipeline-Name oder ID (für pipelinebezogene Analysen erforderlich)",
    rolesIdsInput: "Arbeitselement-IDs (optional)",
    rolesPiInput: "PI (current, next oder genauer Name)",
    rolesAnalysis: "Analyse",
    rolesExplain: "Prioritäten mit KI erklären",
    rolesActions: "Aktionen prüfen",
    rolesHypothesis: "Ergebnishypothese",
    rolesKpi: "Ergebnis-KPI",
    rolesOutcomeEvidence: "Ergebnisnachweise",
    rolesFieldHint:
      "Optionales benutzerdefiniertes Feld. Nicht zugeordnete Daten bleiben unbekannt; bestehende Funktionen ändern sich nicht.",
    rolesTruncated: "Dieser Bericht ist eine begrenzte Stichprobe. Grenzen Sie den Umfang für vollständige Ergebnisse ein.",
    rolesQualityPrompt:
      "Zeige mit get_test_pool die visuelle Feature-Schichten-Matrix, Prüfwarteschlange und Freigabenachweise. Fehlende Nachweise bleiben unbekannt; Änderungen benötigen Genehmigung.",
    rolesInsightsPrompt:
      "Visualisiere mit get_quality_insights instabile Tests und Fehlergruppen. Frage zuerst nach der Pipeline; fehlende Ergebnisse sind keine bestandenen Tests.",
    rolesPoPrompt: "Zeige mit get_release_readiness visuelle Freigabenachweise, Lücken und nächste Schritte je Feature und Testschicht.",
    rolesSmPrompt:
      "Zeige mit get_sprint_risks Umfang, Kapazität, Blockierungsalter und nicht zugewiesene Arbeit des aktuellen Sprints visuell.",
    rolesManagerPrompt:
      "Zeige mit get_delivery_outlook visuelle Epic-Prognosen und Umfangsrisiken. Behalte Annahmen und unbekannte Wahrscheinlichkeiten bei.",
    rolesRtePrompt:
      "Zeige mit get_pi_readiness für den nächsten PI und get_dependency_heatmap Bereitschaftslücken und teamübergreifende Abhängigkeiten visuell.",
    rolesPipelinePrompt:
      "Erstelle mit get_quality_digest einen visuellen Qualitätsüberblick mit Artefaktverlauf, Fehlern und Prüfhinweisen. Frage nach Test- und Steward-Pipeline.",
    rolesLayeredPrompt:
      "Nutze list_test_plans und entwirf für #{id} manuelle Testszenarien in E2E-, API/Integrations-, UI- und Unit-Schichten mit Fehlerpfaden. Nutze konfigurierte Test-Pool-Schichten. Nur prüfbare Vorschläge, kein ausführbarer Testcode und keine Testausführung. Neue Fälle erfordern Genehmigung sowie StrideAI- und needs-review-Tags.",
    rolesAcceptancePrompt:
      "Visualisiere mit review_acceptance für #{id} die Akzeptanzkriterien anhand tatsächlicher Tests und gelieferter Pull Requests. Fehlende Nachweise bleiben unbekannt. Statusänderungen benötigen Genehmigung.",
  } satisfies Messages,
  es: {
    rolesTitle: "Calidad y roles",
    rolesHint: "Evidencia visual del proyecto. La IA explica riesgos; usted aprueba cada cambio.",
    rolesQuality: "Calidad QA",
    rolesQualityInsights: "Análisis QA",
    rolesPo: "Product Owner",
    rolesSm: "Scrum Master",
    rolesManager: "Dirección",
    rolesRte: "Release Train Engineer",
    rolesPipeline: "Calidad de canalización",
    rolesRun: "Crear informe visual",
    rolesRefresh: "Actualizar acceso",
    rolesWorking: "Leyendo evidencia del proyecto...",
    rolesEvidence: "Por qué esta respuesta",
    rolesUnknown: "Desconocido",
    rolesNoData: "No se encontró evidencia para esta sección.",
    rolesLocked: "Esta función está desactivada en este proyecto. Un administrador del proyecto puede activarla en Configuración.",
    rolesAllOff: "Todas las áreas de roles están desactivadas. Actívelas en Configuración > Funciones.",
    rolesPipelineInput: "Nombre o ID de canalización (necesario para análisis de canalización)",
    rolesIdsInput: "IDs de elementos (opcional)",
    rolesPiInput: "PI (current, next o nombre exacto)",
    rolesAnalysis: "Análisis",
    rolesExplain: "Explicar prioridades con IA",
    rolesActions: "Revisar acciones",
    rolesHypothesis: "Hipótesis del resultado",
    rolesKpi: "KPI del resultado",
    rolesOutcomeEvidence: "Evidencia del resultado",
    rolesFieldHint: "Campo personalizado opcional. Los datos no asignados siguen siendo desconocidos; las funciones existentes no cambian.",
    rolesTruncated: "Este informe es una muestra limitada. Reduzca el alcance antes de asumir que está completo.",
    rolesQualityPrompt:
      "Usa get_test_pool para mostrar la matriz visual por función y capa, la cola de revisión y las aprobaciones. Conserva los datos desconocidos y solicita aprobación para cambios.",
    rolesInsightsPrompt:
      "Usa get_quality_insights para visualizar pruebas inestables y grupos de fallos. Solicita primero una canalización; un resultado ausente no es una prueba aprobada.",
    rolesPoPrompt: "Usa get_release_readiness para mostrar evidencia visual, carencias y siguientes acciones por función y capa.",
    rolesSmPrompt:
      "Usa get_sprint_risks para visualizar alcance, capacidad, antigüedad de bloqueos y trabajo sin asignar del sprint actual.",
    rolesManagerPrompt:
      "Usa get_delivery_outlook para mostrar previsiones visuales de épicas y riesgos de alcance, conservando supuestos y probabilidades desconocidas.",
    rolesRtePrompt:
      "Usa get_pi_readiness para el próximo PI y get_dependency_heatmap para visualizar carencias y dependencias entre equipos.",
    rolesPipelinePrompt:
      "Usa get_quality_digest para visualizar historial de artefactos, fallos y recordatorios. Solicita las canalizaciones de pruebas y steward.",
    rolesLayeredPrompt:
      "Usa list_test_plans y para #{id}, propón escenarios manuales en capas E2E, API/integración, UI y unidad, incluidos errores. Reutiliza las capas configuradas. No generes código ejecutable ni ejecutes pruebas. Los casos nuevos requieren aprobación y etiquetas StrideAI y needs-review.",
    rolesAcceptancePrompt:
      "Usa review_acceptance para #{id} y visualiza cada criterio frente a pruebas y pull requests reales. Conserva los desconocidos. Un cambio de estado requiere aprobación.",
  } satisfies Messages,
  fr: {
    rolesTitle: "Qualité et rôles",
    rolesHint: "Des preuves visuelles du projet. L'IA explique les risques ; vous approuvez chaque changement.",
    rolesQuality: "Qualité QA",
    rolesQualityInsights: "Analyses QA",
    rolesPo: "Product Owner",
    rolesSm: "Scrum Master",
    rolesManager: "Direction",
    rolesRte: "Release Train Engineer",
    rolesPipeline: "Qualité des pipelines",
    rolesRun: "Créer le rapport visuel",
    rolesRefresh: "Actualiser l'accès",
    rolesWorking: "Lecture des preuves du projet...",
    rolesEvidence: "Pourquoi cette réponse",
    rolesUnknown: "Inconnu",
    rolesNoData: "Aucune preuve pour cette section.",
    rolesLocked: "Cette fonction est désactivée pour ce projet. Un administrateur du projet peut l'activer dans les Paramètres.",
    rolesAllOff: "Tous les rôles sont désactivés. Activez-les dans Paramètres > Fonctions.",
    rolesPipelineInput: "Nom ou ID du pipeline (nécessaire pour son analyse)",
    rolesIdsInput: "IDs des éléments (facultatif)",
    rolesPiInput: "PI (current, next ou nom exact)",
    rolesAnalysis: "Analyse",
    rolesExplain: "Expliquer les priorités avec l'IA",
    rolesActions: "Examiner les actions",
    rolesHypothesis: "Hypothèse de résultat",
    rolesKpi: "KPI de résultat",
    rolesOutcomeEvidence: "Preuves du résultat",
    rolesFieldHint: "Champ personnalisé facultatif. Les données non mappées restent inconnues ; les fonctions existantes ne changent pas.",
    rolesTruncated: "Ce rapport est un échantillon limité. Réduisez le périmètre avant de supposer qu'il est complet.",
    rolesQualityPrompt:
      "Utilise get_test_pool pour afficher la matrice visuelle fonctionnalités/couches, la file de revue et les validations. Garde les inconnues et demande une approbation pour toute modification.",
    rolesInsightsPrompt:
      "Utilise get_quality_insights pour visualiser les tests instables et groupes d'erreurs. Demande d'abord un pipeline ; une absence n'est pas un test réussi.",
    rolesPoPrompt: "Utilise get_release_readiness pour visualiser les preuves, lacunes et prochaines actions par fonctionnalité et couche.",
    rolesSmPrompt:
      "Utilise get_sprint_risks pour visualiser périmètre, capacité, ancienneté des blocages et travail non attribué du sprint actuel.",
    rolesManagerPrompt:
      "Utilise get_delivery_outlook pour visualiser les prévisions des epics et risques de périmètre, en conservant hypothèses et probabilités inconnues.",
    rolesRtePrompt:
      "Utilise get_pi_readiness pour le prochain PI et get_dependency_heatmap pour visualiser les lacunes et dépendances interéquipes.",
    rolesPipelinePrompt:
      "Utilise get_quality_digest pour visualiser historique des artefacts, erreurs et rappels de revue. Demande les pipelines de tests et steward.",
    rolesLayeredPrompt:
      "Utilise list_test_plans et pour #{id}, propose des scénarios manuels E2E, API/intégration, UI et unitaires avec chemins d'échec. Réutilise les couches configurées. Aucun code de test exécutable ni exécution. Les nouveaux cas exigent approbation et tags StrideAI et needs-review.",
    rolesAcceptancePrompt:
      "Utilise review_acceptance pour #{id} et visualise chaque critère avec les tests et pull requests réels. Les preuves manquantes restent inconnues. Un changement d'état exige approbation.",
  } satisfies Messages,
  tr: {
    rolesTitle: "Kalite ve rol çalışma alanı",
    rolesHint: "Projenizden görsel kanıtlar. Yapay zekâ riskleri açıklar; her değişikliği siz onaylarsınız.",
    rolesQualityPrompt:
      "get_test_pool ile özellik-katman kapsam matrisini, inceleme kuyruğunu ve onay kanıtlarını görselleştir. Eksik kanıt bilinmiyor olarak kalsın; değişiklikler için onay iste.",
    rolesInsightsPrompt:
      "get_quality_insights ile kararsız test gözlemlerini ve hata kümelerini görselleştir. Önce iş hattını sor; eksik sonuçları başarılı sayma.",
    rolesPoPrompt: "get_release_readiness ile özellik ve katman bazında sürüm kanıtlarını, eksikleri ve sonraki adımları görselleştir.",
    rolesSmPrompt: "get_sprint_risks ile mevcut sprintin kapsamını, kapasitesini, engel yaşını ve atanmamış işlerini görselleştir.",
    rolesManagerPrompt:
      "get_delivery_outlook ile epic tahminlerini ve kapsam büyümesi risklerini görselleştir; gözlenen hız varsayımlarını ve bilinmeyen olasılıkları koru.",
    rolesRtePrompt:
      "Sonraki PI için get_pi_readiness ve get_dependency_heatmap kullanarak hazırlık eksiklerini ve ekipler arası bağımlılık risklerini görselleştir.",
    rolesPipelinePrompt:
      "get_quality_digest ile artefakt geçmişini, hataları ve inceleme hatırlatmalarını görselleştir. Test ve steward iş hatlarını sor.",
    rolesLayeredPrompt:
      "list_test_plans kullan ve #{id} için hata yollarını da içeren E2E, API/entegrasyon, UI ve birim katmanlarında manuel test senaryoları öner. Yapılandırılmış Test Havuzu katmanlarını kullan. Çalıştırılabilir test kodu üretme veya test çalıştırma. Yeni testler onay ve StrideAI ile needs-review etiketleri gerektirir.",
    rolesAcceptancePrompt:
      "#{id} için review_acceptance ile her kabul kriterini gerçek test ve teslim edilmiş pull request kanıtlarıyla görselleştir. Eksik kanıt bilinmiyor olarak kalsın. Durum değişikliği onay gerektiren bir öneridir.",
    rolesQuality: "QA Kalite",
    rolesQualityInsights: "QA İçgörüleri",
    rolesPo: "Ürün Sahibi",
    rolesSm: "Scrum Master görünümü",
    rolesManager: "Yönetici",
    rolesRte: "Çevik sürüm treni mühendisi",
    rolesPipeline: "İş hattı kalitesi",
    rolesRun: "Görsel rapor oluştur",
    rolesRefresh: "Erişimi yenile",
    rolesWorking: "Proje kanıtları okunuyor...",
    rolesEvidence: "Bu yanıtın dayanağı",
    rolesUnknown: "Bilinmiyor",
    rolesNoData: "Bu bölüm için kanıt bulunamadı.",
    rolesLocked: "Bu özellik bu projede kapalı. Bir proje yöneticisi Ayarlar'dan açabilir.",
    rolesAllOff: "Tüm rol alanları bu proje için kapalı. Ayarlar > Özellikler bölümünden açılabilir.",
    rolesPipelineInput: "İş hattı adı veya kimliği (iş hattı analizi için gerekli)",
    rolesIdsInput: "İş öğesi kimlikleri (isteğe bağlı)",
    rolesPiInput: "PI (current, next veya tam ad)",
    rolesAnalysis: "Analiz",
    rolesExplain: "Öncelikleri yapay zekâyla açıkla",
    rolesActions: "İşlemleri incele",
    rolesHypothesis: "Sonuç hipotezi",
    rolesKpi: "Sonuç KPI değeri",
    rolesOutcomeEvidence: "Sonuç kanıtları",
    rolesFieldHint: "İsteğe bağlı özel alan. Eşlenmeyen veriler bilinmiyor olarak kalır; mevcut özellikler etkilenmez.",
    rolesTruncated: "Bu rapor sınırlı bir örneklemdir. Tamlığa güvenmeden önce kapsamı daraltın.",
  } satisfies Messages,
};
