import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  memorySave: "Uložit do týmové paměti",
  memoryUntitled: "Odpověď z {date}",
  memorySources: "Zdroje",
  memorySavedBy: "Uložil(a) do týmové paměti {name} dne {date} z odpovědi StrideAI.",
  feedbackUp: "Dobrá odpověď",
  feedbackDown: "Nepomohlo",
  feedbackNotedUp: "Díky. Stránky, ze kterých tato odpověď vycházela, se vám teď zobrazí o něco výš.",
  toolProductKnowledge: "Přečteno, co projekt ví o {name}",
  feedbackNotedDown: "Díky. Stránky, ze kterých tato odpověď vycházela, se vám teď zobrazí o něco níž.",
  feedbackUndo: "Vzít hodnocení zpět",
  feedbackRemoved: "Hodnocení vzato zpět. Tyto stránky se vám řadí jako dřív.",
  feedbackSettingsTitle: "Vaše hodnocení odpovědí",
  feedbackSettingsHint:
    "Palec nahoru nebo dolů u odpovědi posune wiki stránky, ze kterých vycházela, o kousek výš nebo níž ve vašem vlastním hledání v tomto projektu. Hodnocení zůstávají v tomto prohlížeči: kolegové je nevidí a nikam se neodesílají.",
  feedbackSettingsCount: "Hodnocené odpovědi: {count}",
  feedbackSettingsNone: "Zatím žádné hodnocené odpovědi",
  feedbackReset: "Obnovit moje hodnocení",
  feedbackResetDone: "Obnoveno",
  feedbackStorageBlocked: "Tento prohlížeč to StrideAI nedovolil uložit, například v anonymním okně nebo při plném úložišti.",
};

const de: Text = {
  memorySave: "Im Team-Gedächtnis speichern",
  memoryUntitled: "Antwort vom {date}",
  memorySources: "Quellen",
  memorySavedBy: "Von {name} am {date} aus einer StrideAI-Antwort im Team-Gedächtnis gespeichert.",
  feedbackUp: "Gute Antwort",
  feedbackDown: "Nicht hilfreich",
  feedbackNotedUp: "Danke. Die Seiten, die diese Antwort gelesen hat, stehen für Sie jetzt etwas weiter oben.",
  toolProductKnowledge: "Gelesen, was das Projekt über {name} weiß",
  feedbackNotedDown: "Danke. Die Seiten, die diese Antwort gelesen hat, stehen für Sie jetzt etwas weiter unten.",
  feedbackUndo: "Bewertung zurücknehmen",
  feedbackRemoved: "Bewertung zurückgenommen. Diese Seiten stehen für Sie wieder wie vorher.",
  feedbackSettingsTitle: "Ihre Bewertungen von Antworten",
  feedbackSettingsHint:
    "Ein Daumen hoch oder runter bei einer Antwort schiebt die Wiki-Seiten, die sie gelesen hat, in Ihren eigenen Suchen in diesem Projekt etwas nach oben oder unten. Bewertungen bleiben in diesem Browser: Kollegen sehen sie nicht und nichts wird irgendwohin gesendet.",
  feedbackSettingsCount: "{count} bewertete Antworten",
  feedbackSettingsNone: "Noch keine bewerteten Antworten",
  feedbackReset: "Meine Bewertungen zurücksetzen",
  feedbackResetDone: "Zurückgesetzt",
  feedbackStorageBlocked:
    "Dieser Browser hat StrideAI das Speichern nicht erlaubt, zum Beispiel in einem privaten Fenster oder bei vollem Speicher.",
};

