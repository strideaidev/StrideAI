import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  toolChecklist: "Kontroluje se #{id} podle kontrolního seznamu",
  studioChecklist: "Zkontrolovat seznam",
  studioChecklistHint: "U každého řádku DoR, DoD a seznamu řekne, zda ho položka splňuje.",
  studioChecklistPrompt: "Zkontroluj #{id} podle jeho řádků Definition of Ready, Definition of Done a kontrolního seznamu.",
};

const de: Text = {
  toolChecklist: "#{id} wird gegen seine Checkliste geprüft",
  studioChecklist: "Checkliste prüfen",
  studioChecklistHint: "Sagt für jede DoR-, DoD- und Checklistenzeile, ob das Element sie erfüllt.",
  studioChecklistPrompt: "Prüfe #{id} gegen seine Zeilen der Definition of Ready, der Definition of Done und der Checklisten.",
};

const es: Text = {
  toolChecklist: "Comprobando #{id} con su lista de comprobación",
  studioChecklist: "Comprobar la lista",
  studioChecklistHint: "Dice para cada línea de DoR, DoD y listas si el elemento la cumple.",
  studioChecklistPrompt: "Comprueba #{id} con sus líneas de la Definición de Listo, la Definición de Hecho y las listas de comprobación.",
};

const fr: Text = {
  toolChecklist: "Vérification de #{id} par rapport à sa liste de contrôle",
  studioChecklist: "Vérifier la liste",
  studioChecklistHint: "Dit pour chaque ligne DoR, DoD et liste si l'élément la remplit.",
  studioChecklistPrompt: "Vérifie #{id} par rapport à ses lignes de Définition de Prêt, de Définition de Terminé et de listes de contrôle.",
};

const it: Text = {
  toolChecklist: "Verifica di #{id} rispetto alla sua checklist",
  studioChecklist: "Verifica la checklist",
  studioChecklistHint: "Dice per ogni riga di DoR, DoD e checklist se l'elemento la soddisfa.",
  studioChecklistPrompt: "Verifica #{id} rispetto alle sue righe di Definition of Ready, Definition of Done e checklist.",
};

const ja: Text = {
  toolChecklist: "#{id} をチェックリストと照合しています",
  studioChecklist: "チェックリストを確認",
  studioChecklistHint: "DoR・DoD・チェックリストの各行を項目が満たしているかを示します。",
  studioChecklistPrompt: "#{id} を準備完了の定義、完了の定義、チェックリストの各行と照合してください。",
};

const ko: Text = {
  toolChecklist: "#{id}을(를) 체크리스트와 비교하는 중",
  studioChecklist: "체크리스트 확인",
  studioChecklistHint: "DoR, DoD, 체크리스트의 각 줄을 항목이 충족하는지 알려 줍니다.",
  studioChecklistPrompt: "#{id}을(를) 준비 완료 정의, 완료 정의, 체크리스트의 각 줄과 비교해 확인해 줘.",
};

const pl: Text = {
  toolChecklist: "Sprawdzanie #{id} względem listy kontrolnej",
  studioChecklist: "Sprawdź listę",
  studioChecklistHint: "Mówi dla każdego wiersza DoR, DoD i list, czy element go spełnia.",
  studioChecklistPrompt: "Sprawdź #{id} względem wierszy Definicji gotowości, Definicji ukończenia i list kontrolnych.",
};

const pt: Text = {
  toolChecklist: "Verificando #{id} em relação ao checklist",
  studioChecklist: "Verificar o checklist",
  studioChecklistHint: "Diz para cada linha de DoR, DoD e checklist se o item a atende.",
  studioChecklistPrompt: "Verifique #{id} em relação às linhas da Definição de Preparado, da Definição de Pronto e dos checklists.",
};

const ru: Text = {
  toolChecklist: "Проверка #{id} по чек-листу",
  studioChecklist: "Проверить чек-лист",
  studioChecklistHint: "Для каждой строки DoR, DoD и чек-листов: выполняет ли ее элемент.",
  studioChecklistPrompt: "Проверь #{id} по строкам готовности к работе, критериев готовности и чек-листов.",
};

const tr: Text = {
  toolChecklist: "#{id} kontrol listesine göre kontrol ediliyor",
  studioChecklist: "Kontrol listesini kontrol et",
  studioChecklistHint: "Her DoR, DoD ve liste satırını öğenin karşılayıp karşılamadığını söyler.",
  studioChecklistPrompt: "#{id} öğesini Hazır Tanımı, Bitti Tanımı ve kontrol listesi satırlarına göre kontrol et.",
};

const zh: Text = {
  toolChecklist: "正在對照檢查清單檢查 #{id}",
  studioChecklist: "檢查清單檢查",
  studioChecklistHint: "說明 DoR、DoD 和檢查清單的每一行是否已由項目滿足。",
  studioChecklistPrompt: "請對照就緒定義、完成定義和檢查清單的各行檢查 #{id}。",
};

export const CHECKLIST_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
