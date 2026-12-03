import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  coverageMore: "Další testy:",
  coverageFocusSmoke: "Smoke",
  coverageFocusNegative: "Negativní a hraniční",
  coverageFocusSecurity: "Zabezpečení",
  coverageFocusAccessibility: "Přístupnost",
  coverageFocusPerformance: "Výkon",
  coverageFocusRegression: "Regresní",
  coveragePriority: "Priorita",
  coverageTestData: "Testovací data",
  coverageCovers: "Pokrývá: {list}",
  coverageStillMissing: "Stále nepokryto:",
  coverageSharedStep: "Sdílené kroky #{id}",
  coverageParameters: "Spustí se jednou pro každý řádek:",
  coverageRuns: "{count} spuštění",
};

const de: Text = {
  coverageMore: "Weitere Tests:",
  coverageFocusSmoke: "Smoke",
  coverageFocusNegative: "Negativ und Grenzfälle",
  coverageFocusSecurity: "Sicherheit",
  coverageFocusAccessibility: "Barrierefreiheit",
  coverageFocusPerformance: "Leistung",
  coverageFocusRegression: "Regression",
  coveragePriority: "Priorität",
  coverageTestData: "Testdaten",
  coverageCovers: "Deckt ab: {list}",
  coverageStillMissing: "Noch nicht abgedeckt:",
  coverageSharedStep: "Gemeinsame Schritte #{id}",
  coverageParameters: "Läuft einmal pro Zeile:",
  coverageRuns: "{count} Durchläufe",
};

const es: Text = {
  coverageMore: "Más pruebas:",
  coverageFocusSmoke: "Humo",
  coverageFocusNegative: "Negativas y límites",
  coverageFocusSecurity: "Seguridad",
  coverageFocusAccessibility: "Accesibilidad",
  coverageFocusPerformance: "Rendimiento",
  coverageFocusRegression: "Regresión",
  coveragePriority: "Prioridad",
  coverageTestData: "Datos de prueba",
  coverageCovers: "Cubre: {list}",
  coverageStillMissing: "Aún sin cubrir:",
  coverageSharedStep: "Pasos compartidos #{id}",
  coverageParameters: "Se ejecuta una vez por cada fila:",
  coverageRuns: "{count} ejecuciones",
};

const fr: Text = {
  coverageMore: "Autres tests :",
  coverageFocusSmoke: "Smoke",
  coverageFocusNegative: "Négatifs et limites",
  coverageFocusSecurity: "Sécurité",
  coverageFocusAccessibility: "Accessibilité",
  coverageFocusPerformance: "Performances",
  coverageFocusRegression: "Régression",
  coveragePriority: "Priorité",
  coverageTestData: "Données de test",
  coverageCovers: "Couvre : {list}",
  coverageStillMissing: "Toujours non couvert :",
  coverageSharedStep: "Étapes partagées #{id}",
  coverageParameters: "S’exécute une fois par ligne :",
  coverageRuns: "{count} exécutions",
};

const it: Text = {
  coverageMore: "Altri test:",
  coverageFocusSmoke: "Smoke",
  coverageFocusNegative: "Negativi e limite",
  coverageFocusSecurity: "Sicurezza",
  coverageFocusAccessibility: "Accessibilità",
  coverageFocusPerformance: "Prestazioni",
  coverageFocusRegression: "Regressione",
  coveragePriority: "Priorità",
  coverageTestData: "Dati di test",
  coverageCovers: "Copre: {list}",
  coverageStillMissing: "Ancora non coperto:",
  coverageSharedStep: "Passaggi condivisi #{id}",
  coverageParameters: "Eseguito una volta per ogni riga:",
  coverageRuns: "{count} esecuzioni",
};

const ja: Text = {
  coverageMore: "追加のテスト:",
  coverageFocusSmoke: "スモーク",
  coverageFocusNegative: "異常系と境界値",
  coverageFocusSecurity: "セキュリティ",
  coverageFocusAccessibility: "アクセシビリティ",
  coverageFocusPerformance: "パフォーマンス",
  coverageFocusRegression: "回帰",
  coveragePriority: "優先度",
  coverageTestData: "テスト データ",
  coverageCovers: "対象: {list}",
  coverageStillMissing: "まだカバーされていません:",
  coverageSharedStep: "共有ステップ #{id}",
  coverageParameters: "行ごとに 1 回実行されます:",
  coverageRuns: "{count} 回実行",
};

