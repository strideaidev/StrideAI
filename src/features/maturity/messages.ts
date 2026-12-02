import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  matTitle: "Vyspělost",
  matTool: "Měřím vyspělost: {unit}",
  matProject: "projekt",
  matPageHint:
    "Jak vyspělý je tým, oblast nebo produkt, podle posledních 90 dnů pracovních položek, pull requestů a nasazení. Čísla nepočítá AI.",
  matOff: "Skóre vyspělosti je pro tento projekt vypnuté. Správce ho může zapnout v Nastavení > Funkce.",
  matWidgetArea: "Nebo cesta oblasti",
  matWidgetTag: "Nebo štítek",
  matWidgetHint: "Vyberte jedno: tým, cestu oblasti nebo štítek. Bez výběru se měří celý projekt.",
  matWidgetPipeline: "Nasazovací pipeline pro Doručení",
  maturityFeatureTitle: "Skóre vyspělosti",
  maturityFeatureHint:
    "Stránka Vyspělost a nástroj v chatu: skóre backlogu, toku, předvídatelnosti, kvality, dodávek a revizí kódu po týmech, oblastech nebo značkách.",
};

const de: Text = {
  matTitle: "Reifegrad",
  matTool: "Reifegrad wird gemessen: {unit}",
  matProject: "das Projekt",
  matPageHint:
    "Wie reif ein Team, ein Bereich oder ein Produkt ist, aus den letzten 90 Tagen an Work Items, Pull Requests und Deployments. Die Zahlen berechnet keine KI.",
  matOff: "Der Reifegrad ist für dieses Projekt ausgeschaltet. Ein Administrator kann ihn unter Einstellungen > Funktionen einschalten.",
  matWidgetArea: "Oder ein Bereichspfad",
  matWidgetTag: "Oder ein Tag",
  matWidgetHint: "Wählen Sie eines: ein Team, einen Bereichspfad oder ein Tag. Ohne Auswahl wird das ganze Projekt gemessen.",
  matWidgetPipeline: "Deployment-Pipeline für Auslieferung",
  maturityFeatureTitle: "Reifegrad",
  maturityFeatureHint:
    "Die Seite Reifegrad und das Chat-Tool: Werte für Backlog, Fluss, Planbarkeit, Qualität, Auslieferung und Code-Review je Team, Bereich oder Tag.",
};

const es: Text = {
  matTitle: "Madurez",
  matTool: "Midiendo la madurez de {unit}",
  matProject: "el proyecto",
  matPageHint:
    "Qué tan maduro es un equipo, un área o un producto, según los últimos 90 días de elementos de trabajo, pull requests y despliegues. Ninguna IA calcula las cifras.",
  matOff: "La puntuación de madurez está desactivada en este proyecto. Un administrador puede activarla en Configuración > Funciones.",
  matWidgetArea: "O una ruta de área",
  matWidgetTag: "O una etiqueta",
  matWidgetHint: "Elija una: un equipo, una ruta de área o una etiqueta. Sin elección se mide todo el proyecto.",
  matWidgetPipeline: "Pipeline de despliegue, para Entrega",
  maturityFeatureTitle: "Puntuación de madurez",
  maturityFeatureHint:
    "La página Madurez y la herramienta del chat: puntuaciones de backlog, flujo, previsibilidad, calidad, entrega y revisión de código por equipo, área o etiqueta.",
};

const fr: Text = {
  matTitle: "Maturité",
  matTool: "Mesure de la maturité de {unit}",
  matProject: "le projet",
  matPageHint:
    "Le niveau de maturité d'une équipe, d'une zone ou d'un produit, d'après les 90 derniers jours d'éléments de travail, de pull requests et de déploiements. Aucune IA ne calcule les chiffres.",
  matOff: "Le score de maturité est désactivé pour ce projet. Un administrateur peut l'activer dans Paramètres > Fonctionnalités.",
  matWidgetArea: "Ou un chemin de zone",
  matWidgetTag: "Ou une balise",
  matWidgetHint: "Choisissez-en un : une équipe, un chemin de zone ou une balise. Sans choix, tout le projet est mesuré.",
  matWidgetPipeline: "Pipeline de déploiement, pour la Livraison",
  maturityFeatureTitle: "Score de maturité",
  maturityFeatureHint:
    "La page Maturité et l'outil du chat : scores de backlog, flux, prévisibilité, qualité, livraison et revue de code par équipe, zone ou balise.",
};

