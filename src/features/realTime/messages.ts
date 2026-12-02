import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  rtimeTitle: "Skutečný čas",
  rtimeTool: "Měřím skutečný čas #{id}",
  rtimeToolSprint: "Měřím skutečný čas sprintu",
  rtimeStudioHint: "Pracovní hodiny po fázích ze změn stavu, pull requestů a buildů.",
  rtimeStudioPrompt: "Použij get_real_time pro #{id} a ukaž, jak dlouho to skutečně trvalo a kam šel čas.",
  rtimeWidgetItem: "Nebo ID pracovní položky",
  rtimeWidgetHint: "Ukazuje aktuální sprint týmu, nebo jeden Story, Bug, Feature či Epic, když zadáte jeho ID.",
  realTimeFeatureTitle: "Skutečný čas",
  realTimeFeatureHint:
    "Pracovní hodiny po fázích ze změn stavu, propojených pull requestů a buildů, na pracovních položkách a v chatu. Součty po osobách jen pro správce projektu.",
  realTimeHours: "Pracovní den",
  realTimeHoursStart: "Začátek pracovního dne",
  realTimeHoursEnd: "Konec pracovního dne",
  realTimeHoursHint:
    "Skutečný čas počítá jen tyto hodiny, v časovém pásmu každého člověka, v pracovní dny týmu. Volné dny týmu z kapacity sprintů se vynechávají.",
};

const de: Text = {
  rtimeTitle: "Echtzeit",
  rtimeTool: "Echte Dauer von #{id} wird gemessen",
  rtimeToolSprint: "Echte Dauer des Sprints wird gemessen",
  rtimeStudioHint: "Arbeitsstunden je Phase aus Statuswechseln, Pull Requests und Builds.",
  rtimeStudioPrompt: "Verwende get_real_time für #{id}, um zu zeigen, wie lange es wirklich gedauert hat und wohin die Zeit ging.",
  rtimeWidgetItem: "Oder eine Work-Item-ID",
  rtimeWidgetHint: "Zeigt den aktuellen Sprint des Teams oder eine Story, einen Bug, ein Feature oder Epic, wenn Sie die ID angeben.",
  realTimeFeatureTitle: "Echtzeit",
  realTimeFeatureHint:
    "Arbeitsstunden je Phase aus Statuswechseln, verknüpften Pull Requests und Builds, an Work Items und im Chat. Summen pro Person nur für Projektadministratoren.",
  realTimeHours: "Arbeitstag",
  realTimeHoursStart: "Arbeitstag beginnt",
  realTimeHoursEnd: "Arbeitstag endet",
  realTimeHoursHint:
    "Echtzeit zählt nur diese Stunden, in der Zeitzone jeder Person, an den Arbeitstagen des Teams. Freie Tage des Teams aus der Sprint-Kapazität werden ausgelassen.",
};

const es: Text = {
  rtimeTitle: "Tiempo real",
  rtimeTool: "Midiendo el tiempo real de #{id}",
  rtimeToolSprint: "Midiendo el tiempo real del sprint",
  rtimeStudioHint: "Horas laborables por fase según cambios de estado, pull requests y builds.",
  rtimeStudioPrompt: "Usa get_real_time para #{id} y muestra cuánto tardó realmente y en qué se fue el tiempo.",
  rtimeWidgetItem: "O un ID de elemento de trabajo",
  rtimeWidgetHint: "Muestra el sprint actual del equipo, o una Story, Bug, Feature o Epic si indica su ID.",
  realTimeFeatureTitle: "Tiempo real",
  realTimeFeatureHint:
    "Horas laborables por fase según cambios de estado, pull requests y builds vinculados, en los elementos de trabajo y en el chat. Totales por persona solo para administradores del proyecto.",
  realTimeHours: "Jornada laboral",
  realTimeHoursStart: "La jornada empieza",
  realTimeHoursEnd: "La jornada termina",
  realTimeHoursHint:
    "Tiempo real cuenta solo estas horas, en la zona horaria de cada persona, en los días laborables del equipo. Los días libres del equipo de la capacidad de los sprints no se cuentan.",
};

