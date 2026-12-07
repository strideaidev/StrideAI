import type en from "./text.en";

type Text = Record<keyof typeof en, string>;

const cs: Text = {
  featureTitle: "Podobné položky a souhrn nadřazené položky",
  featureHint:
    "Dva řádky v poli StrideAI: název a stav nadřazené položky a jak daleko jsou její podřízené položky, a až tři položky, které se této nejvíc podobají, každá s mírou podobnosti. Označit jako duplicitní přidá odkaz do otevřeného formuláře a nic se neuloží, dokud položku neuložíte.",
  parent: "Nadřazená",
  parentProgress: "hotovo {percent} %",
  similar: "Podobá se",
  likely: "pravděpodobně duplicitní",
  alike: "podobnost {percent} %",
  linked: "už propojeno jako duplicitní",
  markDuplicate: "Označit jako duplicitní",
  confirm: "Propojit tuto položku jako duplicitní k #{id}? Odkaz se přidá do formuláře; uložte položku, aby zůstal.",
  yes: "Přidat odkaz",
  cancel: "Zrušit",
  added: "Odkaz byl přidán do formuláře. Uložte položku, aby zůstal.",
  addFailed: "Odkaz se nepodařilo přidat: {error}",
  loadFailed: "Související položky se nepodařilo načíst: {error}",
};

const de: Text = {
  featureTitle: "Ähnliche Elemente und Übersicht des übergeordneten Elements",
  featureHint:
    "Zwei Zeilen im StrideAI-Feld: Titel und Status des übergeordneten Elements und wie weit seine untergeordneten Elemente sind, und bis zu drei Elemente, die diesem am ähnlichsten sind, jeweils mit dem Grad der Ähnlichkeit. Als Duplikat markieren fügt den Link dem geöffneten Formular hinzu; gespeichert wird erst, wenn Sie das Element speichern.",
  parent: "Übergeordnet",
  parentProgress: "{percent} % erledigt",
  similar: "Ähnelt",
  likely: "wahrscheinlich ein Duplikat",
  alike: "{percent} % ähnlich",
  linked: "bereits als Duplikat verknüpft",
  markDuplicate: "Als Duplikat markieren",
  confirm: "Dieses Element als Duplikat von #{id} verknüpfen? Der Link kommt ins Formular; speichern Sie das Element, um ihn zu behalten.",
  yes: "Link hinzufügen",
  cancel: "Abbrechen",
  added: "Link zum Formular hinzugefügt. Speichern Sie das Element, um ihn zu behalten.",
  addFailed: "Der Link konnte nicht hinzugefügt werden: {error}",
  loadFailed: "Verwandte Elemente konnten nicht gelesen werden: {error}",
};

const es: Text = {
  featureTitle: "Elementos similares y resumen del elemento primario",
  featureHint:
    "Dos líneas en el cuadro de StrideAI: el título y el estado del elemento primario y cuánto han avanzado sus elementos secundarios, y hasta tres elementos que más se parecen a este, cada uno con cuánto se parecen. Marcar como duplicado añade el vínculo al formulario abierto y no se guarda nada hasta que guardes el elemento.",
  parent: "Primario",
  parentProgress: "{percent} % hecho",
  similar: "Se parece a",
  likely: "probable duplicado",
  alike: "{percent} % parecido",
  linked: "ya vinculado como duplicado",
  markDuplicate: "Marcar como duplicado",
  confirm: "¿Vincular este elemento como duplicado de #{id}? El vínculo va al formulario; guarda el elemento para conservarlo.",
  yes: "Añadir el vínculo",
  cancel: "Cancelar",
  added: "Vínculo añadido al formulario. Guarda el elemento para conservarlo.",
  addFailed: "No se pudo añadir el vínculo: {error}",
  loadFailed: "No se pudieron leer los elementos relacionados: {error}",
};

const fr: Text = {
  featureTitle: "Éléments similaires et résumé du parent",
  featureHint:
    "Deux lignes dans l'encadré StrideAI : le titre et l'état du parent et l'avancement de ses enfants, et jusqu'à trois éléments qui ressemblent le plus à celui-ci, chacun avec son degré de ressemblance. Marquer comme doublon ajoute le lien au formulaire ouvert, et rien n'est enregistré avant que vous enregistriez l'élément.",
  parent: "Parent",
  parentProgress: "{percent} % terminé",
  similar: "Ressemble à",
  likely: "doublon probable",
  alike: "{percent} % de ressemblance",
  linked: "déjà lié comme doublon",
  markDuplicate: "Marquer comme doublon",
  confirm: "Lier cet élément comme doublon de #{id} ? Le lien va dans le formulaire ; enregistrez l'élément pour le garder.",
  yes: "Ajouter le lien",
  cancel: "Annuler",
  added: "Lien ajouté au formulaire. Enregistrez l'élément pour le garder.",
  addFailed: "Impossible d'ajouter le lien : {error}",
  loadFailed: "Impossible de lire les éléments liés : {error}",
};

