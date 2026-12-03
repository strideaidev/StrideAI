import type en from "./text.en";

type Text = Record<keyof typeof en, string>;

const cs: Text = {
  featureTitle: "Rychlé součty výběru",
  featureHint:
    "Položka Rychlé součty v nabídce StrideAI na backlozích, tabulích a ve výsledcích dotazů: součty bodů, pracnosti a hodin vybraných položek a jak daleko jsou. Pouze čte a nepoužívá AI.",
  off: "Rychlé součty jsou v tomto projektu vypnuté. Správce projektu je může zapnout v nastavení StrideAI > Funkce.",
  none: "Nebyly vybrány žádné pracovní položky.",
  failed: "Vybrané položky se nepodařilo načíst: {error}",
  percentDone: "Hotovo {percent} %",
  doneItems: "Hotové položky: {done} z {total}",
  hoursDone: "{percent} % podle hodin",
  hoursHow: "Dokončená práce z dokončené a zbývající práce dohromady.",
  removed: "Odebráno: {count}, do procent se nepočítá",
  colField: "Pole",
  colTotal: "Součet",
  colItems: "Položky s hodnotou",
  noNumbers: "Žádná z těchto položek nemá body, pracnost ani hodiny.",
  capped: "Započítáno bylo jen prvních {count} vybraných položek.",
  missing: "Vybrané položky, které se nepodařilo načíst: {count}. Mohou být v jiném projektu.",
};

const de: Text = {
  featureTitle: "Schnellsummen für eine Auswahl",
  featureHint:
    "Ein Eintrag Schnellsummen im StrideAI-Menü auf Backlogs, Boards und in Abfrageergebnissen: die Summen von Punkten, Aufwand und Stunden der ausgewählten Elemente und wie weit sie sind. Liest nur und nutzt keine KI.",
  off: "Schnellsummen sind in diesem Projekt ausgeschaltet. Ein Projektadministrator kann sie in den StrideAI-Einstellungen > Funktionen einschalten.",
  none: "Es wurden keine Arbeitselemente ausgewählt.",
  failed: "Die ausgewählten Elemente konnten nicht gelesen werden: {error}",
  percentDone: "{percent} % erledigt",
  doneItems: "{done} von {total} Elementen erledigt",
  hoursDone: "{percent} % nach Stunden",
  hoursHow: "Abgeschlossene Arbeit im Verhältnis zu abgeschlossener plus verbleibender Arbeit.",
  removed: "{count} entfernt, nicht im Prozentwert enthalten",
  colField: "Feld",
  colTotal: "Summe",
  colItems: "Elemente mit Wert",
  noNumbers: "Keines dieser Elemente hat Punkte, Aufwand oder Stunden.",
  capped: "Nur die ersten {count} ausgewählten Elemente wurden gezählt.",
  missing: "{count} ausgewählte Elemente konnten nicht gelesen werden. Sie liegen möglicherweise in einem anderen Projekt.",
};

const es: Text = {
  featureTitle: "Sumas rápidas de una selección",
  featureHint:
    "Una entrada Sumas rápidas en el menú de StrideAI en backlogs, paneles y resultados de consultas: los totales de puntos, esfuerzo y horas de los elementos seleccionados y cuánto han avanzado. Solo lee y no usa IA.",
  off: "Las sumas rápidas están desactivadas en este proyecto. Un administrador del proyecto puede activarlas en Configuración de StrideAI > Funciones.",
  none: "No se seleccionó ningún elemento de trabajo.",
  failed: "No se pudieron leer los elementos seleccionados: {error}",
  percentDone: "{percent} % hecho",
  doneItems: "{done} de {total} elementos hechos",
  hoursDone: "{percent} % por horas",
  hoursHow: "Trabajo completado sobre el trabajo completado más el trabajo restante.",
  removed: "{count} quitados, fuera del porcentaje",
  colField: "Campo",
  colTotal: "Total",
  colItems: "Elementos con valor",
  noNumbers: "Ninguno de estos elementos tiene puntos, esfuerzo ni horas.",
  capped: "Solo se contaron los primeros {count} elementos seleccionados.",
  missing: "No se pudieron leer {count} elementos seleccionados. Pueden estar en otro proyecto.",
};

