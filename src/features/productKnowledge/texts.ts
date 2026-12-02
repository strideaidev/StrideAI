// The texts of the product knowledge card in Settings > Knowledge. They load with the settings page, not with the chat.
import { getLanguage, Language } from "../../i18n";

const en = {
  pkTitle: "Product knowledge",
  pkHint:
    "StrideAI keeps one wiki page per product area and per team under /StrideAI Memory, written from the work items they finished, so the chat can answer “what is X” and “what does team X deliver”. People can edit the pages; notes they add under the last heading are kept as written.",
  pkEnable: "Keep product knowledge pages",
  pkEnableHint:
    "Off by default. Each page is updated at most once a day, in the browser of someone who has the StrideAI hub open and may edit the wiki, with a fast model from Models; it counts in their usage. Only titles, types, tags, descriptions and dates of finished items are read: never people fields.",
  pkAreas: "Product areas",
  pkTeams: "Teams",
  pkFilter: "Filter",
  pkChosen: "{count} of {max} chosen",
  pkNone: "Nothing matches.",
  pkStatus: "Pages",
  pkNever: "Not written yet; the first update runs about a minute after someone opens the StrideAI hub.",
  pkUpdated: "Updated {date} from {count} finished items",
  pkChecked: "Checked {date}; nothing new was finished",
  pkProblem: "Last update didn't finish: {problem}",
  pkOpen: "Open page",
  pkLoading: "Loading…",
  pkLoadFailed: "The areas and teams couldn't be read: {error}",
};

type Texts = typeof en;
export type PkKey = keyof Texts;