const es: Text = {
  memorySave: "Guardar en la memoria del equipo",
  memoryUntitled: "Respuesta del {date}",
  memorySources: "Fuentes",
  memorySavedBy: "Guardado en la memoria del equipo por {name} el {date}, a partir de una respuesta de StrideAI.",
  feedbackUp: "Buena respuesta",
  feedbackDown: "No me ayudó",
  feedbackNotedUp: "Gracias. Las páginas que leyó esta respuesta ahora aparecen un poco más arriba para ti.",
  toolProductKnowledge: "Leído lo que el proyecto sabe sobre {name}",
  feedbackNotedDown: "Gracias. Las páginas que leyó esta respuesta ahora aparecen un poco más abajo para ti.",
  feedbackUndo: "Retirar tu valoración",
  feedbackRemoved: "Valoración retirada. Estas páginas vuelven a ordenarse como antes para ti.",
  feedbackSettingsTitle: "Tus valoraciones de respuestas",
  feedbackSettingsHint:
    "Un pulgar arriba o abajo en una respuesta sube o baja un poco las páginas wiki que leyó en tus propias búsquedas de este proyecto. Las valoraciones se quedan en este navegador: tus compañeros no las ven y no se envían a ningún sitio.",
  feedbackSettingsCount: "{count} respuestas valoradas",
  feedbackSettingsNone: "Aún no hay respuestas valoradas",
  feedbackReset: "Restablecer mis valoraciones",
  feedbackResetDone: "Restablecido",
  feedbackStorageBlocked:
    "Este navegador no dejó que StrideAI lo guardara, por ejemplo en una ventana privada o con el almacenamiento lleno.",
};

const fr: Text = {
  memorySave: "Enregistrer dans la mémoire de l'équipe",
  memoryUntitled: "Réponse du {date}",
  memorySources: "Sources",
  memorySavedBy: "Enregistré dans la mémoire de l'équipe par {name} le {date}, à partir d'une réponse de StrideAI.",
  feedbackUp: "Bonne réponse",
  feedbackDown: "Pas utile",
  feedbackNotedUp: "Merci. Les pages lues par cette réponse remontent un peu dans vos résultats.",
  toolProductKnowledge: "Lu ce que le projet sait de {name}",
  feedbackNotedDown: "Merci. Les pages lues par cette réponse descendent un peu dans vos résultats.",
  feedbackUndo: "Retirer votre évaluation",
  feedbackRemoved: "Évaluation retirée. Ces pages se classent comme avant pour vous.",
  feedbackSettingsTitle: "Vos évaluations des réponses",
  feedbackSettingsHint:
    "Un pouce levé ou baissé sur une réponse fait monter ou descendre un peu les pages wiki qu'elle a lues dans vos propres recherches de ce projet. Les évaluations restent dans ce navigateur : vos collègues ne les voient pas et rien n'est envoyé nulle part.",
  feedbackSettingsCount: "{count} réponses évaluées",
  feedbackSettingsNone: "Aucune réponse évaluée pour l'instant",
  feedbackReset: "Réinitialiser mes évaluations",
  feedbackResetDone: "Réinitialisé",
  feedbackStorageBlocked:
    "Ce navigateur n'a pas laissé StrideAI l'enregistrer, par exemple dans une fenêtre privée ou quand le stockage est plein.",
};

const it: Text = {
  memorySave: "Salva nella memoria del team",
  memoryUntitled: "Risposta del {date}",
  memorySources: "Fonti",
  memorySavedBy: "Salvato nella memoria del team da {name} il {date}, da una risposta di StrideAI.",
  feedbackUp: "Risposta utile",
  feedbackDown: "Non utile",
  feedbackNotedUp: "Grazie. Le pagine lette da questa risposta ora salgono un po' nei tuoi risultati.",
  toolProductKnowledge: "Letto ciò che il progetto sa di {name}",
  feedbackNotedDown: "Grazie. Le pagine lette da questa risposta ora scendono un po' nei tuoi risultati.",
  feedbackUndo: "Ritira la tua valutazione",
  feedbackRemoved: "Valutazione ritirata. Queste pagine tornano a essere ordinate come prima per te.",
  feedbackSettingsTitle: "Le tue valutazioni delle risposte",
  feedbackSettingsHint:
    "Un pollice su o giù su una risposta sposta un po' più in alto o più in basso le pagine wiki che ha letto nelle tue ricerche in questo progetto. Le valutazioni restano in questo browser: i colleghi non le vedono e non vengono inviate da nessuna parte.",
  feedbackSettingsCount: "{count} risposte valutate",
  feedbackSettingsNone: "Ancora nessuna risposta valutata",
  feedbackReset: "Reimposta le mie valutazioni",
  feedbackResetDone: "Reimpostato",
  feedbackStorageBlocked:
    "Questo browser non ha permesso a StrideAI di salvarlo, ad esempio in una finestra privata o con la memoria piena.",
};