const fr: Text = {
  featureTitle: "Sommes rapides d'une sélection",
  featureHint:
    "Une entrée Sommes rapides dans le menu StrideAI des backlogs, des tableaux et des résultats de requête : les totaux de points, d'effort et d'heures des éléments sélectionnés et leur avancement. Lecture seule, sans IA.",
  off: "Les sommes rapides sont désactivées dans ce projet. Un administrateur du projet peut les activer dans Paramètres StrideAI > Fonctionnalités.",
  none: "Aucun élément de travail n'a été sélectionné.",
  failed: "Impossible de lire les éléments sélectionnés : {error}",
  percentDone: "{percent} % terminé",
  doneItems: "{done} éléments terminés sur {total}",
  hoursDone: "{percent} % en heures",
  hoursHow: "Travail accompli par rapport au travail accompli plus le travail restant.",
  removed: "{count} supprimés, hors pourcentage",
  colField: "Champ",
  colTotal: "Total",
  colItems: "Éléments avec une valeur",
  noNumbers: "Aucun de ces éléments n'a de points, d'effort ni d'heures.",
  capped: "Seuls les {count} premiers éléments sélectionnés ont été comptés.",
  missing: "{count} éléments sélectionnés n'ont pas pu être lus. Ils sont peut-être dans un autre projet.",
};

const it: Text = {
  featureTitle: "Somme rapide di una selezione",
  featureHint:
    "Una voce Somme rapide nel menu StrideAI di backlog, bacheche e risultati delle query: i totali di punti, impegno e ore degli elementi selezionati e a che punto sono. Solo lettura, senza IA.",
  off: "Le somme rapide sono disattivate in questo progetto. Un amministratore del progetto può attivarle in Impostazioni StrideAI > Funzionalità.",
  none: "Nessun elemento di lavoro selezionato.",
  failed: "Impossibile leggere gli elementi selezionati: {error}",
  percentDone: "{percent}% completato",
  doneItems: "{done} elementi completati su {total}",
  hoursDone: "{percent}% in ore",
  hoursHow: "Lavoro completato rispetto a lavoro completato più lavoro rimanente.",
  removed: "{count} rimossi, esclusi dalla percentuale",
  colField: "Campo",
  colTotal: "Totale",
  colItems: "Elementi con un valore",
  noNumbers: "Nessuno di questi elementi ha punti, impegno o ore.",
  capped: "Sono stati contati solo i primi {count} elementi selezionati.",
  missing: "Impossibile leggere {count} elementi selezionati. Potrebbero trovarsi in un altro progetto.",
};

const ja: Text = {
  featureTitle: "選択した項目のクイック集計",
  featureHint:
    "バックログ、ボード、クエリ結果の StrideAI メニューに「クイック集計」を追加します。選択した項目のポイント、作業量、時間の合計と進み具合を表示します。読み取りのみで、AI は使いません。",
  off: "このプロジェクトではクイック集計がオフになっています。プロジェクト管理者が StrideAI の設定 > 機能 でオンにできます。",
  none: "作業項目が選択されていません。",
  failed: "選択した項目を読み取れませんでした: {error}",
  percentDone: "{percent}% 完了",
  doneItems: "{total} 件中 {done} 件完了",
  hoursDone: "時間では {percent}%",
  hoursHow: "完了した作業 ÷ (完了した作業 + 残存作業)。",
  removed: "削除済み {count} 件 (割合には含めません)",
  colField: "フィールド",
  colTotal: "合計",
  colItems: "値のある項目",
  noNumbers: "これらの項目にはポイント、作業量、時間がありません。",
  capped: "選択した項目のうち最初の {count} 件だけを集計しました。",
  missing: "選択した項目のうち {count} 件を読み取れませんでした。別のプロジェクトにある可能性があります。",
};