const fr: Text = {
  rtimeTitle: "Temps réel",
  rtimeTool: "Mesure du temps réel de #{id}",
  rtimeToolSprint: "Mesure du temps réel du sprint",
  rtimeStudioHint: "Heures ouvrées par phase d'après les états, pull requests et builds.",
  rtimeStudioPrompt: "Utilise get_real_time pour #{id} afin de montrer combien de temps cela a vraiment pris et où le temps est passé.",
  rtimeWidgetItem: "Ou un ID d'élément de travail",
  rtimeWidgetHint: "Affiche le sprint en cours de l'équipe, ou une Story, un Bug, une Feature ou un Epic si vous donnez son ID.",
  realTimeFeatureTitle: "Temps réel",
  realTimeFeatureHint:
    "Heures ouvrées par phase d'après les changements d'état, les pull requests et les builds liés, sur les éléments de travail et dans le chat. Totaux par personne réservés aux administrateurs du projet.",
  realTimeHours: "Journée de travail",
  realTimeHoursStart: "La journée commence",
  realTimeHoursEnd: "La journée se termine",
  realTimeHoursHint:
    "Le temps réel ne compte que ces heures, dans le fuseau horaire de chaque personne, les jours ouvrés de l'équipe. Les jours de congé de l'équipe définis dans la capacité des sprints sont exclus.",
};

const it: Text = {
  rtimeTitle: "Tempo reale",
  rtimeTool: "Misuro il tempo reale di #{id}",
  rtimeToolSprint: "Misuro il tempo reale dello sprint",
  rtimeStudioHint: "Ore lavorative per fase da cambi di stato, pull request e build.",
  rtimeStudioPrompt: "Usa get_real_time per #{id} per mostrare quanto ha richiesto davvero e dove è andato il tempo.",
  rtimeWidgetItem: "Oppure un ID di elemento di lavoro",
  rtimeWidgetHint: "Mostra lo sprint corrente del team, oppure una Story, un Bug, una Feature o un Epic se ne indichi l'ID.",
  realTimeFeatureTitle: "Tempo reale",
  realTimeFeatureHint:
    "Ore lavorative per fase da cambi di stato, pull request e build collegati, sugli elementi di lavoro e in chat. Totali per persona solo per gli amministratori del progetto.",
  realTimeHours: "Giornata lavorativa",
  realTimeHoursStart: "La giornata inizia",
  realTimeHoursEnd: "La giornata finisce",
  realTimeHoursHint:
    "Il tempo reale conta solo queste ore, nel fuso orario di ciascuno, nei giorni lavorativi del team. I giorni liberi del team dalla capacità degli sprint sono esclusi.",
};

const ja: Text = {
  rtimeTitle: "実時間",
  rtimeTool: "#{id} の実時間を計測しています",
  rtimeToolSprint: "スプリントの実時間を計測しています",
  rtimeStudioHint: "状態の変更、プル要求、ビルドからフェーズごとの稼働時間を算出します。",
  rtimeStudioPrompt: "get_real_time を #{id} に使い、実際にかかった時間と時間の使われ方を示してください。",
  rtimeWidgetItem: "または作業項目 ID",
  rtimeWidgetHint: "チームの現在のスプリントを表示します。ID を指定すると、その Story、Bug、Feature、Epic を表示します。",
  realTimeFeatureTitle: "実時間",
  realTimeFeatureHint:
    "状態の変更、リンクされたプル要求とビルドから、作業項目とチャットでフェーズごとの稼働時間を表示します。個人ごとの合計はプロジェクト管理者のみに表示されます。",
  realTimeHours: "勤務時間",
  realTimeHoursStart: "勤務開始",
  realTimeHoursEnd: "勤務終了",
  realTimeHoursHint:
    "実時間は、各自のタイム ゾーンで、チームの稼働日のこの時間だけを数えます。スプリントのキャパシティにあるチームの休日は除きます。",
};

