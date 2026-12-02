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
};

export const TEAM_MEMORY_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