const it: Text = {
  featureTitle: "Elementi simili e riepilogo dell'elemento padre",
  featureHint:
    "Due righe nel riquadro StrideAI: titolo e stato dell'elemento padre e quanto sono avanzati i suoi elementi figlio, e fino a tre elementi che somigliano di più a questo, ciascuno con il grado di somiglianza. Segna come duplicato aggiunge il collegamento al modulo aperto e nulla viene salvato finché non salvi l'elemento.",
  parent: "Padre",
  parentProgress: "{percent}% completato",
  similar: "Somiglia a",
  likely: "probabile duplicato",
  alike: "simile al {percent}%",
  linked: "già collegato come duplicato",
  markDuplicate: "Segna come duplicato",
  confirm: "Collegare questo elemento come duplicato di #{id}? Il collegamento va nel modulo; salva l'elemento per mantenerlo.",
  yes: "Aggiungi il collegamento",
  cancel: "Annulla",
  added: "Collegamento aggiunto al modulo. Salva l'elemento per mantenerlo.",
  addFailed: "Impossibile aggiungere il collegamento: {error}",
  loadFailed: "Impossibile leggere gli elementi correlati: {error}",
};

const ja: Text = {
  featureTitle: "類似項目と親の概要",
  featureHint:
    "StrideAI ボックスの 2 行: 親のタイトルと状態、子の進み具合、そしてこの項目に最も似ている最大 3 件の項目とその類似度。「重複としてマーク」は開いているフォームにリンクを追加するだけで、項目を保存するまで何も保存されません。",
  parent: "親",
  parentProgress: "{percent}% 完了",
  similar: "似ている項目",
  likely: "重複の可能性大",
  alike: "類似度 {percent}%",
  linked: "重複としてリンク済み",
  markDuplicate: "重複としてマーク",
  confirm: "この項目を #{id} の重複としてリンクしますか? リンクはフォームに追加されます。残すには項目を保存してください。",
  yes: "リンクを追加",
  cancel: "キャンセル",
  added: "フォームにリンクを追加しました。残すには項目を保存してください。",
  addFailed: "リンクを追加できませんでした: {error}",
  loadFailed: "関連項目を読み込めませんでした: {error}",
};

const ko: Text = {
  featureTitle: "유사 항목과 상위 항목 요약",
  featureHint:
    "StrideAI 상자의 두 줄: 상위 항목의 제목과 상태, 하위 항목의 진행 정도, 그리고 이 항목과 가장 비슷한 최대 세 항목과 각각의 유사도. 중복으로 표시는 열린 양식에 링크를 추가할 뿐이며 항목을 저장할 때까지 아무것도 저장되지 않습니다.",
  parent: "상위",
  parentProgress: "{percent}% 완료",
  similar: "비슷한 항목",
  likely: "중복 가능성 높음",
  alike: "유사도 {percent}%",
  linked: "이미 중복으로 연결됨",
  markDuplicate: "중복으로 표시",
  confirm: "이 항목을 #{id}의 중복으로 연결할까요? 링크는 양식에 추가되며, 유지하려면 항목을 저장하세요.",
  yes: "링크 추가",
  cancel: "취소",
  added: "양식에 링크를 추가했습니다. 유지하려면 항목을 저장하세요.",
  addFailed: "링크를 추가할 수 없습니다: {error}",
  loadFailed: "관련 항목을 읽을 수 없습니다: {error}",
};

const pl: Text = {
  featureTitle: "Podobne elementy i podsumowanie elementu nadrzędnego",
  featureHint:
    "Dwa wiersze w polu StrideAI: tytuł i stan elementu nadrzędnego oraz postęp jego elementów podrzędnych, a także do trzech elementów najbardziej podobnych do tego, każdy ze stopniem podobieństwa. Oznacz jako duplikat dodaje link do otwartego formularza i nic nie jest zapisywane, dopóki nie zapiszesz elementu.",
  parent: "Nadrzędny",
  parentProgress: "ukończono {percent}%",
  similar: "Podobne do",
  likely: "prawdopodobny duplikat",
  alike: "podobieństwo {percent}%",
  linked: "już połączony jako duplikat",
  markDuplicate: "Oznacz jako duplikat",
  confirm: "Połączyć ten element jako duplikat #{id}? Link trafi do formularza; zapisz element, aby go zachować.",
  yes: "Dodaj link",
  cancel: "Anuluj",
  added: "Link dodany do formularza. Zapisz element, aby go zachować.",
  addFailed: "Nie udało się dodać linku: {error}",
  loadFailed: "Nie udało się odczytać powiązanych elementów: {error}",
};