const ko: Text = {
  rtimeTitle: "실제 시간",
  rtimeTool: "#{id}의 실제 시간을 측정하는 중",
  rtimeToolSprint: "스프린트의 실제 시간을 측정하는 중",
  rtimeStudioHint: "상태 변경, 끌어오기 요청, 빌드에서 단계별 근무 시간을 계산합니다.",
  rtimeStudioPrompt: "#{id}에 get_real_time을 사용해 실제로 얼마나 걸렸고 시간이 어디에 쓰였는지 보여 주세요.",
  rtimeWidgetItem: "또는 작업 항목 ID",
  rtimeWidgetHint: "팀의 현재 스프린트를 보여 주며, ID를 입력하면 해당 Story, Bug, Feature 또는 Epic을 보여 줍니다.",
  realTimeFeatureTitle: "실제 시간",
  realTimeFeatureHint:
    "상태 변경, 연결된 끌어오기 요청과 빌드에서 작업 항목과 채팅에 단계별 근무 시간을 보여 줍니다. 사람별 합계는 프로젝트 관리자에게만 표시됩니다.",
  realTimeHours: "근무 시간",
  realTimeHoursStart: "근무 시작",
  realTimeHoursEnd: "근무 종료",
  realTimeHoursHint: "실제 시간은 각자의 시간대에서 팀의 근무일 중 이 시간만 셉니다. 스프린트 용량에 있는 팀 휴무일은 제외됩니다.",
};

const pl: Text = {
  rtimeTitle: "Rzeczywisty czas",
  rtimeTool: "Mierzę rzeczywisty czas #{id}",
  rtimeToolSprint: "Mierzę rzeczywisty czas sprintu",
  rtimeStudioHint: "Godziny pracy na fazę ze zmian stanu, pull requestów i buildów.",
  rtimeStudioPrompt: "Użyj get_real_time dla #{id}, aby pokazać, ile to naprawdę trwało i na co poszedł czas.",
  rtimeWidgetItem: "Lub ID elementu roboczego",
  rtimeWidgetHint: "Pokazuje bieżący sprint zespołu albo jedną Story, Bug, Feature lub Epic, gdy podasz jego ID.",
  realTimeFeatureTitle: "Rzeczywisty czas",
  realTimeFeatureHint:
    "Godziny pracy na fazę ze zmian stanu, powiązanych pull requestów i buildów, w elementach roboczych i w czacie. Sumy na osobę tylko dla administratorów projektu.",
  realTimeHours: "Dzień pracy",
  realTimeHoursStart: "Początek dnia pracy",
  realTimeHoursEnd: "Koniec dnia pracy",
  realTimeHoursHint:
    "Czas rzeczywisty liczy tylko te godziny, w strefie czasowej każdej osoby, w dni robocze zespołu. Dni wolne zespołu z pojemności sprintów są pomijane.",
};

const pt: Text = {
  rtimeTitle: "Tempo real",
  rtimeTool: "Medindo o tempo real de #{id}",
  rtimeToolSprint: "Medindo o tempo real da sprint",
  rtimeStudioHint: "Horas úteis por fase a partir de estados, pull requests e builds.",
  rtimeStudioPrompt: "Use get_real_time para #{id} e mostre quanto tempo realmente levou e para onde foi o tempo.",
  rtimeWidgetItem: "Ou um ID de item de trabalho",
  rtimeWidgetHint: "Mostra o sprint atual da equipe, ou uma Story, Bug, Feature ou Epic quando você informa o ID.",
  realTimeFeatureTitle: "Tempo real",
  realTimeFeatureHint:
    "Horas úteis por fase a partir de mudanças de estado, pull requests e builds vinculados, nos itens de trabalho e no chat. Totais por pessoa só para administradores do projeto.",
  realTimeHours: "Dia de trabalho",
  realTimeHoursStart: "O dia de trabalho começa",
  realTimeHoursEnd: "O dia de trabalho termina",
  realTimeHoursHint:
    "O tempo real conta apenas estas horas, no fuso horário de cada pessoa, nos dias úteis da equipa. Os dias de folga da equipa da capacidade dos sprints ficam de fora.",
};

