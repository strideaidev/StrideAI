import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  studioTemplates: "Šablony úkolů",
  studioTemplatesHint: "Přidat uloženou sadu podřízených položek",
  studioTemplatesPrompt: "Zobraz uložené šablony úkolů pro #{id}, abych mohl přidat jeho obvyklé podřízené položky.",
  toolTemplates: "Načítají se šablony úkolů pro #{id}",
};

const de: Text = {
  studioTemplates: "Aufgabenvorlagen",
  studioTemplatesHint: "Einen gespeicherten Satz untergeordneter Elemente hinzufügen",
  studioTemplatesPrompt:
    "Zeige die gespeicherten Aufgabenvorlagen für #{id}, damit ich die üblichen untergeordneten Elemente hinzufügen kann.",
  toolTemplates: "Aufgabenvorlagen für #{id} werden gelesen",
};

const es: Text = {
  studioTemplates: "Plantillas de tareas",
  studioTemplatesHint: "Añadir un conjunto guardado de elementos secundarios",
  studioTemplatesPrompt: "Muestra las plantillas de tareas guardadas para #{id} para añadir sus elementos secundarios habituales.",
  toolTemplates: "Leyendo las plantillas de tareas para #{id}",
};

const fr: Text = {
  studioTemplates: "Modèles de tâches",
  studioTemplatesHint: "Ajouter un ensemble enregistré d'éléments enfants",
  studioTemplatesPrompt: "Affiche les modèles de tâches enregistrés pour #{id} afin que j'ajoute ses éléments enfants habituels.",
  toolTemplates: "Lecture des modèles de tâches pour #{id}",
};

const it: Text = {
  studioTemplates: "Modelli di attività",
  studioTemplatesHint: "Aggiungi un insieme salvato di elementi figlio",
  studioTemplatesPrompt: "Mostra i modelli di attività salvati per #{id} così posso aggiungere i suoi soliti elementi figlio.",
  toolTemplates: "Lettura dei modelli di attività per #{id}",
};

const ja: Text = {
  studioTemplates: "タスク テンプレート",
  studioTemplatesHint: "保存済みの子項目セットを追加",
  studioTemplatesPrompt: "#{id} の保存済みタスク テンプレートを表示して、いつもの子項目を追加できるようにしてください。",
  toolTemplates: "#{id} のタスク テンプレートを読み込んでいます",
};

const ko: Text = {
  studioTemplates: "작업 템플릿",
  studioTemplatesHint: "저장된 하위 항목 세트 추가",
  studioTemplatesPrompt: "#{id}의 저장된 작업 템플릿을 보여 주세요. 늘 쓰는 하위 항목을 추가하려고 합니다.",
  toolTemplates: "#{id}의 작업 템플릿을 읽는 중",
};

const pl: Text = {
  studioTemplates: "Szablony zadań",
  studioTemplatesHint: "Dodaj zapisany zestaw elementów podrzędnych",
  studioTemplatesPrompt: "Pokaż zapisane szablony zadań dla #{id}, żebym mógł dodać jego zwykłe elementy podrzędne.",
  toolTemplates: "Odczytywanie szablonów zadań dla #{id}",
};

const pt: Text = {
  studioTemplates: "Modelos de tarefas",
  studioTemplatesHint: "Adicionar um conjunto salvo de itens filhos",
  studioTemplatesPrompt: "Mostre os modelos de tarefas salvos para #{id} para eu adicionar os itens filhos de sempre.",
  toolTemplates: "Lendo os modelos de tarefas para #{id}",
};

const ru: Text = {
  studioTemplates: "Шаблоны задач",
  studioTemplatesHint: "Добавить сохраненный набор дочерних элементов",
  studioTemplatesPrompt: "Покажи сохраненные шаблоны задач для #{id}, чтобы я добавил его обычные дочерние элементы.",
  toolTemplates: "Чтение шаблонов задач для #{id}",
};

const tr: Text = {
  studioTemplates: "Görev şablonları",
  studioTemplatesHint: "Kayıtlı bir alt öğe kümesi ekle",
  studioTemplatesPrompt: "#{id} için kayıtlı görev şablonlarını göster; her zamanki alt öğelerini ekleyeceğim.",
  toolTemplates: "#{id} için görev şablonları okunuyor",
};

const zh: Text = {
  studioTemplates: "工作範本",
  studioTemplatesHint: "加入已儲存的一組子項目",
  studioTemplatesPrompt: "顯示 #{id} 已儲存的工作範本，讓我加入它常用的子項目。",
  toolTemplates: "正在讀取 #{id} 的工作範本",
};

export const TASK_TEMPLATE_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