const ja: Text = {
  memorySave: "チームメモリーに保存",
  memoryUntitled: "{date} の回答",
  memorySources: "出典",
  memorySavedBy: "{name} が {date} に StrideAI の回答からチームメモリーに保存しました。",
  feedbackUp: "良い回答",
  feedbackDown: "役に立たなかった",
  feedbackNotedUp: "ありがとうございます。この回答が読んだページは、あなたの検索で少し上位に表示されます。",
  toolProductKnowledge: "{name} についてプロジェクトが知っていることを読み込みました",
  feedbackNotedDown: "ありがとうございます。この回答が読んだページは、あなたの検索で少し下位に表示されます。",
  feedbackUndo: "評価を取り消す",
  feedbackRemoved: "評価を取り消しました。これらのページの順位は元に戻ります。",
  feedbackSettingsTitle: "回答の評価",
  feedbackSettingsHint:
    "回答に高評価または低評価を付けると、その回答が読んだ Wiki ページが、このプロジェクトでのあなた自身の検索で少し上下します。評価はこのブラウザーにのみ保存され、同僚には見えず、どこにも送信されません。",
  feedbackSettingsCount: "評価した回答: {count} 件",
  feedbackSettingsNone: "評価した回答はまだありません",
  feedbackReset: "評価をリセット",
  feedbackResetDone: "リセットしました",
  feedbackStorageBlocked: "このブラウザーでは StrideAI が保存できませんでした（プライベートウィンドウや保存容量がいっぱいの場合など）。",
};

const ko: Text = {
  memorySave: "팀 메모리에 저장",
  memoryUntitled: "{date} 답변",
  memorySources: "출처",
  memorySavedBy: "{name}님이 {date}에 StrideAI 답변에서 팀 메모리에 저장했습니다.",
  feedbackUp: "좋은 답변",
  feedbackDown: "도움이 안 됨",
  feedbackNotedUp: "감사합니다. 이 답변이 읽은 페이지가 이제 내 검색에서 조금 더 위에 표시됩니다.",
  toolProductKnowledge: "{name}에 대해 프로젝트가 아는 내용을 읽었습니다",
  feedbackNotedDown: "감사합니다. 이 답변이 읽은 페이지가 이제 내 검색에서 조금 더 아래에 표시됩니다.",
  feedbackUndo: "평가 취소",
  feedbackRemoved: "평가를 취소했습니다. 이 페이지들의 순위가 이전으로 돌아갑니다.",
  feedbackSettingsTitle: "답변 평가",
  feedbackSettingsHint:
    "답변에 좋아요나 싫어요를 누르면 그 답변이 읽은 위키 페이지가 이 프로젝트의 내 검색에서 조금 위나 아래로 이동합니다. 평가는 이 브라우저에만 남으며 동료에게 보이지 않고 어디에도 전송되지 않습니다.",
  feedbackSettingsCount: "평가한 답변 {count}개",
  feedbackSettingsNone: "아직 평가한 답변이 없습니다",
  feedbackReset: "내 평가 초기화",
  feedbackResetDone: "초기화됨",
  feedbackStorageBlocked: "이 브라우저에서 StrideAI가 저장하지 못했습니다(예: 비공개 창이거나 저장 공간이 가득 찬 경우).",
};