const TEXTS: Record<Exclude<Language, "en">, Texts> = {
  cs: {
    pkTitle: "Znalosti o produktech",
    pkHint:
      "StrideAI udržuje pod /StrideAI Memory jednu wiki stránku pro každou produktovou oblast a každý tým, napsanou z dokončených pracovních položek, aby chat uměl odpovědět „co je X“ a „co dodává tým X“. Stránky lze upravovat; poznámky pod posledním nadpisem zůstanou tak, jak jsou napsané.",
    pkEnable: "Udržovat stránky se znalostmi o produktech",
    pkEnableHint:
      "Ve výchozím stavu vypnuto. Každá stránka se aktualizuje nejvýše jednou denně v prohlížeči někoho, kdo má otevřený StrideAI a smí upravovat wiki, rychlým modelem z Modelů; počítá se do jeho využití. Čtou se jen názvy, typy, štítky, popisy a data dokončených položek, nikdy pole s lidmi.",
    pkAreas: "Produktové oblasti",
    pkTeams: "Týmy",
    pkFilter: "Filtr",
    pkChosen: "Vybráno {count} z {max}",
    pkNone: "Nic neodpovídá.",
    pkStatus: "Stránky",
    pkNever: "Zatím nenapsáno; první aktualizace proběhne asi minutu poté, co někdo otevře StrideAI.",
    pkUpdated: "Aktualizováno {date} z {count} dokončených položek",
    pkChecked: "Zkontrolováno {date}; nic nového nebylo dokončeno",
    pkProblem: "Poslední aktualizace nedoběhla: {problem}",
    pkOpen: "Otevřít stránku",
    pkLoading: "Načítání…",
    pkLoadFailed: "Oblasti a týmy se nepodařilo načíst: {error}",
  },
  de: {
    pkTitle: "Produktwissen",
    pkHint:
      "StrideAI pflegt unter /StrideAI Memory eine Wiki-Seite pro Produktbereich und pro Team, geschrieben aus den abgeschlossenen Work Items, damit der Chat „Was ist X“ und „Was liefert Team X“ beantworten kann. Die Seiten lassen sich bearbeiten; Notizen unter der letzten Überschrift bleiben unverändert.",
    pkEnable: "Produktwissen-Seiten pflegen",
    pkEnableHint:
      "Standardmäßig aus. Jede Seite wird höchstens einmal täglich aktualisiert, im Browser von jemandem, der StrideAI geöffnet hat und das Wiki bearbeiten darf, mit einem schnellen Modell aus „Modelle“; das zählt zu dessen Nutzung. Gelesen werden nur Titel, Typen, Tags, Beschreibungen und Daten abgeschlossener Elemente, nie Personenfelder.",
    pkAreas: "Produktbereiche",
    pkTeams: "Teams",
    pkFilter: "Filtern",
    pkChosen: "{count} von {max} ausgewählt",
    pkNone: "Keine Treffer.",
    pkStatus: "Seiten",
    pkNever: "Noch nicht geschrieben; die erste Aktualisierung läuft etwa eine Minute, nachdem jemand StrideAI öffnet.",
    pkUpdated: "Aktualisiert am {date} aus {count} abgeschlossenen Elementen",
    pkChecked: "Geprüft am {date}; nichts Neues abgeschlossen",
    pkProblem: "Die letzte Aktualisierung wurde nicht fertig: {problem}",
    pkOpen: "Seite öffnen",
    pkLoading: "Wird geladen…",
    pkLoadFailed: "Bereiche und Teams konnten nicht gelesen werden: {error}",
  },
  es: {
    pkTitle: "Conocimiento del producto",
    pkHint:
      "StrideAI mantiene una página de wiki por área de producto y por equipo en /StrideAI Memory, escrita a partir de los elementos de trabajo terminados, para que el chat pueda responder «qué es X» y «qué entrega el equipo X». Las páginas se pueden editar; las notas bajo el último encabezado se conservan tal cual.",
    pkEnable: "Mantener páginas de conocimiento del producto",
    pkEnableHint:
      "Desactivado por defecto. Cada página se actualiza como mucho una vez al día, en el navegador de alguien que tenga StrideAI abierto y pueda editar la wiki, con un modelo rápido de Modelos; cuenta en su uso. Solo se leen títulos, tipos, etiquetas, descripciones y fechas de elementos terminados, nunca campos de personas.",
    pkAreas: "Áreas de producto",
    pkTeams: "Equipos",
    pkFilter: "Filtrar",
    pkChosen: "{count} de {max} elegidos",
    pkNone: "No hay coincidencias.",
    pkStatus: "Páginas",
    pkNever: "Aún sin escribir; la primera actualización se ejecuta un minuto después de que alguien abra StrideAI.",
    pkUpdated: "Actualizada el {date} a partir de {count} elementos terminados",
    pkChecked: "Revisada el {date}; no se terminó nada nuevo",
    pkProblem: "La última actualización no terminó: {problem}",
    pkOpen: "Abrir página",
    pkLoading: "Cargando…",
    pkLoadFailed: "No se pudieron leer las áreas y los equipos: {error}",
  },
  fr: {
    pkTitle: "Connaissance produit",
    pkHint:
      "StrideAI tient une page wiki par zone produit et par équipe sous /StrideAI Memory, rédigée à partir des éléments de travail terminés, pour que le chat puisse répondre à « qu'est-ce que X » et « que livre l'équipe X ». Les pages sont modifiables ; les notes sous le dernier titre sont conservées telles quelles.",
    pkEnable: "Tenir les pages de connaissance produit",
    pkEnableHint:
      "Désactivé par défaut. Chaque page est mise à jour au plus une fois par jour, dans le navigateur d'une personne qui a StrideAI ouvert et peut modifier le wiki, avec un modèle rapide de Modèles ; cela compte dans son usage. Seuls les titres, types, balises, descriptions et dates des éléments terminés sont lus, jamais les champs de personnes.",
    pkAreas: "Zones produit",
    pkTeams: "Équipes",
    pkFilter: "Filtrer",
    pkChosen: "{count} sur {max} choisis",
    pkNone: "Aucun résultat.",
    pkStatus: "Pages",
    pkNever: "Pas encore rédigée ; la première mise à jour a lieu environ une minute après l'ouverture de StrideAI.",
    pkUpdated: "Mise à jour le {date} à partir de {count} éléments terminés",
    pkChecked: "Vérifiée le {date} ; rien de nouveau terminé",
    pkProblem: "La dernière mise à jour n'a pas abouti : {problem}",
    pkOpen: "Ouvrir la page",
    pkLoading: "Chargement…",
    pkLoadFailed: "Impossible de lire les zones et les équipes : {error}",
  },
  it: {
    pkTitle: "Conoscenza del prodotto",
    pkHint:
      "StrideAI mantiene una pagina wiki per area di prodotto e per team sotto /StrideAI Memory, scritta dagli elementi di lavoro completati, così la chat può rispondere a «che cos'è X» e «cosa consegna il team X». Le pagine si possono modificare; le note sotto l'ultimo titolo restano come sono scritte.",
    pkEnable: "Mantieni le pagine di conoscenza del prodotto",
    pkEnableHint:
      "Disattivato per impostazione predefinita. Ogni pagina si aggiorna al massimo una volta al giorno, nel browser di chi ha StrideAI aperto e può modificare il wiki, con un modello veloce da Modelli; conta nel suo utilizzo. Si leggono solo titoli, tipi, tag, descrizioni e date degli elementi completati, mai i campi delle persone.",
    pkAreas: "Aree di prodotto",
    pkTeams: "Team",
    pkFilter: "Filtra",
    pkChosen: "{count} di {max} scelti",
    pkNone: "Nessun risultato.",
    pkStatus: "Pagine",
    pkNever: "Non ancora scritta; il primo aggiornamento parte circa un minuto dopo che qualcuno apre StrideAI.",
    pkUpdated: "Aggiornata il {date} da {count} elementi completati",
    pkChecked: "Controllata il {date}; niente di nuovo completato",
    pkProblem: "L'ultimo aggiornamento non è terminato: {problem}",
    pkOpen: "Apri pagina",
    pkLoading: "Caricamento…",
    pkLoadFailed: "Impossibile leggere aree e team: {error}",
  },
  ja: {
    pkTitle: "プロダクト ナレッジ",
    pkHint:
      "StrideAI は /StrideAI Memory の下に、製品エリアごと・チームごとに 1 つの Wiki ページを、完了した作業項目から作成して最新に保ちます。これでチャットが「X とは何か」「チーム X は何を提供しているか」に答えられます。ページは編集できます。最後の見出しの下に書いたメモはそのまま残ります。",
    pkEnable: "プロダクト ナレッジ ページを維持する",
    pkEnableHint:
      "既定ではオフです。各ページの更新は 1 日 1 回までで、StrideAI を開いていて Wiki を編集できる人のブラウザーで、[モデル] の高速モデルを使って行われ、その人の使用量に含まれます。読み取るのは完了した項目のタイトル、種類、タグ、説明、日付だけで、人物のフィールドは読みません。",
    pkAreas: "製品エリア",
    pkTeams: "チーム",
    pkFilter: "絞り込み",
    pkChosen: "{max} 件中 {count} 件を選択",
    pkNone: "一致するものはありません。",
    pkStatus: "ページ",
    pkNever: "まだ作成されていません。誰かが StrideAI を開いた約 1 分後に最初の更新が実行されます。",
    pkUpdated: "{date} に完了済みの {count} 件から更新",
    pkChecked: "{date} に確認。新しく完了したものはありません",
    pkProblem: "前回の更新は完了しませんでした: {problem}",
    pkOpen: "ページを開く",
    pkLoading: "読み込み中…",
    pkLoadFailed: "エリアとチームを読み込めませんでした: {error}",
  },
  ko: {
    pkTitle: "제품 지식",
    pkHint:
      "StrideAI는 /StrideAI Memory 아래에 제품 영역마다, 팀마다 위키 페이지를 하나씩 완료된 작업 항목으로 작성해 최신으로 유지합니다. 그래서 채팅이 “X는 무엇인가”, “X 팀은 무엇을 제공하는가”에 답할 수 있습니다. 페이지는 편집할 수 있으며, 마지막 제목 아래에 쓴 메모는 그대로 유지됩니다.",
    pkEnable: "제품 지식 페이지 유지",
    pkEnableHint:
      "기본값은 꺼짐입니다. 각 페이지는 하루에 한 번까지, StrideAI를 열어 두고 위키를 편집할 수 있는 사람의 브라우저에서 [모델]의 빠른 모델로 업데이트되며 그 사람의 사용량에 포함됩니다. 완료된 항목의 제목, 유형, 태그, 설명, 날짜만 읽고 사람 필드는 읽지 않습니다.",
    pkAreas: "제품 영역",
    pkTeams: "팀",
    pkFilter: "필터",
    pkChosen: "{max}개 중 {count}개 선택",
    pkNone: "일치하는 항목이 없습니다.",
    pkStatus: "페이지",
    pkNever: "아직 작성되지 않았습니다. 누군가 StrideAI를 열고 약 1분 뒤에 첫 업데이트가 실행됩니다.",
    pkUpdated: "{date}에 완료된 항목 {count}개로 업데이트됨",
    pkChecked: "{date}에 확인함. 새로 완료된 항목 없음",
    pkProblem: "마지막 업데이트가 끝나지 않았습니다: {problem}",
    pkOpen: "페이지 열기",
    pkLoading: "불러오는 중…",
    pkLoadFailed: "영역과 팀을 읽을 수 없습니다: {error}",
  },
  pl: {
    pkTitle: "Wiedza o produktach",
    pkHint:
      "StrideAI prowadzi pod /StrideAI Memory jedną stronę wiki dla każdego obszaru produktu i każdego zespołu, pisaną na podstawie ukończonych elementów pracy, aby czat umiał odpowiedzieć „czym jest X” i „co dostarcza zespół X”. Strony można edytować; notatki pod ostatnim nagłówkiem zostają bez zmian.",
    pkEnable: "Prowadź strony wiedzy o produktach",
    pkEnableHint:
      "Domyślnie wyłączone. Każda strona jest aktualizowana najwyżej raz dziennie, w przeglądarce osoby, która ma otwarty StrideAI i może edytować wiki, szybkim modelem z Modeli; liczy się to do jej użycia. Czytane są tylko tytuły, typy, tagi, opisy i daty ukończonych elementów, nigdy pola osób.",
    pkAreas: "Obszary produktu",
    pkTeams: "Zespoły",
    pkFilter: "Filtruj",
    pkChosen: "Wybrano {count} z {max}",
    pkNone: "Brak wyników.",
    pkStatus: "Strony",
    pkNever: "Jeszcze nie napisana; pierwsza aktualizacja ruszy około minuty po tym, jak ktoś otworzy StrideAI.",
    pkUpdated: "Zaktualizowano {date} na podstawie {count} ukończonych elementów",
    pkChecked: "Sprawdzono {date}; nic nowego nie ukończono",
    pkProblem: "Ostatnia aktualizacja się nie zakończyła: {problem}",
    pkOpen: "Otwórz stronę",
    pkLoading: "Wczytywanie…",
    pkLoadFailed: "Nie udało się odczytać obszarów i zespołów: {error}",
  },
  pt: {
    pkTitle: "Conhecimento do produto",
    pkHint:
      "O StrideAI mantém uma página de wiki por área de produto e por equipe em /StrideAI Memory, escrita a partir dos itens de trabalho concluídos, para que o chat responda a “o que é X” e “o que a equipe X entrega”. As páginas podem ser editadas; as notas abaixo do último título ficam como foram escritas.",
    pkEnable: "Manter páginas de conhecimento do produto",
    pkEnableHint:
      "Desativado por padrão. Cada página é atualizada no máximo uma vez por dia, no navegador de alguém que está com o StrideAI aberto e pode editar o wiki, com um modelo rápido de Modelos; isso conta no uso dessa pessoa. Só são lidos títulos, tipos, tags, descrições e datas de itens concluídos, nunca campos de pessoas.",
    pkAreas: "Áreas de produto",
    pkTeams: "Equipes",
    pkFilter: "Filtrar",
    pkChosen: "{count} de {max} escolhidos",
    pkNone: "Nada corresponde.",
    pkStatus: "Páginas",
    pkNever: "Ainda não escrita; a primeira atualização roda cerca de um minuto depois que alguém abre o StrideAI.",
    pkUpdated: "Atualizada em {date} a partir de {count} itens concluídos",
    pkChecked: "Verificada em {date}; nada novo foi concluído",
    pkProblem: "A última atualização não terminou: {problem}",
    pkOpen: "Abrir página",
    pkLoading: "Carregando…",
    pkLoadFailed: "Não foi possível ler as áreas e equipes: {error}",
  },
  ru: {
    pkTitle: "Знания о продуктах",
    pkHint:
      "StrideAI ведёт в /StrideAI Memory по одной вики-странице на каждую продуктовую область и каждую команду, составленную по завершённым рабочим элементам, чтобы чат мог ответить «что такое X» и «что поставляет команда X». Страницы можно править; заметки под последним заголовком сохраняются как есть.",
    pkEnable: "Вести страницы знаний о продуктах",
    pkEnableHint:
      "По умолчанию выключено. Каждая страница обновляется не чаще раза в день в браузере того, у кого открыт StrideAI и есть право править вики, быстрой моделью из раздела «Модели»; это учитывается в его использовании. Читаются только названия, типы, теги, описания и даты завершённых элементов, но не поля с людьми.",
    pkAreas: "Продуктовые области",
    pkTeams: "Команды",
    pkFilter: "Фильтр",
    pkChosen: "Выбрано {count} из {max}",
    pkNone: "Ничего не найдено.",
    pkStatus: "Страницы",
    pkNever: "Ещё не написана; первое обновление запустится примерно через минуту после того, как кто-то откроет StrideAI.",
    pkUpdated: "Обновлено {date} по {count} завершённым элементам",
    pkChecked: "Проверено {date}; ничего нового не завершено",
    pkProblem: "Последнее обновление не завершилось: {problem}",
    pkOpen: "Открыть страницу",
    pkLoading: "Загрузка…",
    pkLoadFailed: "Не удалось прочитать области и команды: {error}",
  },
  tr: {
    pkTitle: "Ürün bilgisi",
    pkHint:
      "StrideAI, /StrideAI Memory altında her ürün alanı ve her takım için bitmiş iş öğelerinden yazılmış bir wiki sayfası tutar; böylece sohbet “X nedir” ve “X takımı ne teslim ediyor” sorularını yanıtlayabilir. Sayfalar düzenlenebilir; son başlığın altına eklenen notlar yazıldığı gibi kalır.",
    pkEnable: "Ürün bilgisi sayfalarını güncel tut",
    pkEnableHint:
      "Varsayılan olarak kapalı. Her sayfa günde en fazla bir kez, StrideAI'ı açmış ve wiki'yi düzenleyebilen birinin tarayıcısında, Modeller'deki hızlı bir modelle güncellenir; bu, o kişinin kullanımına sayılır. Bitmiş öğelerin yalnızca başlığı, türü, etiketleri, açıklaması ve tarihleri okunur, kişi alanları asla okunmaz.",
    pkAreas: "Ürün alanları",
    pkTeams: "Takımlar",
    pkFilter: "Filtrele",
    pkChosen: "{max} içinden {count} seçildi",
    pkNone: "Eşleşen yok.",
    pkStatus: "Sayfalar",
    pkNever: "Henüz yazılmadı; ilk güncelleme biri StrideAI'ı açtıktan yaklaşık bir dakika sonra çalışır.",
    pkUpdated: "{date} tarihinde {count} bitmiş öğeden güncellendi",
    pkChecked: "{date} tarihinde kontrol edildi; yeni biten bir şey yok",
    pkProblem: "Son güncelleme tamamlanmadı: {problem}",
    pkOpen: "Sayfayı aç",
    pkLoading: "Yükleniyor…",
    pkLoadFailed: "Alanlar ve takımlar okunamadı: {error}",
  },
  zh: {
    pkTitle: "產品知識",
    pkHint:
      "StrideAI 會在 /StrideAI Memory 下為每個產品區域和每個團隊維護一個 Wiki 頁面，內容來自已完成的工作項目，讓聊天能回答「X 是什麼」和「X 團隊交付什麼」。頁面可以編輯；在最後一個標題下加入的筆記會原樣保留。",
    pkEnable: "維護產品知識頁面",
    pkEnableHint:
      "預設為關閉。每個頁面每天最多更新一次，在已開啟 StrideAI 且可編輯 Wiki 的人的瀏覽器中，使用「模型」中的快速模型進行，並計入其使用量。只會讀取已完成項目的標題、類型、標籤、描述和日期，絕不讀取人員欄位。",
    pkAreas: "產品區域",
    pkTeams: "團隊",
    pkFilter: "篩選",
    pkChosen: "已選 {count} / {max}",
    pkNone: "沒有符合的項目。",
    pkStatus: "頁面",
    pkNever: "尚未撰寫；有人開啟 StrideAI 約一分鐘後會執行第一次更新。",
    pkUpdated: "於 {date} 依據 {count} 個已完成項目更新",
    pkChecked: "於 {date} 檢查；沒有新完成的項目",
    pkProblem: "上次更新未完成：{problem}",
    pkOpen: "開啟頁面",
    pkLoading: "載入中…",
    pkLoadFailed: "無法讀取區域和團隊：{error}",
  },
};

/** A text of the product knowledge card in the person's language, with {placeholders} filled. */
export function tk(key: PkKey, vars?: Record<string, string | number>): string {
  const language = getLanguage();
  const template = (language === "en" ? en : TEXTS[language])?.[key] || en[key];
  return vars ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : template;
}

/** Every language's texts, for the tests. */
export const ALL_PK_TEXTS: Record<Language, Texts> = { en, ...TEXTS };
