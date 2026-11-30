import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  rtimeTitle: "Skutečný čas",
  rtimeTool: "Měřím skutečný čas #{id}",
  rtimeToolSprint: "Měřím skutečný čas sprintu",
  rtimeStudioHint: "Pracovní hodiny po fázích ze změn stavu, pull requestů a buildů.",
  rtimeStudioPrompt: "Použij get_real_time pro #{id} a ukaž, jak dlouho to skutečně trvalo a kam šel čas.",
  realTimeFeatureTitle: "Skutečný čas",
  realTimeFeatureHint:
    "Pracovní hodiny po fázích ze změn stavu, propojených pull requestů a buildů, na pracovních položkách a v chatu. Součty po osobách jen pro správce projektu.",
};

const de: Text = {
  rtimeTitle: "Echtzeit",
  rtimeTool: "Echte Dauer von #{id} wird gemessen",
  rtimeToolSprint: "Echte Dauer des Sprints wird gemessen",
  rtimeStudioHint: "Arbeitsstunden je Phase aus Statuswechseln, Pull Requests und Builds.",
  rtimeStudioPrompt: "Verwende get_real_time für #{id}, um zu zeigen, wie lange es wirklich gedauert hat und wohin die Zeit ging.",
  realTimeFeatureTitle: "Echtzeit",
  realTimeFeatureHint:
    "Arbeitsstunden je Phase aus Statuswechseln, verknüpften Pull Requests und Builds, an Work Items und im Chat. Summen pro Person nur für Projektadministratoren.",
};

const es: Text = {
  rtimeTitle: "Tiempo real",
  rtimeTool: "Midiendo el tiempo real de #{id}",
  rtimeToolSprint: "Midiendo el tiempo real del sprint",
  rtimeStudioHint: "Horas laborables por fase según cambios de estado, pull requests y builds.",
  rtimeStudioPrompt: "Usa get_real_time para #{id} y muestra cuánto tardó realmente y en qué se fue el tiempo.",
  realTimeFeatureTitle: "Tiempo real",
  realTimeFeatureHint:
    "Horas laborables por fase según cambios de estado, pull requests y builds vinculados, en los elementos de trabajo y en el chat. Totales por persona solo para administradores del proyecto.",
};

const fr: Text = {
  rtimeTitle: "Temps réel",
  rtimeTool: "Mesure du temps réel de #{id}",
  rtimeToolSprint: "Mesure du temps réel du sprint",
  rtimeStudioHint: "Heures ouvrées par phase d'après les états, pull requests et builds.",
  rtimeStudioPrompt: "Utilise get_real_time pour #{id} afin de montrer combien de temps cela a vraiment pris et où le temps est passé.",
  realTimeFeatureTitle: "Temps réel",
  realTimeFeatureHint:
    "Heures ouvrées par phase d'après les changements d'état, les pull requests et les builds liés, sur les éléments de travail et dans le chat. Totaux par personne réservés aux administrateurs du projet.",
};

const it: Text = {
  rtimeTitle: "Tempo reale",
  rtimeTool: "Misuro il tempo reale di #{id}",
  rtimeToolSprint: "Misuro il tempo reale dello sprint",
  rtimeStudioHint: "Ore lavorative per fase da cambi di stato, pull request e build.",
  rtimeStudioPrompt: "Usa get_real_time per #{id} per mostrare quanto ha richiesto davvero e dove è andato il tempo.",
  realTimeFeatureTitle: "Tempo reale",
  realTimeFeatureHint:
    "Ore lavorative per fase da cambi di stato, pull request e build collegati, sugli elementi di lavoro e in chat. Totali per persona solo per gli amministratori del progetto.",
};

const ja: Text = {
  rtimeTitle: "実時間",
  rtimeTool: "#{id} の実時間を計測しています",
  rtimeToolSprint: "スプリントの実時間を計測しています",
  rtimeStudioHint: "状態の変更、プル要求、ビルドからフェーズごとの稼働時間を算出します。",
  rtimeStudioPrompt: "get_real_time を #{id} に使い、実際にかかった時間と時間の使われ方を示してください。",
  realTimeFeatureTitle: "実時間",
  realTimeFeatureHint:
    "状態の変更、リンクされたプル要求とビルドから、作業項目とチャットでフェーズごとの稼働時間を表示します。個人ごとの合計はプロジェクト管理者のみに表示されます。",
};