const ru: Text = {
  rtimeTitle: "Реальное время",
  rtimeTool: "Измеряю реальное время #{id}",
  rtimeToolSprint: "Измеряю реальное время спринта",
  rtimeStudioHint: "Рабочие часы по фазам из смен состояния, pull request и сборок.",
  rtimeStudioPrompt: "Используй get_real_time для #{id}, чтобы показать, сколько это заняло на самом деле и куда ушло время.",
  rtimeWidgetItem: "Или ID рабочего элемента",
  rtimeWidgetHint: "Показывает текущий спринт команды или одну Story, Bug, Feature или Epic, если указать её ID.",
  realTimeFeatureTitle: "Реальное время",
  realTimeFeatureHint:
    "Рабочие часы по фазам из смен состояния, связанных pull request и сборок, в рабочих элементах и в чате. Итоги по людям видят только администраторы проекта.",
  realTimeHours: "Рабочий день",
  realTimeHoursStart: "Начало рабочего дня",
  realTimeHoursEnd: "Конец рабочего дня",
  realTimeHoursHint:
    "Реальное время учитывает только эти часы, в часовом поясе каждого человека, в рабочие дни команды. Выходные дни команды из ёмкости спринтов не учитываются.",
};

const tr: Text = {
  rtimeTitle: "Gerçek süre",
  rtimeTool: "#{id} için gerçek süre ölçülüyor",
  rtimeToolSprint: "Sprintin gerçek süresi ölçülüyor",
  rtimeStudioHint: "Durum değişiklikleri, pull request ve build'lerden aşama başına çalışma saati.",
  rtimeStudioPrompt: "#{id} için get_real_time kullan; gerçekte ne kadar sürdüğünü ve zamanın nereye gittiğini göster.",
  rtimeWidgetItem: "Ya da bir iş öğesi kimliği",
  rtimeWidgetHint: "Ekibin geçerli sprintini, kimliğini verirseniz tek bir Story, Bug, Feature ya da Epic'i gösterir.",
  realTimeFeatureTitle: "Gerçek süre",
  realTimeFeatureHint:
    "Durum değişiklikleri, bağlı pull request ve build'lerden aşama başına çalışma saatleri; iş öğelerinde ve sohbette. Kişi bazında toplamlar yalnızca proje yöneticilerine gösterilir.",
  realTimeHours: "Mesai",
  realTimeHoursStart: "Mesai başlangıcı",
  realTimeHoursEnd: "Mesai bitişi",
  realTimeHoursHint:
    "Gerçek süre yalnızca bu saatleri, herkesin kendi saat diliminde ve ekibin çalışma günlerinde sayar. Sprint kapasitesindeki ekip izin günleri sayılmaz.",
};

const zh: Text = {
  rtimeTitle: "實際時間",
  rtimeTool: "正在測量 #{id} 的實際時間",
  rtimeToolSprint: "正在測量衝刺的實際時間",
  rtimeStudioHint: "根據狀態變更、提取要求和組建計算每個階段的工作小時數。",
  rtimeStudioPrompt: "對 #{id} 使用 get_real_time，展示它實際花了多長時間以及時間花在了哪裡。",
  rtimeWidgetItem: "或工作項目 ID",
  rtimeWidgetHint: "顯示小組的目前衝刺；輸入 ID 時顯示該 Story、Bug、Feature 或 Epic。",
  realTimeFeatureTitle: "實際時間",
  realTimeFeatureHint: "根據狀態變更、連結的提取要求和組建，在工作項目和聊天中顯示每個階段的工作小時數。按人員的合計僅對專案管理員顯示。",
  realTimeHours: "工作時間",
  realTimeHoursStart: "上班時間",
  realTimeHoursEnd: "下班時間",
  realTimeHoursHint: "實際用時只計算這些小時（按每個人的時區），且只計小組工作日。衝刺容量中的小組休息日不計入。",
};

export const REAL_TIME_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