const pl: Text = {
  memorySave: "Zapisz w pamięci zespołu",
  memoryUntitled: "Odpowiedź z {date}",
  memorySources: "Źródła",
  memorySavedBy: "Zapisane w pamięci zespołu przez {name} dnia {date} z odpowiedzi StrideAI.",
  feedbackUp: "Dobra odpowiedź",
  feedbackDown: "Nie pomogło",
  feedbackNotedUp: "Dzięki. Strony, z których korzystała ta odpowiedź, będą teraz u Ciebie nieco wyżej.",
  toolProductKnowledge: "Odczytano, co projekt wie o {name}",
  feedbackNotedDown: "Dzięki. Strony, z których korzystała ta odpowiedź, będą teraz u Ciebie nieco niżej.",
  feedbackUndo: "Cofnij ocenę",
  feedbackRemoved: "Ocena cofnięta. Te strony są dla Ciebie układane jak wcześniej.",
  feedbackSettingsTitle: "Twoje oceny odpowiedzi",
  feedbackSettingsHint:
    "Kciuk w górę lub w dół przy odpowiedzi przesuwa strony wiki, które przeczytała, nieco wyżej lub niżej w Twoich własnych wyszukiwaniach w tym projekcie. Oceny zostają w tej przeglądarce: współpracownicy ich nie widzą i nic nie jest nigdzie wysyłane.",
  feedbackSettingsCount: "Ocenione odpowiedzi: {count}",
  feedbackSettingsNone: "Brak ocenionych odpowiedzi",
  feedbackReset: "Zresetuj moje oceny",
  feedbackResetDone: "Zresetowano",
  feedbackStorageBlocked: "Ta przeglądarka nie pozwoliła StrideAI tego zapisać, na przykład w oknie prywatnym lub przy pełnej pamięci.",
};

const pt: Text = {
  memorySave: "Salvar na memória da equipe",
  memoryUntitled: "Resposta de {date}",
  memorySources: "Fontes",
  memorySavedBy: "Salvo na memória da equipe por {name} em {date}, a partir de uma resposta do StrideAI.",
  feedbackUp: "Boa resposta",
  feedbackDown: "Não ajudou",
  feedbackNotedUp: "Obrigado. As páginas que esta resposta leu agora aparecem um pouco mais acima para você.",
  toolProductKnowledge: "Lido o que o projeto sabe sobre {name}",
  feedbackNotedDown: "Obrigado. As páginas que esta resposta leu agora aparecem um pouco mais abaixo para você.",
  feedbackUndo: "Retirar sua avaliação",
  feedbackRemoved: "Avaliação retirada. Essas páginas voltam a ser ordenadas como antes para você.",
  feedbackSettingsTitle: "Suas avaliações de respostas",
  feedbackSettingsHint:
    "Um polegar para cima ou para baixo em uma resposta move um pouco para cima ou para baixo as páginas wiki que ela leu nas suas próprias buscas neste projeto. As avaliações ficam neste navegador: os colegas não as veem e nada é enviado para lugar algum.",
  feedbackSettingsCount: "{count} respostas avaliadas",
  feedbackSettingsNone: "Nenhuma resposta avaliada ainda",
  feedbackReset: "Redefinir minhas avaliações",
  feedbackResetDone: "Redefinido",
  feedbackStorageBlocked: "Este navegador não deixou o StrideAI salvar, por exemplo em uma janela privada ou com o armazenamento cheio.",
};

const ru: Text = {
  memorySave: "Сохранить в памяти команды",
  memoryUntitled: "Ответ от {date}",
  memorySources: "Источники",
  memorySavedBy: "Сохранено в памяти команды пользователем {name} {date} из ответа StrideAI.",
  feedbackUp: "Хороший ответ",
  feedbackDown: "Не помогло",
  feedbackNotedUp: "Спасибо. Страницы, которые прочитал этот ответ, теперь будут для вас чуть выше.",
  toolProductKnowledge: "Прочитано, что проект знает о {name}",
  feedbackNotedDown: "Спасибо. Страницы, которые прочитал этот ответ, теперь будут для вас чуть ниже.",
  feedbackUndo: "Отменить оценку",
  feedbackRemoved: "Оценка отменена. Эти страницы снова ранжируются для вас как раньше.",
  feedbackSettingsTitle: "Ваши оценки ответов",
  feedbackSettingsHint:
    "Палец вверх или вниз у ответа немного поднимает или опускает вики-страницы, которые он прочитал, в ваших собственных поисках в этом проекте. Оценки хранятся только в этом браузере: коллеги их не видят, и ничего никуда не отправляется.",
  feedbackSettingsCount: "Оценённых ответов: {count}",
  feedbackSettingsNone: "Оценённых ответов пока нет",
  feedbackReset: "Сбросить мои оценки",
  feedbackResetDone: "Сброшено",
  feedbackStorageBlocked: "Этот браузер не позволил StrideAI сохранить это, например в приватном окне или при заполненном хранилище.",
};

