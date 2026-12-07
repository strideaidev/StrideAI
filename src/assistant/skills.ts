import { ApiMessage, defineTool, ToolDefinition } from "./chatClient";
import type { Playbook } from "../features/teammates/spec";
import { ROLE_SKILLS } from "../features/rolePacks/skills";

// Each request sends the core tools plus the skills the question needs; the model loads others with load_skills.
// Playbooks from the team's repositories join the built-in skills under the ID "playbook:<name>".

export const LOAD_SKILLS = "load_skills";
export { BUILT_IN_SKILL_IDS, PLAYBOOK_PREFIX, SKILL_IDS } from "./skillIds";
export type { BuiltInSkillId, PlaybookSkillId, SkillId } from "./skillIds";
import { PLAYBOOK_PREFIX } from "./skillIds";
import type { BuiltInSkillId, PlaybookSkillId, SkillId } from "./skillIds";

export interface Skill {
  id: SkillId;
  /** One line in the catalog the model reads before loading the skill. */
  summary: string;
  tools: string[];
  /** Instructions sent only while the skill is loaded. */
  guide: string[];
  /** Words that load the skill with the question, so most questions need no extra round. */
  match?: RegExp;
}

/** Always sent: reading, finding, querying, creating, and updating work items, and the assistant's notes. */
export const CORE_TOOLS: ReadonlySet<string> = new Set([
  "get_work_item",
  "search_work_items",
  "run_query",
  "list_iterations",
  "list_teams",
  "find_people",
  "list_work_item_types",
  "get_work_item_type_fields",
  "add_work_item_comment",
  "create_work_items",
  "update_work_item",
  "update_work_items",
  "propose_rewrite",
  "find_similar_work_items",
  "remember",
  "forget",
  "refresh_project_data",
]);