const ko: Text = {
  coverageMore: "추가 테스트:",
  coverageFocusSmoke: "스모크",
  coverageFocusNegative: "부정 및 경계",
  coverageFocusSecurity: "보안",
  coverageFocusAccessibility: "접근성",
  coverageFocusPerformance: "성능",
  coverageFocusRegression: "회귀",
  coveragePriority: "우선순위",
  coverageTestData: "테스트 데이터",
  coverageCovers: "포함: {list}",
  coverageStillMissing: "아직 포함되지 않음:",
  coverageSharedStep: "공유 단계 #{id}",
  coverageParameters: "행마다 한 번씩 실행됩니다:",
  coverageRuns: "{count}회 실행",
};

const pl: Text = {
  coverageMore: "Więcej testów:",
  coverageFocusSmoke: "Dymne",
  coverageFocusNegative: "Negatywne i brzegowe",
  coverageFocusSecurity: "Bezpieczeństwo",
  coverageFocusAccessibility: "Dostępność",
  coverageFocusPerformance: "Wydajność",
  coverageFocusRegression: "Regresyjne",
  coveragePriority: "Priorytet",
  coverageTestData: "Dane testowe",
  coverageCovers: "Pokrywa: {list}",
  coverageStillMissing: "Nadal niepokryte:",
  coverageSharedStep: "Wspólne kroki #{id}",
  coverageParameters: "Uruchamiany raz dla każdego wiersza:",
  coverageRuns: "Uruchomienia: {count}",
};

const pt: Text = {
  coverageMore: "Mais testes:",
  coverageFocusSmoke: "Fumaça",
  coverageFocusNegative: "Negativos e limites",
  coverageFocusSecurity: "Segurança",
  coverageFocusAccessibility: "Acessibilidade",
  coverageFocusPerformance: "Desempenho",
  coverageFocusRegression: "Regressão",
  coveragePriority: "Prioridade",
  coverageTestData: "Dados de teste",
  coverageCovers: "Cobre: {list}",
  coverageStillMissing: "Ainda não coberto:",
  coverageSharedStep: "Passos partilhados #{id}",
  coverageParameters: "Executa uma vez por cada linha:",
  coverageRuns: "{count} execuções",
};

const ru: Text = {
  coverageMore: "Другие тесты:",
  coverageFocusSmoke: "Дымовые",
  coverageFocusNegative: "Негативные и граничные",
  coverageFocusSecurity: "Безопасность",
  coverageFocusAccessibility: "Доступность",
  coverageFocusPerformance: "Производительность",
  coverageFocusRegression: "Регрессионные",
  coveragePriority: "Приоритет",
  coverageTestData: "Тестовые данные",
  coverageCovers: "Покрывает: {list}",
  coverageStillMissing: "Ещё не покрыто:",
  coverageSharedStep: "Общие шаги #{id}",
  coverageParameters: "Выполняется по одному разу для каждой строки:",
  coverageRuns: "Запусков: {count}",
};

const tr: Text = {
  coverageMore: "Daha fazla test:",
  coverageFocusSmoke: "Duman",
  coverageFocusNegative: "Negatif ve sınır",
  coverageFocusSecurity: "Güvenlik",
  coverageFocusAccessibility: "Erişilebilirlik",
  coverageFocusPerformance: "Performans",
  coverageFocusRegression: "Regresyon",
  coveragePriority: "Öncelik",
  coverageTestData: "Test verisi",
  coverageCovers: "Kapsar: {list}",
  coverageStillMissing: "Hâlâ kapsanmayan:",
  coverageSharedStep: "Paylaşılan adımlar #{id}",
  coverageParameters: "Her satır için bir kez çalışır:",
  coverageRuns: "{count} çalıştırma",
};

const zh: Text = {
  coverageMore: "更多測試：",
  coverageFocusSmoke: "冒煙",
  coverageFocusNegative: "負面與邊界",
  coverageFocusSecurity: "安全性",
  coverageFocusAccessibility: "協助工具",
  coverageFocusPerformance: "效能",
  coverageFocusRegression: "迴歸",
  coveragePriority: "優先順序",
  coverageTestData: "測試資料",
  coverageCovers: "涵蓋：{list}",
  coverageStillMissing: "仍未涵蓋：",
  coverageSharedStep: "共用步驟 #{id}",
  coverageParameters: "每行執行一次:",
  coverageRuns: "執行 {count} 次",
};

export const COVERAGE_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