const tr: Text = {
  memorySave: "Ekip hafızasına kaydet",
  memoryUntitled: "{date} tarihli yanıt",
  memorySources: "Kaynaklar",
  memorySavedBy: "{name} tarafından {date} tarihinde bir StrideAI yanıtından ekip hafızasına kaydedildi.",
  feedbackUp: "İyi yanıt",
  feedbackDown: "Yardımcı olmadı",
  feedbackNotedUp: "Teşekkürler. Bu yanıtın okuduğu sayfalar artık sizin için biraz daha üstte çıkacak.",
  toolProductKnowledge: "Projenin {name} hakkında bildikleri okundu",
  feedbackNotedDown: "Teşekkürler. Bu yanıtın okuduğu sayfalar artık sizin için biraz daha altta çıkacak.",
  feedbackUndo: "Değerlendirmeni geri al",
  feedbackRemoved: "Değerlendirme geri alındı. Bu sayfalar senin için eskisi gibi sıralanıyor.",
  feedbackSettingsTitle: "Yanıt değerlendirmelerin",
  feedbackSettingsHint:
    "Bir yanıta verdiğin beğeni ya da beğenmeme, o yanıtın okuduğu wiki sayfalarını bu projedeki kendi aramalarında biraz yukarı ya da aşağı taşır. Değerlendirmeler bu tarayıcıda kalır: iş arkadaşların görmez ve hiçbir yere gönderilmez.",
  feedbackSettingsCount: "{count} değerlendirilmiş yanıt",
  feedbackSettingsNone: "Henüz değerlendirilmiş yanıt yok",
  feedbackReset: "Değerlendirmelerimi sıfırla",
  feedbackResetDone: "Sıfırlandı",
  feedbackStorageBlocked: "Bu tarayıcı StrideAI'ın kaydetmesine izin vermedi, örneğin gizli pencerede ya da depolama dolu olduğunda.",
};

const zh: Text = {
  memorySave: "儲存到團隊記憶",
  memoryUntitled: "{date} 的回答",
  memorySources: "來源",
  memorySavedBy: "由 {name} 於 {date} 從 StrideAI 的回答儲存到團隊記憶。",
  feedbackUp: "好回答",
  feedbackDown: "沒有幫助",
  feedbackNotedUp: "謝謝。這個回答讀過的頁面，現在在您的搜尋中會排得稍微前面一點。",
  toolProductKnowledge: "已讀取專案對 {name} 的了解",
  feedbackNotedDown: "謝謝。這個回答讀過的頁面，現在在您的搜尋中會排得稍微後面一點。",
  feedbackUndo: "收回評價",
  feedbackRemoved: "已收回評價。這些頁面的排序恢復原狀。",
  feedbackSettingsTitle: "你的回答評價",
  feedbackSettingsHint:
    "對回答按讚或倒讚，會讓該回答讀過的 Wiki 頁面在你於此專案的搜尋中稍微上升或下降。評價只保存在這個瀏覽器：同事看不到，也不會傳送到任何地方。",
  feedbackSettingsCount: "已評價 {count} 則回答",
  feedbackSettingsNone: "尚未評價任何回答",
  feedbackReset: "重設我的評價",
  feedbackResetDone: "已重設",
  feedbackStorageBlocked: "這個瀏覽器不允許 StrideAI 儲存，例如在無痕視窗中或儲存空間已滿時。",
};

export const TEAM_MEMORY_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
