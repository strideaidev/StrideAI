import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  startPlaceholder: "Zeptejte se StrideAI na cokoli…",
  startTip: "Tip: napište # pro pracovní položku, ! pro žádost o přijetí změn, @ pro osobu, / pro uložený prompt",
  startSuggestionsFor: "Návrhy pro",
  startEveryone: "Všechny",
  startAllActions: "Všechny akce ({count})",
  startWorkbench: "Workbench: jedna akce pro mnoho položek",
};

const de: Text = {
  startPlaceholder: "Frag StrideAI etwas…",
  startTip: "Tipp: # für ein Arbeitselement, ! für einen Pull Request, @ für eine Person, / für einen gespeicherten Prompt",
  startSuggestionsFor: "Vorschläge für",
  startEveryone: "Alle",
  startAllActions: "Alle {count} Aktionen",
  startWorkbench: "Workbench: eine Aktion für viele Elemente",
};

const es: Text = {
  startPlaceholder: "Pregunta lo que quieras a StrideAI…",
  startTip: "Consejo: escribe # para un elemento de trabajo, ! para una pull request, @ para una persona, / para un prompt guardado",
  startSuggestionsFor: "Sugerencias para",
  startEveryone: "Todos",
  startAllActions: "Las {count} acciones",
  startWorkbench: "Workbench: una acción sobre muchos elementos",
};

const fr: Text = {
  startPlaceholder: "Demandez ce que vous voulez à StrideAI…",
  startTip: "Astuce : tapez # pour un élément de travail, ! pour une pull request, @ pour une personne, / pour un prompt enregistré",
  startSuggestionsFor: "Suggestions pour",
  startEveryone: "Tout le monde",
  startAllActions: "Les {count} actions",
  startWorkbench: "Workbench : une action sur plusieurs éléments",
};

const it: Text = {
  startPlaceholder: "Chiedi qualsiasi cosa a StrideAI…",
  startTip: "Suggerimento: digita # per un elemento di lavoro, ! per una pull request, @ per una persona, / per un prompt salvato",
  startSuggestionsFor: "Suggerimenti per",
  startEveryone: "Tutti",
  startAllActions: "Tutte le {count} azioni",
  startWorkbench: "Workbench: un'azione su molti elementi",
};

const ja: Text = {
  startPlaceholder: "StrideAI に何でも質問…",
  startTip: "ヒント: # で作業項目、! でプル リクエスト、@ でユーザー、/ で保存済みプロンプトを指定できます",
  startSuggestionsFor: "おすすめの対象",
  startEveryone: "全員",
  startAllActions: "すべてのアクション ({count})",
  startWorkbench: "Workbench: 多くの項目に 1 つのアクション",
};

const ko: Text = {
  startPlaceholder: "StrideAI에게 무엇이든 물어보세요…",
  startTip: "팁: 작업 항목은 #, 끌어오기 요청은 !, 사람은 @, 저장된 프롬프트는 /를 입력하세요",
  startSuggestionsFor: "추천 대상",
  startEveryone: "모두",
  startAllActions: "모든 작업 {count}개",
  startWorkbench: "Workbench: 여러 항목에 한 가지 작업",
};

const pl: Text = {
  startPlaceholder: "Zapytaj StrideAI o cokolwiek…",
  startTip: "Wskazówka: wpisz # dla elementu roboczego, ! dla pull requesta, @ dla osoby, / dla zapisanego promptu",
  startSuggestionsFor: "Sugestie dla",
  startEveryone: "Wszyscy",
  startAllActions: "Wszystkie akcje ({count})",
  startWorkbench: "Workbench: jedna akcja dla wielu elementów",
};

const pt: Text = {
  startPlaceholder: "Pergunte qualquer coisa ao StrideAI…",
  startTip: "Dica: digite # para um item de trabalho, ! para uma pull request, @ para uma pessoa, / para um prompt salvo",
  startSuggestionsFor: "Sugestões para",
  startEveryone: "Todos",
  startAllActions: "Todas as {count} ações",
  startWorkbench: "Workbench: uma ação em muitos itens",
};

const ru: Text = {
  startPlaceholder: "Спросите StrideAI о чём угодно…",
  startTip: "Совет: введите # для рабочего элемента, ! для запроса на вытягивание, @ для человека, / для сохранённого промпта",
  startSuggestionsFor: "Подсказки для",
  startEveryone: "Все",
  startAllActions: "Все действия ({count})",
  startWorkbench: "Workbench: одно действие для многих элементов",
};

const tr: Text = {
  startPlaceholder: "StrideAI'a istediğini sor…",
  startTip: "İpucu: iş öğesi için #, çekme isteği için !, kişi için @, kayıtlı istem için / yaz",
  startSuggestionsFor: "Öneriler:",
  startEveryone: "Herkes",
  startAllActions: "{count} işlemin tümü",
  startWorkbench: "Workbench: birçok öğede tek işlem",
};

const zh: Text = {
  startPlaceholder: "向 StrideAI 提出任何問題…",
  startTip: "提示：輸入 # 指定工作項目、! 指定提取要求、@ 指定人員、/ 使用已儲存的提示",
  startSuggestionsFor: "建議對象",
  startEveryone: "所有人",
  startAllActions: "全部 {count} 個動作",
  startWorkbench: "Workbench：對多個項目執行一個動作",
};

export const START_SCREEN_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