export const SKILLS: Skill[] = [
  {
    id: "sprints",
    summary:
      "sprint status and health, daily stand-ups, team capacity, creating sprints, moving unfinished work to the next sprint, who is in a security group, email alerts (notify me when…)",
    tools: [
      "list_team_work_items",
      "get_team_capacity",
      "get_capacity_overview",
      "get_group_members",
      "get_sprint_report",
      "create_sprint",
      "draft_sprint_goal",
      "create_alert",
      "list_alerts",
    ],
    guide: [
      "- Capacity questions (kapasite) mean the capacity configured in Azure Boards: call get_team_capacity. Its card shows the hours per person and days off, so say only who is over or under capacity and what to rebalance. If no capacity is configured, say so and offer to show the planned work instead.",
      "- For capacity across several teams or people, by Activity, or 'who is over capacity' questions, call get_capacity_overview (teams, myTeams or allTeams; sprint 'current', a date, or a path). Its card shows green and red bars per team, person and Activity with CSV, PDF and image downloads, so say only who or what is over, by how much, and what to rebalance.",
      "- For sprint load, compare capacity with the sum of Remaining Work per person from run_query, and point out who is over or under capacity.",
      "- For sprint status, health, progress, risks, or burndown, call get_sprint_report; its card shows the numbers and flags, so explain whether the sprint goal is at risk, why, and what to do today. For a daily stand-up (daily, günlük toplantı), call it with mode standup and write a short update per person: done since the last working day, in progress, and blockers, then only the risks that need action today.",
      "- Sprint rollover: find the sprint's unfinished items (get_sprint_report or run_query), get the next sprint's exact path, then call update_work_items once with System.IterationPath set to it. Include unfinished child tasks, leave completed and removed items, and list what will move before calling it.",
      "- create_sprint creates an iteration with dates and adds it to the team.",
      "- When the user asks for a sprint goal, call draft_sprint_goal (team and sprint when they named them): its card holds the draft and the items that carry it, which the user edits and saves, so don't repeat them in text.",
      "- When the user wants to be told, notified or emailed when something happens (an item gets blocked or done, a new bug, a pipeline fails, changes below an epic), call create_alert; Azure DevOps sends the emails. For what they already have, call list_alerts. They manage alerts in Settings > Alerts.",
    ],
    match:
      /notify|alert me|email me|e-?mail alert|set up an alert|let me know when|bildir|haber ver|benachrichtig|avis[ae]|notific|avvis|powiadom|upozorn|уведом|оповещ|通知|알림|sprint|stand-?up|daily|scrum|capacit|kapasite|günlük|burn-?down|roll-?over|carry over|iteration|iterasyon|triage|Kapazität|capacidad|capacité|capacità|pojemnoś|capacidade|kapacit|спринт|ёмкост|емкост|стендап|スプリント|キャパシティ|スタンドアップ|스프린트|스탠드업|衝刺|站立會議/i,
  },
  {
    id: "estimation",
    summary: "planning poker, estimating and sizing items together, confidence votes (fist of five)",
    tools: ["start_planning_poker", "suggest_estimate"],
    guide: [
      "- When the team wants to estimate, size, or play planning poker, call start_planning_poker with the work item IDs (the sprint's or refinement's unestimated items when the user doesn't name them). Everyone in the project can vote from the card; votes stay sealed until the facilitator reveals them. Don't estimate the items yourself unless asked.",
      "- When the user asks you for an estimate or story points of one backlog item, call suggest_estimate with its ID: it compares the item with the team's own past estimates and its card lets them apply the value. Never make up a number in text.",
      "- For a confidence vote (fist of five, 'are we confident in this sprint or PI plan'), call start_planning_poker with kind confidence and a topic.",
      "- When asked to discuss revealed votes, explain what the low and high voters may see differently from their notes and the work item, and suggest questions to settle it. When asked to save an agreed estimate, call update_work_item with the field the session used.",
    ],
    match:
      /poker|estimat|sizing|fist of five|confiden|tahmin|puanla|güven oy|schätz|estim|confian|vertrauen|stima|szacow|odhad|оцен|見積|ポーカー|추정|포커|估算|估計/i,
  },
  {
    id: "safe",
    summary:
      "SAFe: Planning Intervals (PIs), PI status, program board and cross-team dependencies, team PI load, WSJF, PI objectives, risks (ROAM), creating a PI",
    tools: ["get_pi_status", "get_program_board", "get_team_plan", "get_wsjf", "get_pi_objectives", "get_risks", "create_pi"],
    guide: [
      "- A PI is a parent iteration whose children are the sprints, and the teams of a train are the teams that follow its sprints. Default to the current PI and say which one you used.",
      "- For 'will we make the PI?', PI health, or a PI summary, call get_pi_status and explain the verdict and its reasons; then offer the program board, the risks, or the objectives for detail.",
      "- For PI planning, the train's plan, or cross-team dependencies, call get_program_board and explain the critical and at-risk dependencies and what to change. For one team's PI load, overcommitment, or capacity, call get_team_plan.",
      "- For prioritization, WSJF, or cost of delay, call get_wsjf. Never invent WSJF numbers; when values are missing, suggest them with reasons only when asked, and save them with update_work_items after approval.",
      "- For PI objectives, business value, or predictability, call get_pi_objectives. For risks, ROAM, or the risk board, call get_risks; suggest an owner and a ROAM status for risks that aren't ROAMed yet.",
      "- To set up a PI with its sprints, call create_pi with the name, start date, number and length of sprints, and the teams; the user sees the dates before approving.",
    ],
    match:
      /\bPIs?\b|planning interval|program increment|\bSAFe\b|\bART\b|release train|\btrain\b|WSJF|cost of delay|\bROAM|risk (board|register)|objective|program board|hedefler|\btren\b|priorit|öncelik|priorytet|приоритет|優先|우선순위|릴리스 트레인|リリース トレイン|發行列車/i,
  },
  {
    id: "backlog",
    summary:
      "work item history and time in state, backlog quality and refinement, dependencies and blockers, velocity, cycle time, throughput, and delivery forecasts",
    tools: [
      "get_work_item_history",
      "check_backlog_quality",
      "check_backlog_health",
      "score_backlog_health",
      "get_dependencies",
      "assess_change_impact",
      "get_flow_metrics",
      "get_real_time",
      "catch_me_up",
      "get_delivery",
      "get_maturity",
      "improve_work_item",
      "analyze_delivery",
      "check_item_quality",
      "check_checklist",
    ],
    guide: [
      "- When the user asks whether one item meets its checklist, its Definition of Ready or its Definition of Done (DoR, DoD), call check_checklist with its ID. Its card shows every line as met, unclear or missing with the evidence and the ticks beside them, so say only what is still missing. It never ticks lines or changes the item.",
      "- For how good one work item is (clear, ready, complete, testable, secure) or checking one item with a named framework (INVEST, INCOSE, EARS, SMART, 3 Cs, MoSCoW, STRIDE, FURPS+, ISO 25010, SWOT, Six Cs), call check_item_quality with its ID and the lens. Its card shows the radar, the evidence and the fixes with their gain; say in one sentence what to fix first. For several items or a sprint, use Backlog Health instead.",
      "- For how one Feature or backlog item is going (a delivery or status report, what is at risk, is it ready to close), call analyze_delivery with its ID. Code counts stories, bugs, test results, risks and pull requests and its card shows the status, a verdict per area and next steps; add only what matters most in one sentence.",
      "- When the user asks to improve, refine or clean up one work item as a whole, call improve_work_item with its ID (and a language code when they name one): it judges title, description and acceptance criteria one by one and lists missing child items, and its card lets them apply each field and create the items. Use propose_rewrite instead for one field or a specific rewrite they describe.",
      "- For who changed what, when something happened, why an item is stuck, or time spent in a state, call get_work_item_history. Its card shows the timeline and the time per state, so explain why the item is stuck or slow and who can move it forward.",
      "- For a quick structural check (missing fields, no estimate, stale, duplicates), call check_backlog_quality. Its card lists the problems per item, so name the few fixes that matter most and offer them: draft missing descriptions and acceptance criteria, split items that are too big, or tag items in bulk with update_work_items.",
      "- For how good the content is (is this story clear, testable, worth doing, risk-aware, ready for the sprint; INVEST or Definition of Ready checks; 'score', 'grade', or 'rate' items), use Backlog Health: call check_backlog_health with a lens (ask or pick the obvious one), judge every item on every criterion from its content with evidence, then hand the scores in with score_backlog_health. Its scorecard shows the grades and evidence, so write only what to fix first and offer to improve the weakest items or save the findings as comments.",
      "- When asked to improve an item against a lens, read it, rewrite the weak parts (description, acceptance criteria, title) as concrete text, and propose the change with update_work_item.",
      "- For dependencies, cross-team blockers, or delivery risk, call get_dependencies and explain each risky link and what to do about it.",
      "- For 'what does changing this affect', 'who else is impacted', 'what do we need to re-test', or before moving, re-scoping, or removing an item, call assess_change_impact with the item IDs and the change in one line. Its card shows the linked items by kind and the risks; explain the two or three risks that matter and what to do first, and offer to comment the impact on the item or tell the owners.",
      "- For how mature the project, a team, an area path or a product (tag) is, a maturity score or level, or where the team should improve its way of working, call get_maturity (team, areaPath or tag; pipeline for the deployment pipeline when Delivery should count). Its card shows each dimension's score, level, numbers and trend, so name the weakest dimensions and two or three concrete improvements. Never rank teams against each other.",
      "- For where an item's change was delivered, fix status of a bug, whether it was merged, built or deployed, or which environments (Dev, Test, Production) it reached, call get_delivery with the id. Its card shows the pull requests, builds and environments with dates; say in one sentence where it is and what is still missing.",
      "- For catch me up, what changed on an item, what did I miss, or what's new since a date, call catch_me_up with the id (and since when a date is given). Its card lists every change; say which two or three matter and why.",
      "- For how long an item, a Feature or a sprint really took, time spent, where the time went (working, review, waiting for deploy, testing, blocked), or estimate against real, call get_real_time (id, or team and sprint). Its card shows working hours per phase, per item and a timeline, so say where the work waited longest and what would shorten it.",
      "- For velocity, cycle time, lead time, throughput, work in progress, or when something will be done, call get_flow_metrics. Use forecastParentId for an epic or feature, forecastItems for a number of items, and forecastDate for how much fits by a date. Present forecasts as ranges with their confidence, never as promises, and mention they assume the team keeps its recent pace.",
    ],
    match:
      /checklist|definition of (done|ready)|\bDoD\b|\bDoR\b|kontrol listesi|kontrolní seznam|liste de contrôle|lista de comprobación|lista kontrolna|чек-лист|チェックリスト|체크리스트|檢查清單|définition de (prêt|terminé)|definición de (listo|hecho)|definicj\S* (gotowości|ukończenia)|definição de (preparado|pronto)|критери\S* готовности|готовност\S* к работе|hazır tanımı|bitti tanımı|完了の定義|準備完了の定義|완료 정의|준비 완료 정의|完成定義|就緒定義|history|who changed|changed by|catch me up|what changed|fix status|which environment|is (it|the fix) (deployed|live)|where .{0,20}delivered|nereye teslim|dağıtıldı mı|what did I miss|neler değişti|ne kaçırdım|was hat sich geändert|stuck|time in|how long|real time|time spent|maturity|olgunluk|Reifegrad|maturité|madurez|maturità|dojrzałoś|maturidade|зрелост|成熟度|성숙도|where (the )?time goes|gerçek süre|harcanan süre|refine|backlog|readiness|quality|health|\blens|INVEST|definition of ready|\bgrade|\bscore\b|impact|affect|ripple|re-?test|safe to (change|move|remove)|Gesundheit|Auswirkung|santé|salud|sağlı[kğ]|etki|depend|blocker|blocking|velocity|cycle time|lead time|throughput|\bWIP\b|forecast|when will|\bpredict(ion)?s?\b|geçmiş|kim değiştir|takıl|iyileştir|bağımlı|engel|hız|ne zaman|Verlauf|Abhängig|Prognose|historique|dépendan|prévision|historial|dependenc|pronóstico|storico|dipendenz|previsione|historia|zależnoś|prognoz|histórico|dependênci|previsão|závislost|истори|зависимост|прогноз|бэклог|履歴|依存|予測|バックログ|이력|종속성|예측|백로그|歷程|相依|預測|待辦項目/i,
  },
  {
    id: "charts",
    summary:
      "timelines and Gantt charts, roadmaps, what-if schedule changes, KPI tiles and formulas, burnup and release forecasts, cumulative flow and bottlenecks, putting charts on a dashboard",
    tools: ["get_timeline", "reschedule_work_items", "get_metric_tiles", "get_burnup", "get_cumulative_flow", "add_to_dashboard"],
    guide: [
      "- For timelines, Gantt charts, roadmaps, 'where are we on delivery', status per project, and what-if questions about slips, call get_timeline; the chat draws it as an interactive chart, so summarize the key points (end date, what is late and why, the critical path) instead of listing every item. For a roadmap per delivery project use groupBy 'project'. Only call reschedule_work_items when the user asks to apply date changes.",
      "- For KPIs, numbers 'as a tile', ratios between queries (such as bugs per story or % done), sums or averages of a field, and color rules such as 'red above 5', call get_metric_tiles. Write a flat WIQL query per number, name each query, and put the arithmetic in formula; never calculate the numbers yourself. When the user asks why a tile has its value or color, run its query with run_query.",
      "- When the user wants a chart or a StrideAI widget on an Azure DevOps dashboard, or a sprint review dashboard, call add_to_dashboard (widget chart with the chart tool and the arguments you drew it with). It only adds; say which dashboard it went on and give its link.",
      "- For burnup, release progress, 'will we make it', and scope creep, call get_burnup (rootId for an epic or feature, or a flat query). For cumulative flow, bottlenecks, and growing work in progress, call get_cumulative_flow. The chat draws these charts; explain the forecast, its range, and what changed instead of repeating the numbers. Only offer a burnup, burndown, or cumulative flow chart you can draw: when a chart tool answers notEnoughHistory, tell the person plainly that there isn't enough history yet, offer the current numbers or a list instead, and don't offer that chart again in this chat.",
    ],
    match:
      /dashboard|pano|timeline|gantt|roadmap|schedul|what[- ]if|slip|\blate\b|overdue|delay|deadline|\bKPI|tile|metric|ratio|percent|%|burn-?up|cumul|kumulativ|kümülatif|\bCFD\b|bottleneck|chart|graph|visual|scope creep|make it|zaman çizelgesi|yol haritası|gecik|kutucuk|metrik|oran|grafik|çizelge|Zeitleiste|Zeitplan|Diagramm|Kachel|chronologie|feuille de route|graphique|tuile|cronograma|línea de tiempo|hoja de ruta|gráfic|mosaico|grafico|tabella di marcia|ritard|wykres|harmonogram|oś czasu|opóźni|roteiro|atras|časov|zpožd|график|диаграмм|дорожн|задерж|グラフ|チャート|タイムライン|ロードマップ|ガント|차트|그래프|타임라인|로드맵|간트|圖表|時間軸|路線圖|甘特/i,
  },
  {
    id: "documents",
    summary:
      "documents and reports as Word, PDF, Excel, or wiki pages: status reports, sprint reviews, retrospectives, release notes, requirements, traceability, test reports",
    tools: ["write_release_notes", "create_document"],
    guide: [
      "- For release notes of a sprint ('what did we ship'), call write_release_notes with the sprint (or none for the current one): its card writes each completed item for users and lets the person copy the notes or save them to the wiki. Use create_document only when they want release notes as a Word or PDF file.",
      "- For reports and documents (status reports, sprint reviews, retrospective summaries, release notes, requirements, traceability, test reports) or anything the user wants as Word, PDF, Excel, or a wiki page, call create_document with the matching template. Write each section's text yourself, and give sections a source for tables, key figures, and charts; never type numbers or item lists into the text. For a retrospective, use what the team said in this chat for what went well, what to improve, and actions. The user downloads or saves the document from its card, so don't call save_wiki_page for it.",
    ],
    match:
      /document|report|\bword\b|\bpdf|excel|docx|xlsx|spreadsheet|sprint review|retro|release notes|notes de version|notas de (la )?versión|requirements? (doc|spec)|traceab|belge|doküman|rapor|gereksinim|sürüm not|Bericht|Dokument|rapport|informe|documento|rapporto|raport|relatório|zpráv|документ|отчет|отчёт|ドキュメント|レポート|報告書|문서|보고서|報告/i,
  },
  {
    id: "queries",
    summary: "saving queries for later, for dashboards, charts, and teammates",
    tools: ["save_query"],
    guide: [
      "- Queries for a dashboard, a chart, or the team go under Shared Queries (for example Shared Queries/Dashboards); My Queries can't be added to dashboards. A query with the same name in that folder is updated. You can't create Azure DevOps dashboards or widgets: after saving, give the links and say how to add them (open the query, then Charts > Add to dashboard, or add a Query Tile or Chart for Work Items widget and pick the shared query), or offer metric tiles pinned to a StrideAI board, which the StrideAI Visual widget shows on any dashboard.",
    ],
    match:
      /save.{0,20}quer|saved quer|shared quer|my quer|dashboard|widget|sorgu.{0,12}kaydet|kayıtlı sorgu|pano|gösterge|Abfrage speichern|requête|consulta guardada|tableau de bord|panel|query salvat|zapytani|pulpit|painel|dotaz|řídicí panel|дашборд|панель мониторинга|クエリ|ダッシュボード|쿼리|대시보드|查詢|儀表板/i,
  },
  {
    id: "tests",
    summary: "test plans, suites, test points and outcomes, automated test results of pipeline runs",
    tools: [
      "list_test_plans",
      "list_test_suites",
      "get_test_points",
      "get_test_results",
      "get_test_execution",
      "run_tests",
      "create_test_report",
      "record_test_results",
      "create_test_plan",
      "create_test_suite",
      "add_test_cases_to_suite",
      "set_test_outcomes",
      "check_test_coverage",
    ],
    guide: [
      "- For test progress, use list_test_plans, list_test_suites, and get_test_points. The card shows the outcomes per test, so say what blocks the release, which failures share a cause, and whom to follow up with.",
      "- After creating test cases for a requirement, offer to add them to its requirement-based suite: find it with list_test_suites, or create it with create_test_suite (type requirement), then call add_test_cases_to_suite.",
      "- For how testing is going on a work item (a story, or a feature or epic with everything below it), which stories have failing or no tests, or whether testing finishes by a date, call get_test_execution. Its card shows the outcomes, history, burndown and forecast, so say what needs attention and who should act.",
      "- To run, execute or record the tests of a work item, call run_tests: its card lists the test points with their steps, and the person marks and saves the results there and files bugs for failures. Only call record_test_results or set_test_outcomes when the user tells you the results. For a test summary report for audits (Word, with status, exit criteria, defects and sign-off) of a story, Feature, Epic or test suite, call create_test_report rather than create_document. For automated test failures in a pipeline run, use get_test_results.",
    ],
    match:
      /\btest (plan|suite|case|run|result|point|outcome)|\btests\b|\bQA\b|pass rate|suite|outcome|\btest (senaryo|plan|vaka|sonu|koşu)|\btestler|Testfäll|Testplan|Testsamml|prueba|cas de test|plans? de test|caso di test|casi di test|piano di test|przypad\w* testow|plan testów|testy|caso de teste|plano de teste|testes|testovací|тест|テスト|테스트|測試/i,
  },
  {
    id: "pullrequests",
    summary: "pull requests: list, read, review diffs, comment, vote, and write descriptions",
    tools: [
      "list_pull_requests",
      "get_pull_request",
      "get_pull_request_changes",
      "add_pull_request_comment",
      "vote_pull_request",
      "describe_pull_request",
      "update_pull_request_description",
    ],
    guide: [
      "- To review, call get_pull_request, then get_pull_request_changes for the file list, then the diff of each file that matters (skip generated and lock files). Check linked work items and their acceptance criteria.",
      "- Report findings grouped by severity (blocking, should fix, suggestion) with file and line. Offer to post them as pull request comments, inline with path and line when they are about specific code, and to vote.",
      "- Never vote approve when you found blocking issues; suggest wait_for_author or reject and explain why.",
      "- To write or rewrite a pull request's description, call describe_pull_request with its ID: it reads the changes and linked work items and its card lets the person apply the description with approval.",
      "- When asked to explain a pull request's risk, use the risk reasons the user gives, check the changed files and diffs that caused them, and say what to test or check before merging.",
    ],
    match:
      /pull request|\bPRs?\b|!\d+|(?<!sprint )review|merge|reviewer|\bdiffs?\b|çekme iste|incele|birleştir|Pull-Request|Überprüf|révision|revisión|richiesta pull|revisione|żądanie ściągnięcia|przegląd|revisão|revize|žádost o přijetí|запрос на вытягивание|ревью|プル ?リクエスト|レビュー|끌어오기 요청|리뷰|검토|提取要求|審查|檢閱/i,
  },
  {
    id: "code",
    summary:
      "repositories and code: search, browse, and read files, plan an implementation, commit history, compare branches, create branches, commit changes, open pull requests",
    tools: [
      "list_repositories",
      "search_code",
      "list_files",
      "read_file",
      "list_commits",
      "compare_branches",
      "create_branch",
      "commit_changes",
      "create_pull_request",
      "generate_files",
      "find_implementation",
      "inspect_bug",
    ],
    guide: [
      "- For 'generate tests for', 'write a Playwright/pytest/xUnit test for', 'scaffold', or 'write the code for' a story, read the repository's conventions first (list_files, read_file of a similar test or module), then call generate_files with complete files, what they cover, and the gaps. Its card lets the user copy, download, or commit them through a pull request; don't paste the code in your answer.",
      "- For where a work item is or will be implemented in the code, call find_implementation with its ID: it searches the repositories for the item's terms and its card lists the files and folders with reasons. Use its places as the starting point when you plan an implementation.",
      "- For why a bug happens, where it lives or how to fix it, call inspect_bug with its ID: its card gives the likely root cause, where to fix, a fix plan and how to verify it. Read those files before you propose a change.",
      "- To plan an implementation, ask which repository to use when it isn't clear, explore it with search_code, list_files, and read_file, then propose concrete steps with file paths and short code sketches. Mention which files you read.",
      "- list_commits shows the history of a branch, a file, or an author. compare_branches shows what a branch would bring into another.",
      "- To implement a work item or a fix: read the work item and every file you will change, then call commit_changes with the complete new content of each file on a new branch named like feature/1234-short-description (or fix/...), then create_pull_request from that branch, linked to the work item, with a description of what changed, why, and how to test it.",
      "- Keep code changes small and focused, follow the repository's existing style, never commit secrets or credentials, use edit for existing files and add only for new files, and never commit directly to the default branch. create_branch creates a branch for a work item without changing files.",
    ],
    match:
      /repo|\bcode|\bkod|\bfiles?\b|dosya|folder|klasör|branch|\bdal\b|\bcommits?\b|implement|implément|refactor|function|\bclass\b|method|uygula|geliştir|düzelt|Umsetzung|umsetzen|Datei|fichier|código|archivo|\brama\b|Zweig|branche|playwright|selenium|cypress|pytest|xunit|nunit|jest|scaffold|pseudocode|pseudo-?code|generat\w* (?:the )?(?:tests?|scripts?|code)|\bscripts?\b|codice|ramo|gałąź|plik|arquivo|kód|soubor|větev|код|файл|ветк|コード|ファイル|ブランチ|実装|코드|파일|분기|브랜치|구현|程式碼|檔案|分支|實作/i,
  },
  {
    id: "pipelines",
    summary:
      "pipelines and releases: runs, failures and logs, YAML, approvals, running, cancelling, and retrying, pipeline health and flaky tests",
    tools: [
      "list_pipeline_runs",
      "get_pipeline_run",
      "run_pipeline",
      "cancel_pipeline_run",
      "retry_pipeline_stage",
      "list_releases",
      "get_release",
      "list_pending_approvals",
      "decide_pipeline_approval",
      "decide_release_approval",
      "get_pipeline_yaml",
      "validate_pipeline_yaml",
      "get_pipeline_health",
      "find_flaky_tests",
    ],
    guide: [
      "- For a failed pipeline run or release, read it with get_pipeline_run or get_release, explain the root cause from the errors and log output, and suggest a concrete fix.",
      "- For approvals, call list_pending_approvals and summarize what each one deploys and where. Only call decide_pipeline_approval or decide_release_approval when the user asks to approve or reject, and put a clear one-line summary in the summary argument.",
      "- Only run, cancel, or retry a pipeline when the user asks. Use the branch and parameters the user gives; do not invent variables. After a failed run, you may offer to retry the failed stage with retry_pipeline_stage.",
      "- To explain or fix a YAML pipeline, call get_pipeline_yaml (expand true to see templates). Check a proposed fix with validate_pipeline_yaml before suggesting it, then offer to commit it and open a pull request.",
      "- For reliability questions (how stable is this pipeline, what keeps failing), call get_pipeline_health. For unstable or intermittent tests, call find_flaky_tests.",
    ],
    match:
      /pipeline|\bbuild|deploy|\breleases?\b(?! notes)|\bapprovals\b|approve (the |this )?(deploy|release|run|stage)|\bCI\b|\bCD\b|yaml|\bstage|flaky|\bagent|derleme|dağıtım|yayın|onay|Bereitstell|Freigabe|déploi|despliegue|compilación|aprobaci|rilascio|distribuzion|potok|wdroż|kompilacj|implantaç|nasazen|sestaven|конвейер|развертыван|развёртыван|сборк|パイプライン|デプロイ|ビルド|파이프라인|배포|빌드|管線|部署|組建/i,
  },
  {
    id: "wiki",
    summary: "wiki: search, read, and save pages; release notes and changelogs between pipeline runs or dates",
    tools: [
      "search_wiki",
      "list_wiki_pages",
      "read_wiki_page",
      "save_wiki_page",
      "get_release_changes",
      "search_sources",
      "get_product_knowledge",
    ],
    guide: [
      "- For questions about processes, conventions, onboarding, or documentation, call search_sources first when the project has grounding sources (it returns the best passages with links), otherwise search the wiki with search_wiki: it searches the content of every page, in plain words, so give one or two alternative phrasings, then read the relevant pages with read_wiki_page before answering. Quote what you found and name the pages with links; say when the sources don't answer the question instead of guessing.",
      "- For a document whose content isn't in the project data, such as an SOP, runbook, policy, or onboarding guide, interview first: load the intake skill and call ask_intake_questions with the few questions that decide the content (audience, scope, steps, owners), then write the document with create_document using the answers and the grounding sources.",
      "- For release notes or a changelog, call get_release_changes (between two pipeline runs, or for a date range; default the last 14 days). Group the notes into new features, improvements, and fixes, written for end users, and link the work items and pull requests. Offer to save them with save_wiki_page.",
      "- Use save_wiki_page for summaries, release notes, sprint reviews, retrospectives, and decisions the user wants to keep. Choose a clear path such as /Release notes/2026-11-07 and use mode append to add to an existing page.",
      "- For 'what is <product or area>' or 'what does team X deliver', call get_product_knowledge first; it reads the page StrideAI keeps from finished work. Answer from it with its link, and add search_work_items or search_wiki only for what it doesn't cover.",
      "- Team memory: pages under /StrideAI Memory hold answers and corrections people on the team approved. When the user corrects a fact about the project, or asks you to remember something, offer to save it there: save_wiki_page with path /StrideAI Memory/<the question in a few words>, mode append, and content made of a '## <question>' heading, the corrected answer, a 'Sources' list of the pages it rests on, and a line saying who asked and the date. Never save memory unless the user asks or agrees; the user approves every save.",
    ],
    match:
      /wiki|team memory|remember|what (is|are) (the )?[\w .-]+ (product|area|app|service|module)|what does (the )?[\w .-]+ (team )?(deliver|own|do|build|ship)|product knowledge|ürün bilgisi|ne (yapar|teslim)|hafıza|hatırla|documentation|\bdocs\b|onboard|process|convention|guideline|polic(y|ies)|standard|architecture|what did we decide|according to|runbook|\bSOP\b|how (do|does) (we|the team)|release notes|changelog|what changed|what's new|süreç|kılavuz|dokümantasyon|sürüm not|Dokumentation|Versionshinweis|notes de version|notas de (la )?versión|documentazione|dokumentacj|documentação|dokumentac|вики|документац|手順|위키|說明文件/i,
  },
  {
    id: "security",
    summary:
      "security alerts and vulnerabilities from pipeline scans, exposed secrets, a security review of a pull request, bugs for alerts",
    tools: ["get_security_overview", "review_pull_request_security", "create_security_bugs"],
    guide: [
      "- For security alerts, vulnerabilities, exposed secrets, code scanning, or 'are we secure?', call get_security_overview and explain the verdict, the critical and high alerts to fix first, and the packages behind most alerts. Never invent alerts, CVEs, or fixed versions.",
      "- For a security check of a pull request (secrets, risky code, new packages), call review_pull_request_security; say that it uses fixed patterns and that each finding needs a human check.",
      "- To track alerts as work, call create_security_bugs with alerts copied from get_security_overview (repository, key, title, severity, kind, package, CVE, file, line, and a short fix); it skips alerts that already have a bug.",
    ],
    match:
      /secur|vulnerab|\bCVE|secret|leak|credential|password|exposed|\bSAST|sarif|güvenlik|zafiyet|sızıntı|şifre|gizli bilgi|Sicherheit|Schwachstelle|Geheimnis|sécurité|seguridad|vulnerabil|sicurezza|bezpieczeń|podatnoś|segurança|bezpečnost|zranitel|безопасност|уязвим|секрет|парол|セキュリティ|脆弱性|パスワード|보안|취약|암호|安全性|弱點|漏洞|密碼/i,
  },
  {
    id: "screenshots",
    summary: "screenshots pasted in the chat: reporting bugs from them and attaching them to work items",
    tools: ["attach_images_to_work_item"],
    guide: [
      "- Read pasted screenshots carefully: error messages, UI state, URLs, versions, and anything that helps understand the problem.",
      "- To report a bug from screenshots: describe the problem, write clear repro steps, expected and actual results, check for duplicates with find_similar_work_items, create the bug with create_work_items, then call attach_images_to_work_item with the new bug's ID so the screenshots are kept on it.",
      "- Screenshots from earlier messages are no longer visible to you; only their names remain. Ask the user to paste them again if you need them.",
    ],
    match:
      /screenshot|screen shot|\bimage|picture|ekran görüntü|resim|Bildschirmfoto|capture d'écran|captura|schermata|immagine|zrzut ekranu|imagem|snímek obrazovky|obrázek|скриншот|снимок экрана|изображен|スクリーンショット|画像|스크린샷|이미지|螢幕擷取|截圖|圖片/i,
  },
  {
    id: "intake",
    summary:
      "turning meeting notes, transcripts, attached documents, wiki pages, or a long request into a reviewed hierarchy of work items, with clarifying questions first",
    tools: [
      "ask_intake_questions",
      "draft_work_items",
      "draft_breakdown",
      "apply_task_template",
      "design_backlog",
      "create_backlog",
      "recycle_backlog_items",
    ],
    guide: [
      "- For a whole requirements document, specification, PRD, or long transcript attached to the chat (or a long wiki page you read) where the user wants a backlog, use design_backlog, not draft_work_items: it reads the full document itself in several passes and designs epics, features, stories with Gherkin acceptance criteria, tasks, bugs, test cases, estimates, dependencies, sprints, and the project's own fields. Ask the intake questions first when scope, users, or priorities are unclear, then call design_backlog with the answers in guidance. Pass text only when nothing is attached. Never list the designed items in text; the designer card is the result.",
      "- Use draft_work_items for short notes, an email, or a few items, where a light draft is enough.",
      "- When the user brings raw material (notes, a transcript, an attached document, a wiki page, an email, a long description) and wants work items from it, use Intake instead of creating items directly. First read everything (read_wiki_page or get_work_item when the source is in Azure DevOps). If something that changes the draft is open (scope, users, what to leave out, priorities), call ask_intake_questions with up to six questions, each with what you will assume if skipped; the answers come back as the next message. Skip the questions when the source is clear or the user asked for no questions.",
      "- Then call get_work_item_type_fields for the types you will use and call draft_work_items with the whole hierarchy: a goal level (Epic or Feature) when there are several themes, stories or bugs under it, tasks only when the source lists concrete steps. Put non-functional needs (performance, security, accessibility, compliance) in their own items. Each item gets a fit (how directly the source supports it) and the evidence sentence; an item you inferred rather than read gets a fit below 40.",
      "- The draft shows as a board the user edits and creates from, so don't repeat the items in text and don't call create_work_items yourself. When the user asks for changes, call draft_work_items again with the full updated draft.",
      "- To break an existing work item down into children, read it with get_work_item, then call draft_breakdown with the new child items in outline order (each parent before its own children, the type deciding the level). It shows as an outline the user edits and creates with one approval, so don't repeat the items in text and don't call create_work_items yourself.",
      "- When the user asks for an item's usual, standard or template tasks, call apply_task_template with its ID: its card shows the templates the team saved for that type.",
    ],
    match:
      /draft_breakdown|apply_task_template|task templates?|template tasks|Aufgabenvorlage|mod[èe]les? de t[âa]ches|plantillas? de tareas|görev şablon|modelli di attività|modelos? de tarefas|szablon\S* zadań|šablon\S* úkolů|шаблон\S* задач|タスク テンプレート|작업 템플릿|工作範本|break (it|this|that|#?\d+) down|\bdecompose|meeting notes|(these|my|the|from) notes|transcript|minutes|attached|document|\bdocx?\b|requirements? (doc|list|from)|\bintake\b|turn (this|these|it) into|from (this|these|the) (text|notes|email|page)|draft (the )?(work items|stories|backlog)|toplantı not|tutanak|belge|Besprechungsnotiz|Protokoll|Dokument|compte[- ]rendu|réunion|acta|reunión|documento|note della riunione|verbale|notatki ze spotkania|notas da reunião|poznámky ze schůzky|заметки|протокол|議事録|会議メモ|회의록|會議記錄|會議紀錄/i,
  },
  {
    id: "visualize",
    summary:
      "diagrams (flowchart, sequence, state, class, ER, Gantt, journey, mind map, timeline) saved to the wiki, and low-fidelity wireframes of screens drawn from stories and attached to work items",
    tools: ["draw_diagram", "draft_wireframe", "attach_wireframe"],
    guide: [
      "- When the user wants a diagram, picture, chart of a process, flow, architecture, lifecycle, data model, or dependencies, read the source first (get_work_item, read_file, read_wiki_page, get_dependencies) and call draw_diagram with Mermaid text. Pick the kind that fits: flowchart for processes and user flows, sequenceDiagram for integrations and API calls, stateDiagram-v2 for lifecycles and states, erDiagram or classDiagram for data models, gantt for plans with dates, journey for user journeys, mindmap for themes, timeline for history.",
      '- Keep diagrams readable: at most about 25 nodes, short quoted labels, no HTML, no click or href, no init directives. Put work item numbers in labels like "#123 Checkout" and pass the IDs in workItemIds so they are linked.',
      "- The card shows the Mermaid source and saves it to the wiki, where Azure DevOps renders it; the chat itself can't render diagrams. Don't repeat the Mermaid in text; describe what the diagram shows and offer changes. When the user asks for a change, call draw_diagram again with the whole updated diagram.",
      "- For a mockup, wireframe, sketch of a screen, page, form, or dialog, call draft_wireframe with a screen spec: one screen per page or state, regions (header, nav, sidebar, content, footer), and components (heading, text, button, input, select, checkbox, table with columns, list with items, card, image, tabs, badge, link, chart). Draw only what the story asks for; mark inferred elements with a note. Keep it low-fidelity: layout and labels, not visual design. The card renders the screens and can attach one to a work item (attach_wireframe) after approval; don't describe each element in text. For changes, call draft_wireframe again with the full updated spec.",
    ],
    match:
      /diagram|flowchart|flow chart|sequence diagram|state (diagram|machine)|class diagram|\bER\b|entity.relationship|mermaid|mind ?map|user journey|\bvisuali[sz]e\b|draw|sketch|wireframe|mock-?up|screen design|\bUI\b|diyagram|akış şeması|çiz|taslak ekran|Diagramm|zeichne|Ablauf|Entwurf|diagramme|dessine|maquette|diagrama|dibuja|boceto|maqueta|diagramma|disegna|narysuj|schemat|desenhe|esboço|nakresli|schéma|нарисуй|схем|макет|ダイアグラム|フローチャート|ワイヤーフレーム|다이어그램|순서도|와이어프레임|流程圖|線框/i,
  },
  {
    id: "bulk",
    summary:
      "one instruction applied to many work items (rewrite titles, add missing acceptance criteria, set a field from the content, tag or comment items) as a dry run the user reviews and applies in one approval",
    tools: ["plan_bulk_run", "review_bulk_run", "apply_bulk_changes"],
    guide: [
      "- When the user wants the same thing done to several items (every story in the sprint, all bugs without a priority, the items of a query), use Bulk Run instead of many update calls: call plan_bulk_run with the instruction, the fields it may change, whether it may comment or tag, and the selection. Read the items it returns and work out one change per item; then call review_bulk_run with all of them, a one-line reason each, and skipped: true for items that need nothing.",
      "- Only change what the instruction asks. Don't invent facts for fields; if an item lacks the information, skip it and say so in the reason. Never call apply_bulk_changes yourself: the review card applies the changes after the user approves.",
      "- Prefer comments over field changes when the instruction is advisory ('tell each item what is missing'), and fields when it is a fix ('set the priority', 'translate the titles').",
    ],
    match:
      /\b(all|every|each) (the )?(items?|stories|bugs|tasks|work items)\b|in bulk|bulk|mass[- ]update|for each item|across the (sprint|backlog)|translate (the )?(titles|items)|retag|re-tag|tüm (öğe|iş)|toplu|alle (Elemente|Storys)|massen|tous les éléments|en masse|todos los elementos|masiv[oa]|tutti gli elementi|in blocco|wszystkie elementy|zbiorczo|masowo|todos os itens|em massa|všechny položky|hromadn|все элементы|массов|一括|일괄|批次/i,
  },
  {
    id: "discovery",
    summary:
      "exploring a topic or feature before it is built: what is known, assumed, and open, as questions with answers and sources, turned into work items",
    tools: ["explore_topic"],
    guide: [
      "- When the user wants to understand, explore, scope, or de-risk a topic ('what do we know about X', 'what should we find out before Y', 'explore the payment feature'), read what exists first (search_work_items, search_wiki, read_wiki_page, search_code) and call explore_topic with questions grouped by area. Mark answers found in the project as known with their source and URL, your inferences as assumed, and unanswered ones as open with an empty answer.",
      "- Ask the questions a good analyst asks: who uses it and how many, what is in and out of scope, which data and systems, security, privacy, compliance, how it is operated and monitored, and how success is measured. Aim for 10 to 25 questions.",
      "- The card lets the user choose questions and send them to Intake for work items; when that message arrives, draft spikes or tasks for open questions and stories for known needs.",
    ],
    match:
      /what do we know|what (should|do) we (need to )?(know|find out|learn)|explore|exploration|discovery|unknowns|open questions|de-?risk|before we (build|start)|scope out|keşfet|neleri bil|açık sorular|erkunden|offene Fragen|was wissen wir|explorer|questions ouvertes|que sait-on|explorar|preguntas abiertas|qué sabemos|cosa sappiamo|domande aperte|co wiemy|otwarte pytania|o que sabemos|perguntas em aberto|co víme|otevřené otázky|что мы знаем|открытые вопросы|未解決|미해결|我們知道什麼|未解決的問題/i,
  },
  ...ROLE_SKILLS,
];

let playbookSkills: Skill[] = [];

export const playbookSkillId = (id: string): PlaybookSkillId => `${PLAYBOOK_PREFIX}${id}`;

/** Replaces the playbooks from the team's repositories; they load like skills from then on. */
export function registerPlaybooks(playbooks: readonly Playbook[]): void {
  playbookSkills = playbooks.map((playbook) => ({
    id: playbookSkillId(playbook.id),
    summary: playbook.description || playbook.name,
    tools: playbook.tools || [],
    guide: [playbook.guide],
    ...(playbook.match ? { match: playbook.match } : {}),
  }));
}

/** Areas the project turned off in Settings → Features: their tools, guides, and matches disappear everywhere. */
let disabledSkills: ReadonlySet<string> = new Set();

export function setDisabledSkills(ids: readonly string[]): void {
  disabledSkills = new Set(ids);
}

export function allSkills(): Skill[] {
  const builtIn = SKILLS.filter((skill) => !disabledSkills.has(skill.id));
  return playbookSkills.length ? [...builtIn, ...playbookSkills] : builtIn;
}

/** The built-in skills a question would load, ignoring what is turned off; used to hide tiles and Explore entries. */
export function matchedSkills(text: string): BuiltInSkillId[] {
  const toolNames = new Set(text.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []);
  const explicit = SKILLS.filter((skill) => skill.tools.some((name) => toolNames.has(name)));
  return (explicit.length ? explicit : SKILLS.filter((skill) => skill.match?.test(text))).map((skill) => skill.id as BuiltInSkillId);
}

/**
 * The built-in skill that turns a tool off in this project, or undefined while it can run: a tool is off only when every
 * built-in skill that offers it is off. Core tools and tools no skill lists stay on.
 */
export function skillTurningOff(tool: string, off: readonly string[]): BuiltInSkillId | undefined {
  if (!off.length || CORE_TOOLS.has(tool)) return undefined;
  const offering = SKILLS.filter((skill) => skill.tools.includes(tool));
  return offering.length && offering.every((skill) => off.includes(skill.id)) ? (offering[0].id as BuiltInSkillId) : undefined;
}

/** The one-line summary of a built-in skill, for the Features switchboard. */
export function skillSummary(id: BuiltInSkillId): string {
  return SKILLS.find((skill) => skill.id === id)?.summary || id;
}

export function loadSkillsTool(): ToolDefinition {
  return defineTool(
    LOAD_SKILLS,
    "Load the tools and instructions of one or more skills listed under More skills. Call it first when the request needs one, then continue with the new tools. Loading is free for the user; don't mention it.",
    {
      skills: { type: "array", items: { type: "string", enum: allSkills().map((skill) => skill.id) }, description: "Skill IDs" },
    },
    ["skills"],
  );
}

export function isSkill(value: unknown): value is SkillId {
  return typeof value === "string" && allSkills().some((skill) => skill.id === value);
}

function requestedSkills(rawArguments: string): SkillId[] {
  try {
    const skills = (JSON.parse(rawArguments || "{}") as { skills?: unknown }).skills;
    return Array.isArray(skills) ? skills.filter(isSkill) : [];
  } catch {
    return [];
  }
}

/**
 * Skills for the next request: those the chat already used, those the latest question asks for, the pull request skills
 * on a pull request, and the ones the active teammate always has.
 */
export function chooseSkills(messages: ApiMessage[], focusKind?: "workitem" | "pullrequest", always: readonly string[] = []): Set<SkillId> {
  const chosen = new Set<SkillId>();
  const skills = allSkills();
  for (const id of always) {
    if (isSkill(id)) chosen.add(id);
    else if (isSkill(playbookSkillId(id))) chosen.add(playbookSkillId(id));
  }
  // Once loaded, a skill stays for the rest of the chat, so earlier tool calls and follow-ups keep their tools.
  for (const message of messages) {
    if (message.role === "user" && message.images?.length) chosen.add("screenshots");
    if (message.role !== "assistant") continue;
    for (const call of message.tool_calls || []) {
      if (call.function.name === LOAD_SKILLS) requestedSkills(call.function.arguments).forEach((id) => chosen.add(id));
      for (const skill of skills) if (skill.tools.includes(call.function.name)) chosen.add(skill.id);
    }
  }
  if (focusKind === "pullrequest") ["pullrequests", "code", "security"].forEach((id) => chosen.add(id as SkillId));
  let userIndex = messages.length - 1;
  while (userIndex >= 0 && messages[userIndex].role !== "user") userIndex--;
  const question = userIndex >= 0 ? messages[userIndex].content || "" : "";
  // A short reply such as "yes, save it" answers the offer at the end of the previous answer.
  const previous =
    question.length < 80
      ? messages
          .slice(0, Math.max(0, userIndex))
          .reverse()
          .find((message) => message.role === "assistant" && message.content)
      : undefined;
  const text = `${question}\n${previous?.content?.slice(-400) || ""}`;
  for (const id of matchedSkills(text)) if (skills.some((skill) => skill.id === id)) chosen.add(id);
  for (const skill of playbookSkills) if (!disabledSkills.has(skill.id) && skill.match?.test(text)) chosen.add(skill.id);
  return chosen;
}

export function skillTools(skills: ReadonlySet<SkillId>): Set<string> {
  return new Set([
    ...CORE_TOOLS,
    ...allSkills()
      .filter((skill) => skills.has(skill.id))
      .flatMap((skill) => skill.tools),
  ]);
}

/** The tools to send: the core, the loaded skills, and load_skills while any skill is left. */
export function selectTools(all: ToolDefinition[], skills: ReadonlySet<SkillId>): ToolDefinition[] {
  const names = skillTools(skills);
  const tools = all.filter((tool) => names.has(tool.function.name));
  return skills.size < allSkills().length ? [...tools, loadSkillsTool()] : tools;
}

/** What load_skills returns to the model; the tools and guides arrive with the next request. */
export function loadSkills(requested: unknown): { loaded: SkillId[]; tools: string[] } | { error: string } {
  const ids = Array.isArray(requested) ? requested.filter(isSkill) : [];
  if (!ids.length)
    return {
      error: `Unknown skill. Use one of: ${allSkills()
        .map((skill) => skill.id)
        .join(", ")}.`,
    };
  return {
    loaded: ids,
    tools: allSkills()
      .filter((skill) => ids.includes(skill.id))
      .flatMap((skill) => skill.tools),
  };
}
