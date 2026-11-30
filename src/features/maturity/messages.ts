import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  matTitle: "Vyspělost",
  matTool: "Měřím vyspělost: {unit}",
  matProject: "projekt",
  matPageHint:
    "Jak vyspělý je tým, oblast nebo produkt, podle posledních 90 dnů pracovních položek, pull requestů a nasazení. Čísla nepočítá AI.",
  matOff: "Skóre vyspělosti je pro tento projekt vypnuté. Správce ho může zapnout v Nastavení > Funkce.",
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
  maturityFeatureTitle: "Olgunluk puanı",
  maturityFeatureHint:
    "Olgunluk sayfası ve sohbet aracı: ekip, alan veya etiket başına backlog, akış, öngörülebilirlik, kalite, teslimat ve kod incelemesi puanları.",
};

const zh: Text = {
  matTitle: "成熟度",
  matTool: "正在测量 {unit} 的成熟度",
  matProject: "项目",
  matPageHint: "根据过去 90 天的工作项、拉取请求和部署，显示团队、区域或产品的成熟度。数字由代码计算，而非 AI。",
  matOff: "此项目已关闭成熟度评分。管理员可在“设置”>“功能”中开启。",
  maturityFeatureTitle: "成熟度评分",
  maturityFeatureHint: "成熟度页面和聊天工具：按团队、区域或标记显示待办事项、流动、可预测性、质量、交付和代码评审的评分。",
};

export const MATURITY_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