const it: Text = {
  matTitle: "Maturità",
  matTool: "Misuro la maturità di {unit}",
  matProject: "il progetto",
  matPageHint:
    "Quanto è maturo un team, un'area o un prodotto, dagli ultimi 90 giorni di elementi di lavoro, pull request e rilasci. Nessuna IA calcola i numeri.",
  matOff: "Il punteggio di maturità è disattivato per questo progetto. Un amministratore può attivarlo in Impostazioni > Funzionalità.",
  matWidgetArea: "Oppure un percorso area",
  matWidgetTag: "Oppure un tag",
  matWidgetHint: "Scegline uno: un team, un percorso area o un tag. Senza scelta si misura l'intero progetto.",
  matWidgetPipeline: "Pipeline di rilascio, per la Consegna",
  maturityFeatureTitle: "Punteggio di maturità",
  maturityFeatureHint:
    "La pagina Maturità e lo strumento in chat: punteggi di backlog, flusso, prevedibilità, qualità, rilascio e revisione del codice per team, area o tag.",
};

const ja: Text = {
  matTitle: "成熟度",
  matTool: "{unit} の成熟度を計測しています",
  matProject: "プロジェクト",
  matPageHint: "過去 90 日の作業項目、プル要求、デプロイから、チーム、領域、製品の成熟度を示します。数値は AI ではなくコードで計算します。",
  matOff: "このプロジェクトでは成熟度スコアがオフです。管理者は [設定] > [機能] でオンにできます。",
  matWidgetArea: "またはエリア パス",
  matWidgetTag: "またはタグ",
  matWidgetHint: "チーム、エリア パス、タグのいずれか 1 つを選びます。何も選ばないとプロジェクト全体を測定します。",
  matWidgetPipeline: "デリバリー用のデプロイ パイプライン",
  maturityFeatureTitle: "成熟度スコア",
  maturityFeatureHint:
    "成熟度ページとチャット ツール: チーム、領域、タグごとのバックログ、フロー、予測可能性、品質、デリバリー、コード レビューのスコア。",
};

const ko: Text = {
  matTitle: "성숙도",
  matTool: "{unit}의 성숙도를 측정하는 중",
  matProject: "프로젝트",
  matPageHint:
    "최근 90일의 작업 항목, 끌어오기 요청, 배포로 팀, 영역 또는 제품의 성숙도를 보여 줍니다. 숫자는 AI가 아니라 코드로 계산합니다.",
  matOff: "이 프로젝트에서는 성숙도 점수가 꺼져 있습니다. 관리자가 설정 > 기능에서 켤 수 있습니다.",
  matWidgetArea: "또는 영역 경로",
  matWidgetTag: "또는 태그",
  matWidgetHint: "팀, 영역 경로, 태그 중 하나를 선택하세요. 선택하지 않으면 프로젝트 전체를 측정합니다.",
  matWidgetPipeline: "배포 파이프라인(딜리버리용)",
  maturityFeatureTitle: "성숙도 점수",
  maturityFeatureHint: "성숙도 페이지와 채팅 도구: 팀, 영역 또는 태그별 백로그, 흐름, 예측 가능성, 품질, 배포, 코드 검토 점수.",
};

const pl: Text = {
  matTitle: "Dojrzałość",
  matTool: "Mierzę dojrzałość: {unit}",
  matProject: "projekt",
  matPageHint:
    "Jak dojrzały jest zespół, obszar lub produkt, na podstawie ostatnich 90 dni elementów roboczych, pull requestów i wdrożeń. Liczb nie wylicza AI.",
  matOff: "Wynik dojrzałości jest wyłączony w tym projekcie. Administrator może go włączyć w Ustawienia > Funkcje.",
  matWidgetArea: "Lub ścieżka obszaru",
  matWidgetTag: "Lub tag",
  matWidgetHint: "Wybierz jedno: zespół, ścieżkę obszaru lub tag. Bez wyboru mierzony jest cały projekt.",
  matWidgetPipeline: "Potok wdrożeń, dla Dostarczania",
  maturityFeatureTitle: "Wynik dojrzałości",
  maturityFeatureHint:
    "Strona Dojrzałość i narzędzie czatu: wyniki backlogu, przepływu, przewidywalności, jakości, dostarczania i przeglądu kodu dla zespołu, obszaru lub tagu.",
};

