import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  startIntro: "Vyberte, kde začít, nebo napište svou otázku do pole níže.",
  startAskTitle: "Položit otázku",
  startAskBody: "O libovolné pracovní položce, sprintu, žádosti o přijetí změn nebo pipeline.",
  startAskAction: "Pište do pole níže",
  startDocBody: "Z požadavků nebo poznámek ze schůzky vzniknou epiky, funkce a příběhy.",
  startBulkTitle: "Jedna akce, mnoho položek",
  startBulkBody: "Spusťte kontrolu nebo změnu pro celý sprint nebo uložený dotaz.",
  startBulkAction: "Otevřít Workbench",
  startRoleQuestion: "Jaká je vaše role?",
  startPopular: "Oblíbené pro všechny role",
  startForRole: "Návrhy pro roli {role}",
  startAllActions: "Zobrazit všechny akce ({count})",
  startComposerLabel: "Sem napište svou otázku",
  startPlaceholder: "např. Které příběhy v tomto sprintu nemají kritéria přijetí?",
};

const de: Text = {
  startIntro: "Wähle einen Einstieg oder schreib deine Frage einfach in das Feld unten.",
  startAskTitle: "Eine Frage stellen",
  startAskBody: "Zu jedem Arbeitselement, Sprint, Pull Request oder jeder Pipeline.",
  startAskAction: "Ins Feld unten schreiben",
  startDocBody: "Aus Anforderungen oder Besprechungsnotizen werden Epics, Features und Storys.",
  startBulkTitle: "Eine Aktion, viele Elemente",
  startBulkBody: "Eine Prüfung oder Änderung für einen ganzen Sprint oder eine gespeicherte Abfrage ausführen.",
  startBulkAction: "Workbench öffnen",
  startRoleQuestion: "Was ist deine Rolle?",
  startPopular: "Beliebt bei allen Rollen",
  startForRole: "Vorschläge für {role}",
  startAllActions: "Alle {count} Aktionen ansehen",
  startComposerLabel: "Hier deine Frage eingeben",
  startPlaceholder: "z. B. Welche Storys in diesem Sprint haben keine Akzeptanzkriterien?",
};

const es: Text = {
  startIntro: "Elige por dónde empezar o escribe tu pregunta en el cuadro de abajo.",
  startAskTitle: "Hacer una pregunta",
  startAskBody: "Sobre cualquier elemento de trabajo, sprint, pull request o canalización.",
  startAskAction: "Escribe en el cuadro de abajo",
  startDocBody: "Los requisitos o las notas de reunión se convierten en epics, características e historias.",
  startBulkTitle: "Una acción, muchos elementos",
  startBulkBody: "Ejecuta una revisión o un cambio en todo un sprint o una consulta guardada.",
  startBulkAction: "Abrir Workbench",
  startRoleQuestion: "¿Cuál es tu rol?",
  startPopular: "Populares en todos los roles",
  startForRole: "Sugerencias para {role}",
  startAllActions: "Ver las {count} acciones",
  startComposerLabel: "Escribe aquí tu pregunta",
  startPlaceholder: "p. ej., ¿Qué historias de este sprint no tienen criterios de aceptación?",
};

const fr: Text = {
  startIntro: "Choisissez par où commencer, ou tapez simplement votre question dans la zone ci-dessous.",
  startAskTitle: "Poser une question",
  startAskBody: "Sur n'importe quel élément de travail, sprint, pull request ou pipeline.",
  startAskAction: "Tapez dans la zone ci-dessous",
  startDocBody: "Les exigences ou les notes de réunion deviennent des epics, des fonctionnalités et des user stories.",
  startBulkTitle: "Une action, plusieurs éléments",
  startBulkBody: "Lancez une vérification ou une modification sur tout un sprint ou une requête enregistrée.",
  startBulkAction: "Ouvrir le Workbench",
  startRoleQuestion: "Quel est votre rôle ?",
  startPopular: "Populaires pour tous les rôles",
  startForRole: "Suggestions pour {role}",
  startAllActions: "Voir les {count} actions",
  startComposerLabel: "Tapez votre question ici",
  startPlaceholder: "p. ex. Quelles stories de ce sprint n'ont pas de critères d'acceptation ?",
};

