import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  trepTitle: "Souhrnná zpráva o testech",
  trepTool: "Píšu souhrnnou zprávu o testech pro #{id}",
  trepStudioHint: "Zpráva ve Wordu o výsledcích testů pro audit: stav, kritéria, chyby, schválení.",
  trepStudioPrompt: "Použij create_test_report pro #{id} a napiš souhrnnou zprávu o testech.",
  docAttach: "Připojit k #{id}",
  docAttached: "Připojeno k #{id}. SHA-256: {hash}",
  docAttachComment: "StrideAI připojil soubor {file}. SHA-256: {hash}",
};

const de: Text = {
  trepTitle: "Testabschlussbericht",
  trepTool: "Testabschlussbericht für #{id} wird erstellt",
  trepStudioHint: "Word-Bericht der Testergebnisse für Audits: Status, Kriterien, Bugs, Freigabe.",
  trepStudioPrompt: "Verwende create_test_report für #{id}, um den Testabschlussbericht zu schreiben.",
  docAttach: "An #{id} anhängen",
  docAttached: "An #{id} angehängt. SHA-256: {hash}",
  docAttachComment: "StrideAI hat {file} angehängt. SHA-256: {hash}",
};

const es: Text = {
  trepTitle: "Informe resumen de pruebas",
  trepTool: "Escribiendo el informe resumen de pruebas de #{id}",
  trepStudioHint: "Informe Word de resultados para auditorías: estado, criterios, bugs, aprobación.",
  trepStudioPrompt: "Usa create_test_report para #{id} y escribe su informe resumen de pruebas.",
  docAttach: "Adjuntar a #{id}",
  docAttached: "Adjuntado a #{id}. SHA-256: {hash}",
  docAttachComment: "StrideAI adjuntó {file}. SHA-256: {hash}",
};

const fr: Text = {
  trepTitle: "Rapport de synthèse des tests",
  trepTool: "Rédaction du rapport de synthèse des tests de #{id}",
  trepStudioHint: "Rapport Word des résultats pour l'audit : statut, critères, bogues, validation.",
  trepStudioPrompt: "Utilise create_test_report pour #{id} afin de rédiger son rapport de synthèse des tests.",
  docAttach: "Joindre à #{id}",
  docAttached: "Joint à #{id}. SHA-256 : {hash}",
  docAttachComment: "StrideAI a joint {file}. SHA-256 : {hash}",
};

const it: Text = {
  trepTitle: "Report di sintesi dei test",
  trepTool: "Scrittura del report di sintesi dei test per #{id}",
  trepStudioHint: "Report Word dei risultati dei test per audit: stato, criteri, bug, approvazione.",
  trepStudioPrompt: "Usa create_test_report per #{id} per scrivere il report di sintesi dei test.",
  docAttach: "Allega a #{id}",
  docAttached: "Allegato a #{id}. SHA-256: {hash}",
  docAttachComment: "StrideAI ha allegato {file}. SHA-256: {hash}",
};

const ja: Text = {
  trepTitle: "テスト サマリー レポート",
  trepTool: "#{id} のテスト サマリー レポートを作成しています",
  trepStudioHint: "監査用のテスト結果 Word レポート: 状態、基準、バグ、承認。",
  trepStudioPrompt: "#{id} に create_test_report を使って、テスト サマリー レポートを作成してください。",
  docAttach: "#{id} に添付",
  docAttached: "#{id} に添付しました。SHA-256: {hash}",
  docAttachComment: "StrideAI が {file} を添付しました。SHA-256: {hash}",
};

const ko: Text = {
  trepTitle: "테스트 요약 보고서",
  trepTool: "#{id}의 테스트 요약 보고서를 작성하는 중",
  trepStudioHint: "감사용 테스트 결과 Word 보고서: 상태, 기준, 버그, 승인.",
  trepStudioPrompt: "#{id}에 create_test_report를 사용해 테스트 요약 보고서를 작성하세요.",
  docAttach: "#{id}에 첨부",
  docAttached: "#{id}에 첨부했습니다. SHA-256: {hash}",
  docAttachComment: "StrideAI가 {file}을(를) 첨부했습니다. SHA-256: {hash}",
};

const pl: Text = {
  trepTitle: "Raport podsumowujący testy",
  trepTool: "Tworzenie raportu podsumowującego testy dla #{id}",
  trepStudioHint: "Raport Word z testów do audytu: status, kryteria, usterki, zatwierdzenie.",
  trepStudioPrompt: "Użyj create_test_report dla #{id}, aby napisać raport podsumowujący testy.",
  docAttach: "Dołącz do #{id}",
  docAttached: "Dołączono do #{id}. SHA-256: {hash}",
  docAttachComment: "StrideAI dołączył plik {file}. SHA-256: {hash}",
};

const pt: Text = {
  trepTitle: "Relatório resumo de testes",
  trepTool: "Escrevendo o relatório resumo de testes de #{id}",
  trepStudioHint: "Relatório Word de testes para auditoria: status, critérios, bugs, aprovação.",
  trepStudioPrompt: "Use create_test_report para #{id} para escrever o relatório resumo de testes.",
  docAttach: "Anexar a #{id}",
  docAttached: "Anexado a #{id}. SHA-256: {hash}",
  docAttachComment: "O StrideAI anexou {file}. SHA-256: {hash}",
};

const ru: Text = {
  trepTitle: "Итоговый отчёт о тестировании",
  trepTool: "Составляю итоговый отчёт о тестировании для #{id}",
  trepStudioHint: "Отчёт Word по результатам тестов для аудита: статус, критерии, ошибки, подписи.",
  trepStudioPrompt: "Используй create_test_report для #{id}, чтобы составить итоговый отчёт о тестировании.",
  docAttach: "Прикрепить к #{id}",
  docAttached: "Прикреплено к #{id}. SHA-256: {hash}",
  docAttachComment: "StrideAI прикрепил файл {file}. SHA-256: {hash}",
};

const tr: Text = {
  trepTitle: "Test özet raporu",
  trepTool: "#{id} için test özet raporu yazılıyor",
  trepStudioHint: "Denetim için test sonuçlarının Word raporu: durum, kriterler, hatalar, onay.",
  trepStudioPrompt: "#{id} için create_test_report kullanarak test özet raporunu yaz.",
  docAttach: "#{id} öğesine ekle",
  docAttached: "#{id} öğesine eklendi. SHA-256: {hash}",
  docAttachComment: "StrideAI {file} dosyasını ekledi. SHA-256: {hash}",
};

const zh: Text = {
  trepTitle: "測試摘要報告",
  trepTool: "正在撰寫 #{id} 的測試摘要報告",
  trepStudioHint: "供稽核用的測試結果 Word 報告：狀態、準則、Bug、簽核。",
  trepStudioPrompt: "對 #{id} 使用 create_test_report 撰寫其測試摘要報告。",
  docAttach: "附加到 #{id}",
  docAttached: "已附加到 #{id}。SHA-256：{hash}",
  docAttachComment: "StrideAI 已附加 {file}。SHA-256：{hash}",
};

export const TEST_REPORT_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