const pt: Text = {
  matTitle: "Maturidade",
  matTool: "Medindo a maturidade de {unit}",
  matProject: "o projeto",
  matPageHint:
    "O quão madura é uma equipe, área ou produto, a partir dos últimos 90 dias de itens de trabalho, pull requests e implantações. Nenhuma IA calcula os números.",
  matOff: "A pontuação de maturidade está desativada neste projeto. Um administrador pode ativá-la em Configurações > Recursos.",
  matWidgetArea: "Ou um caminho de área",
  matWidgetTag: "Ou uma tag",
  matWidgetHint: "Escolha um: uma equipe, um caminho de área ou uma tag. Sem escolha, mede o projeto inteiro.",
  matWidgetPipeline: "Pipeline de implantação, para Entrega",
  maturityFeatureTitle: "Pontuação de maturidade",
  maturityFeatureHint:
    "A página Maturidade e a ferramenta do chat: pontuações de backlog, fluxo, previsibilidade, qualidade, entrega e revisão de código por equipe, área ou tag.",
};

const ru: Text = {
  matTitle: "Зрелость",
  matTool: "Измеряю зрелость: {unit}",
  matProject: "проект",
  matPageHint:
    "Насколько зрела команда, область или продукт, по рабочим элементам, pull request и развертываниям за последние 90 дней. Числа считает код, а не ИИ.",
  matOff: "Оценка зрелости отключена в этом проекте. Администратор может включить ее в разделе Параметры > Функции.",
  matWidgetArea: "Или путь области",
  matWidgetTag: "Или тег",
  matWidgetHint: "Выберите одно: команду, путь области или тег. Без выбора измеряется весь проект.",
  matWidgetPipeline: "Конвейер развёртывания для Поставки",
  maturityFeatureTitle: "Оценка зрелости",
  maturityFeatureHint:
    "Страница «Зрелость» и инструмент чата: оценки бэклога, потока, предсказуемости, качества, поставки и ревью кода по команде, области или тегу.",
};

const tr: Text = {
  matTitle: "Olgunluk",
  matTool: "{unit} için olgunluk ölçülüyor",
  matProject: "proje",
  matPageHint:
    "Bir ekibin, alanın veya ürünün ne kadar olgun olduğu; son 90 günün iş öğeleri, pull request'leri ve dağıtımlarından. Sayıları yapay zekâ hesaplamaz.",
  matOff: "Olgunluk puanı bu projede kapalı. Bir yönetici Ayarlar > Özellikler bölümünden açabilir.",
  matWidgetArea: "Ya da bir alan yolu",
  matWidgetTag: "Ya da bir etiket",
  matWidgetHint: "Birini seçin: bir ekip, bir alan yolu ya da bir etiket. Seçim yoksa tüm proje ölçülür.",
  matWidgetPipeline: "Teslimat için dağıtım işlem hattı",
  maturityFeatureTitle: "Olgunluk puanı",
  maturityFeatureHint:
    "Olgunluk sayfası ve sohbet aracı: ekip, alan veya etiket başına backlog, akış, öngörülebilirlik, kalite, teslimat ve kod incelemesi puanları.",
};

const zh: Text = {
  matTitle: "成熟度",
  matTool: "正在測量 {unit} 的成熟度",
  matProject: "專案",
  matPageHint: "根據過去 90 天的工作項目、提取要求和部署，顯示小組、區域或產品的成熟度。數字由程式碼計算，而非 AI。",
  matOff: "此專案已關閉成熟度評分。管理員可在[設定] > [功能]中開啟。",
  matWidgetArea: "或區域路徑",
  matWidgetTag: "或標籤",
  matWidgetHint: "選擇其一：小組、區域路徑或標籤。都不選時衡量整個專案。",
  matWidgetPipeline: "部署管線（用於交付）",
  maturityFeatureTitle: "成熟度評分",
  maturityFeatureHint: "成熟度頁面和聊天工具：按小組、區域或標籤顯示待辦項目、流動、可預測性、品質、交付和程式碼檢閱的評分。",
};

export const MATURITY_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