const ko: Text = {
  featureTitle: "선택 항목의 빠른 합계",
  featureHint:
    "백로그, 보드, 쿼리 결과의 StrideAI 메뉴에 빠른 합계 항목을 추가합니다. 선택한 항목의 포인트, 작업량, 시간 합계와 진행 정도를 보여 줍니다. 읽기만 하며 AI를 쓰지 않습니다.",
  off: "이 프로젝트에서는 빠른 합계가 꺼져 있습니다. 프로젝트 관리자가 StrideAI 설정 > 기능에서 켤 수 있습니다.",
  none: "선택한 작업 항목이 없습니다.",
  failed: "선택한 항목을 읽지 못했습니다: {error}",
  percentDone: "{percent}% 완료",
  doneItems: "{total}개 중 {done}개 완료",
  hoursDone: "시간 기준 {percent}%",
  hoursHow: "완료한 작업 ÷ (완료한 작업 + 남은 작업).",
  removed: "제거됨 {count}개, 비율에서 제외",
  colField: "필드",
  colTotal: "합계",
  colItems: "값이 있는 항목",
  noNumbers: "이 항목들에는 포인트, 작업량, 시간이 없습니다.",
  capped: "선택한 항목 중 처음 {count}개만 계산했습니다.",
  missing: "선택한 항목 중 {count}개를 읽지 못했습니다. 다른 프로젝트에 있을 수 있습니다.",
};

const pl: Text = {
  featureTitle: "Szybkie sumy zaznaczenia",
  featureHint:
    "Pozycja Szybkie sumy w menu StrideAI na backlogach, tablicach i w wynikach zapytań: sumy punktów, nakładu pracy i godzin zaznaczonych elementów oraz to, jak daleko zaszły. Tylko odczyt, bez AI.",
  off: "Szybkie sumy są wyłączone w tym projekcie. Administrator projektu może je włączyć w Ustawieniach StrideAI > Funkcje.",
  none: "Nie zaznaczono żadnych elementów roboczych.",
  failed: "Nie udało się odczytać zaznaczonych elementów: {error}",
  percentDone: "Ukończono {percent}%",
  doneItems: "Ukończone elementy: {done} z {total}",
  hoursDone: "{percent}% według godzin",
  hoursHow: "Praca ukończona w stosunku do sumy pracy ukończonej i pozostałej.",
  removed: "Usunięte: {count}, pominięte w procentach",
  colField: "Pole",
  colTotal: "Suma",
  colItems: "Elementy z wartością",
  noNumbers: "Żaden z tych elementów nie ma punktów, nakładu pracy ani godzin.",
  capped: "Policzono tylko pierwsze {count} zaznaczonych elementów.",
  missing: "Nie udało się odczytać zaznaczonych elementów: {count}. Mogą być w innym projekcie.",
};

const pt: Text = {
  featureTitle: "Somas rápidas de uma seleção",
  featureHint:
    "Uma entrada Somas rápidas no menu do StrideAI em backlogs, quadros e resultados de consultas: os totais de pontos, esforço e horas dos itens selecionados e o quanto avançaram. Somente leitura, sem IA.",
  off: "As somas rápidas estão desativadas neste projeto. Um administrador do projeto pode ativá-las em Configurações do StrideAI > Recursos.",
  none: "Nenhum item de trabalho foi selecionado.",
  failed: "Não foi possível ler os itens selecionados: {error}",
  percentDone: "{percent}% concluído",
  doneItems: "{done} de {total} itens concluídos",
  hoursDone: "{percent}% por horas",
  hoursHow: "Trabalho concluído sobre o trabalho concluído mais o trabalho restante.",
  removed: "{count} removidos, fora da porcentagem",
  colField: "Campo",
  colTotal: "Total",
  colItems: "Itens com valor",
  noNumbers: "Nenhum destes itens tem pontos, esforço ou horas.",
  capped: "Somente os primeiros {count} itens selecionados foram contados.",
  missing: "Não foi possível ler {count} itens selecionados. Eles podem estar em outro projeto.",
};