const it: Text = {
  startIntro: "Scegli da dove iniziare oppure scrivi la tua domanda nella casella qui sotto.",
  startAskTitle: "Fai una domanda",
  startAskBody: "Su qualsiasi elemento di lavoro, sprint, pull request o pipeline.",
  startAskAction: "Scrivi nella casella qui sotto",
  startDocBody: "Requisiti o note di riunione diventano epic, funzionalità e storie.",
  startBulkTitle: "Un'azione, molti elementi",
  startBulkBody: "Esegui un controllo o una modifica su un intero sprint o una query salvata.",
  startBulkAction: "Apri Workbench",
  startRoleQuestion: "Qual è il tuo ruolo?",
  startPopular: "Popolari per tutti i ruoli",
  startForRole: "Suggerimenti per {role}",
  startAllActions: "Vedi tutte le {count} azioni",
  startComposerLabel: "Scrivi qui la tua domanda",
  startPlaceholder: "es. Quali storie di questo sprint non hanno criteri di accettazione?",
};

const ja: Text = {
  startIntro: "始め方を選ぶか、下のボックスに質問を入力してください。",
  startAskTitle: "質問する",
  startAskBody: "作業項目、スプリント、プル リクエスト、パイプラインについて何でも。",
  startAskAction: "下のボックスに入力",
  startDocBody: "要件や会議メモからエピック、フィーチャー、ストーリーを作成します。",
  startBulkTitle: "1 つのアクションを多くの項目に",
  startBulkBody: "スプリント全体や保存済みクエリにチェックや変更を実行します。",
  startBulkAction: "Workbench を開く",
  startRoleQuestion: "あなたのロールは?",
  startPopular: "すべてのロールで人気",
  startForRole: "{role} へのおすすめ",
  startAllActions: "すべてのアクション ({count}) を表示",
  startComposerLabel: "ここに質問を入力",
  startPlaceholder: "例: このスプリントで受け入れ基準がないストーリーは?",
};

const ko: Text = {
  startIntro: "시작할 곳을 고르거나 아래 상자에 질문을 입력하세요.",
  startAskTitle: "질문하기",
  startAskBody: "작업 항목, 스프린트, 끌어오기 요청, 파이프라인에 대해 무엇이든.",
  startAskAction: "아래 상자에 입력",
  startDocBody: "요구 사항이나 회의록으로 에픽, 기능, 스토리를 만듭니다.",
  startBulkTitle: "한 가지 작업, 여러 항목",
  startBulkBody: "스프린트 전체나 저장된 쿼리에 검사나 변경을 실행합니다.",
  startBulkAction: "Workbench 열기",
  startRoleQuestion: "역할이 무엇인가요?",
  startPopular: "모든 역할에서 인기",
  startForRole: "{role} 추천",
  startAllActions: "모든 작업 {count}개 보기",
  startComposerLabel: "여기에 질문을 입력하세요",
  startPlaceholder: "예: 이번 스프린트에서 수락 기준이 없는 스토리는?",
};

const pl: Text = {
  startIntro: "Wybierz, od czego zacząć, albo po prostu wpisz pytanie w polu poniżej.",
  startAskTitle: "Zadaj pytanie",
  startAskBody: "O dowolny element roboczy, sprint, pull request lub potok.",
  startAskAction: "Pisz w polu poniżej",
  startDocBody: "Z wymagań lub notatek ze spotkania powstają epiki, funkcje i historie.",
  startBulkTitle: "Jedna akcja, wiele elementów",
  startBulkBody: "Uruchom sprawdzenie lub zmianę dla całego sprintu albo zapisanego zapytania.",
  startBulkAction: "Otwórz Workbench",
  startRoleQuestion: "Jaka jest Twoja rola?",
  startPopular: "Popularne we wszystkich rolach",
  startForRole: "Sugestie dla roli {role}",
  startAllActions: "Zobacz wszystkie akcje ({count})",
  startComposerLabel: "Wpisz tutaj pytanie",
  startPlaceholder: "np. Które historie w tym sprincie nie mają kryteriów akceptacji?",
};