const pt: Text = {
  featureTitle: "Itens semelhantes e resumo do item pai",
  featureHint:
    "Duas linhas na caixa do StrideAI: o título e o estado do item pai e quanto seus filhos avançaram, e até três itens mais parecidos com este, cada um com o quanto se parecem. Marcar como duplicado adiciona o link ao formulário aberto, e nada é salvo até você salvar o item.",
  parent: "Pai",
  parentProgress: "{percent}% concluído",
  similar: "Parece com",
  likely: "provável duplicado",
  alike: "{percent}% parecido",
  linked: "já vinculado como duplicado",
  markDuplicate: "Marcar como duplicado",
  confirm: "Vincular este item como duplicado de #{id}? O link vai para o formulário; salve o item para mantê-lo.",
  yes: "Adicionar o link",
  cancel: "Cancelar",
  added: "Link adicionado ao formulário. Salve o item para mantê-lo.",
  addFailed: "Não foi possível adicionar o link: {error}",
  loadFailed: "Não foi possível ler os itens relacionados: {error}",
};

const ru: Text = {
  featureTitle: "Похожие элементы и сводка родительского элемента",
  featureHint:
    "Две строки в блоке StrideAI: название и состояние родительского элемента и насколько продвинулись его дочерние элементы, а также до трех элементов, больше всего похожих на этот, с мерой сходства. «Отметить как дубликат» добавляет ссылку в открытую форму, и ничего не сохраняется, пока вы не сохраните элемент.",
  parent: "Родитель",
  parentProgress: "готово {percent}%",
  similar: "Похоже на",
  likely: "вероятный дубликат",
  alike: "сходство {percent}%",
  linked: "уже связан как дубликат",
  markDuplicate: "Отметить как дубликат",
  confirm: "Связать этот элемент как дубликат #{id}? Ссылка будет добавлена в форму; сохраните элемент, чтобы ее оставить.",
  yes: "Добавить ссылку",
  cancel: "Отмена",
  added: "Ссылка добавлена в форму. Сохраните элемент, чтобы ее оставить.",
  addFailed: "Не удалось добавить ссылку: {error}",
  loadFailed: "Не удалось прочитать связанные элементы: {error}",
};

const tr: Text = {
  featureTitle: "Benzer öğeler ve üst öğe özeti",
  featureHint:
    "StrideAI kutusunda iki satır: üst öğenin başlığı, durumu ve alt öğelerinin ne kadar ilerlediği, ayrıca bu öğeye en çok benzeyen en fazla üç öğe ve her birinin benzerlik oranı. Yinelenen olarak işaretle bağlantıyı açık forma ekler; öğeyi kaydedene kadar hiçbir şey kaydedilmez.",
  parent: "Üst öğe",
  parentProgress: "%{percent} tamamlandı",
  similar: "Benzer öğeler",
  likely: "büyük olasılıkla yinelenen",
  alike: "%{percent} benzer",
  linked: "zaten yinelenen olarak bağlı",
  markDuplicate: "Yinelenen olarak işaretle",
  confirm: "Bu öğe #{id} öğesinin yineleneni olarak bağlansın mı? Bağlantı forma eklenir; kalması için öğeyi kaydedin.",
  yes: "Bağlantıyı ekle",
  cancel: "İptal",
  added: "Bağlantı forma eklendi. Kalması için öğeyi kaydedin.",
  addFailed: "Bağlantı eklenemedi: {error}",
  loadFailed: "İlgili öğeler okunamadı: {error}",
};

const zh: Text = {
  featureTitle: "類似項目與父項目摘要",
  featureHint:
    "StrideAI 方塊中的兩行：父項目的標題、狀態及其子項目的進度，以及最多三個與此項目最相似的項目，各附相似程度。「標示為重複」只會將連結加入開啟中的表單，在您儲存項目之前不會儲存任何內容。",
  parent: "父項目",
  parentProgress: "已完成 {percent}%",
  similar: "相似項目",
  likely: "很可能重複",
  alike: "相似度 {percent}%",
  linked: "已連結為重複",
  markDuplicate: "標示為重複",
  confirm: "要將此項目連結為 #{id} 的重複項目嗎？連結會加入表單；請儲存項目以保留它。",
  yes: "新增連結",
  cancel: "取消",
  added: "已將連結加入表單。請儲存項目以保留它。",
  addFailed: "無法新增連結：{error}",
  loadFailed: "無法讀取相關項目：{error}",
};

export const RELATED_TEXT_TRANSLATIONS = { cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