const ru: Text = {
  featureTitle: "Быстрые суммы по выбранному",
  featureHint:
    "Пункт «Быстрые суммы» в меню StrideAI на бэклогах, досках и в результатах запросов: суммы стори-поинтов, трудозатрат и часов выбранных элементов и то, насколько они продвинулись. Только чтение, без ИИ.",
  off: "Быстрые суммы отключены в этом проекте. Администратор проекта может включить их в параметрах StrideAI > Функции.",
  none: "Рабочие элементы не выбраны.",
  failed: "Не удалось прочитать выбранные элементы: {error}",
  percentDone: "Готово {percent}%",
  doneItems: "Готово элементов: {done} из {total}",
  hoursDone: "{percent}% по часам",
  hoursHow: "Выполненная работа относительно суммы выполненной и оставшейся работы.",
  removed: "Удалено: {count}, в процент не входит",
  colField: "Поле",
  colTotal: "Сумма",
  colItems: "Элементы со значением",
  noNumbers: "Ни у одного из этих элементов нет поинтов, трудозатрат или часов.",
  capped: "Учтены только первые {count} выбранных элементов.",
  missing: "Не удалось прочитать выбранные элементы: {count}. Возможно, они в другом проекте.",
};

const tr: Text = {
  featureTitle: "Seçim için hızlı toplamlar",
  featureHint:
    "Backlog'larda, panolarda ve sorgu sonuçlarında StrideAI menüsünde Hızlı toplamlar girişi: seçili öğelerin puan, efor ve saat toplamları ile ne kadar ilerledikleri. Yalnızca okur ve yapay zeka kullanmaz.",
  off: "Hızlı toplamlar bu projede kapalı. Bir proje yöneticisi StrideAI Ayarları > Özellikler bölümünden açabilir.",
  none: "Hiç iş öğesi seçilmedi.",
  failed: "Seçili öğeler okunamadı: {error}",
  percentDone: "%{percent} tamamlandı",
  doneItems: "{total} öğeden {done} tanesi tamamlandı",
  hoursDone: "Saate göre %{percent}",
  hoursHow: "Tamamlanan işin, tamamlanan iş ile kalan işin toplamına oranı.",
  removed: "{count} öğe kaldırılmış, yüzdeye katılmadı",
  colField: "Alan",
  colTotal: "Toplam",
  colItems: "Değeri olan öğeler",
  noNumbers: "Bu öğelerin hiçbirinde puan, efor veya saat yok.",
  capped: "Yalnızca seçili ilk {count} öğe sayıldı.",
  missing: "Seçili {count} öğe okunamadı. Başka bir projede olabilirler.",
};

const zh: Text = {
  featureTitle: "選取項目的快速加總",
  featureHint:
    "在待辦清單、面板和查詢結果的 StrideAI 功能表中加入「快速加總」：所選項目的點數、工作量和時數總計，以及進度。只讀取，不使用 AI。",
  off: "此專案已關閉快速加總。專案管理員可以在 StrideAI 設定 > 功能 中開啟。",
  none: "沒有選取任何工作項目。",
  failed: "無法讀取所選項目：{error}",
  percentDone: "已完成 {percent}%",
  doneItems: "{total} 個項目中已完成 {done} 個",
  hoursDone: "依時數計算為 {percent}%",
  hoursHow: "已完成工作除以已完成工作加上剩餘工作。",
  removed: "{count} 個已移除，不計入百分比",
  colField: "欄位",
  colTotal: "總計",
  colItems: "有值的項目",
  noNumbers: "這些項目都沒有點數、工作量或時數。",
  capped: "只計算了所選的前 {count} 個項目。",
  missing: "有 {count} 個所選項目無法讀取，可能位於其他專案。",
};

export const SUMS_TEXT_TRANSLATIONS = { cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