const pt: Text = {
  startIntro: "Escolha por onde começar ou apenas digite sua pergunta na caixa abaixo.",
  startAskTitle: "Fazer uma pergunta",
  startAskBody: "Sobre qualquer item de trabalho, sprint, pull request ou pipeline.",
  startAskAction: "Digite na caixa abaixo",
  startDocBody: "Requisitos ou notas de reunião viram épicos, recursos e histórias.",
  startBulkTitle: "Uma ação, muitos itens",
  startBulkBody: "Execute uma verificação ou alteração em uma sprint inteira ou em uma consulta salva.",
  startBulkAction: "Abrir Workbench",
  startRoleQuestion: "Qual é a sua função?",
  startPopular: "Populares em todas as funções",
  startForRole: "Sugestões para {role}",
  startAllActions: "Ver todas as {count} ações",
  startComposerLabel: "Digite sua pergunta aqui",
  startPlaceholder: "ex.: Quais histórias desta sprint não têm critérios de aceitação?",
};

const ru: Text = {
  startIntro: "Выберите, с чего начать, или просто введите вопрос в поле ниже.",
  startAskTitle: "Задать вопрос",
  startAskBody: "О любом рабочем элементе, спринте, запросе на вытягивание или конвейере.",
  startAskAction: "Пишите в поле ниже",
  startDocBody: "Из требований или заметок встречи получаются эпики, функции и истории.",
  startBulkTitle: "Одно действие, много элементов",
  startBulkBody: "Запустите проверку или изменение для всего спринта или сохранённого запроса.",
  startBulkAction: "Открыть Workbench",
  startRoleQuestion: "Какая у вас роль?",
  startPopular: "Популярно во всех ролях",
  startForRole: "Подсказки для роли «{role}»",
  startAllActions: "Все действия ({count})",
  startComposerLabel: "Введите вопрос здесь",
  startPlaceholder: "например: Какие истории в этом спринте без критериев приёмки?",
};

const tr: Text = {
  startIntro: "Nereden başlayacağını seç ya da sorunu aşağıdaki kutuya yaz.",
  startAskTitle: "Soru sor",
  startAskBody: "Herhangi bir iş öğesi, sprint, çekme isteği veya işlem hattı hakkında.",
  startAskAction: "Aşağıdaki kutuya yaz",
  startDocBody: "Gereksinimler veya toplantı notları epic, özellik ve hikâyelere dönüşür.",
  startBulkTitle: "Tek işlem, birçok öğe",
  startBulkBody: "Bütün bir sprintte veya kayıtlı bir sorguda kontrol ya da değişiklik çalıştır.",
  startBulkAction: "Workbench'i aç",
  startRoleQuestion: "Rolün ne?",
  startPopular: "Her rol için popüler",
  startForRole: "{role} için öneriler",
  startAllActions: "{count} işlemin tümünü gör",
  startComposerLabel: "Sorunu buraya yaz",
  startPlaceholder: "ör. Bu sprintte kabul kriteri olmayan hikâyeler hangileri?",
};

const zh: Text = {
  startIntro: "選擇從哪裡開始，或直接在下方方塊輸入你的問題。",
  startAskTitle: "提出問題",
  startAskBody: "關於任何工作項目、衝刺、提取要求或管線。",
  startAskAction: "在下方方塊輸入",
  startDocBody: "需求或會議記錄會變成 Epic、功能和使用者故事。",
  startBulkTitle: "一個動作，多個項目",
  startBulkBody: "對整個衝刺或已儲存的查詢執行檢查或變更。",
  startBulkAction: "開啟 Workbench",
  startRoleQuestion: "你的角色是什麼？",
  startPopular: "各角色都常用",
  startForRole: "給 {role} 的建議",
  startAllActions: "查看全部 {count} 個動作",
  startComposerLabel: "在這裡輸入你的問題",
  startPlaceholder: "例如：這個衝刺中哪些故事沒有允收準則？",
};

export const START_SCREEN_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