const ko: Text = {
  rtimeTitle: "실제 시간",
  rtimeTool: "#{id}의 실제 시간을 측정하는 중",
  rtimeToolSprint: "스프린트의 실제 시간을 측정하는 중",
  rtimeStudioHint: "상태 변경, 끌어오기 요청, 빌드에서 단계별 근무 시간을 계산합니다.",
  rtimeStudioPrompt: "#{id}에 get_real_time을 사용해 실제로 얼마나 걸렸고 시간이 어디에 쓰였는지 보여 주세요.",
  realTimeFeatureTitle: "실제 시간",
  realTimeFeatureHint:
    "상태 변경, 연결된 끌어오기 요청과 빌드에서 작업 항목과 채팅에 단계별 근무 시간을 보여 줍니다. 사람별 합계는 프로젝트 관리자에게만 표시됩니다.",
};

const pl: Text = {
  rtimeTitle: "Rzeczywisty czas",
  rtimeTool: "Mierzę rzeczywisty czas #{id}",
  rtimeToolSprint: "Mierzę rzeczywisty czas sprintu",
  rtimeStudioHint: "Godziny pracy na fazę ze zmian stanu, pull requestów i buildów.",
  rtimeStudioPrompt: "Użyj get_real_time dla #{id}, aby pokazać, ile to naprawdę trwało i na co poszedł czas.",
  realTimeFeatureTitle: "Rzeczywisty czas",
  realTimeFeatureHint:
    "Godziny pracy na fazę ze zmian stanu, powiązanych pull requestów i buildów, w elementach roboczych i w czacie. Sumy na osobę tylko dla administratorów projektu.",
};

const pt: Text = {
  rtimeTitle: "Tempo real",
  rtimeTool: "Medindo o tempo real de #{id}",
  rtimeToolSprint: "Medindo o tempo real da sprint",
  rtimeStudioHint: "Horas úteis por fase a partir de estados, pull requests e builds.",
  rtimeStudioPrompt: "Use get_real_time para #{id} e mostre quanto tempo realmente levou e para onde foi o tempo.",
  realTimeFeatureTitle: "Tempo real",
  realTimeFeatureHint:
    "Horas úteis por fase a partir de mudanças de estado, pull requests e builds vinculados, nos itens de trabalho e no chat. Totais por pessoa só para administradores do projeto.",
};

const ru: Text = {
  rtimeTitle: "Реальное время",
  rtimeTool: "Измеряю реальное время #{id}",
  rtimeToolSprint: "Измеряю реальное время спринта",
  rtimeStudioHint: "Рабочие часы по фазам из смен состояния, pull request и сборок.",
  rtimeStudioPrompt: "Используй get_real_time для #{id}, чтобы показать, сколько это заняло на самом деле и куда ушло время.",
  realTimeFeatureTitle: "Реальное время",
  realTimeFeatureHint:
    "Рабочие часы по фазам из смен состояния, связанных pull request и сборок, в рабочих элементах и в чате. Итоги по людям видят только администраторы проекта.",
};

const tr: Text = {
  rtimeTitle: "Gerçek süre",
  rtimeTool: "#{id} için gerçek süre ölçülüyor",
  rtimeToolSprint: "Sprintin gerçek süresi ölçülüyor",
  rtimeStudioHint: "Durum değişiklikleri, pull request ve build'lerden aşama başına çalışma saati.",
  rtimeStudioPrompt: "#{id} için get_real_time kullan; gerçekte ne kadar sürdüğünü ve zamanın nereye gittiğini göster.",
  realTimeFeatureTitle: "Gerçek süre",
  realTimeFeatureHint:
    "Durum değişiklikleri, bağlı pull request ve build'lerden aşama başına çalışma saatleri; iş öğelerinde ve sohbette. Kişi bazında toplamlar yalnızca proje yöneticilerine gösterilir.",
};

const zh: Text = {
  rtimeTitle: "实际时间",
  rtimeTool: "正在测量 #{id} 的实际时间",
  rtimeToolSprint: "正在测量冲刺的实际时间",
  rtimeStudioHint: "根据状态变更、拉取请求和生成计算每个阶段的工作小时数。",
  rtimeStudioPrompt: "对 #{id} 使用 get_real_time，展示它实际花了多长时间以及时间花在了哪里。",
  realTimeFeatureTitle: "实际时间",
  realTimeFeatureHint: "根据状态变更、链接的拉取请求和生成，在工作项和聊天中显示每个阶段的工作小时数。按人员的合计仅对项目管理员显示。",
};

export const REAL_TIME_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
