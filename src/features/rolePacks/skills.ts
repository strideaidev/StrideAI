import type { Skill } from "../../assistant/skills";

export const ROLE_SKILLS: Skill[] = [
  {
    id: "qa-quality",
    summary: "visual test-pool coverage, proposed-case review queue, feature sign-off",
    tools: ["get_test_pool", "review_test_cases", "sign_off_feature"],
    guide: [
      "- Use get_test_pool for coverage and the needs-review queue. A linked case is not proof of passing execution. Review and sign-off always require approval; never bypass the proposed write tools. Show the visual card and explain only the important gaps.",
    ],
    match:
      /test pool|coverage grid|review queue|sign.?off|quality page|test havuzu|testabdeckung|couverture des tests|cobertura de pruebas/i,
  },
  {
    id: "qa-insights",
    summary: "failure clusters, evidence-based bug triage, regression selection, exploratory charters",
    tools: ["get_quality_insights", "triage_bugs", "pick_regression", "create_exploratory_charter"],
    guide: [
      "- These tools analyze existing results and propose work; they never execute tests or generate test code. Call the relevant tool, show its visual evidence and distinguish likely causes from confirmed facts. Save charters and suites only through approved existing write tools.",
    ],
    match:
      /quality insights|failure cluster|triage bugs|bug triage|pick regression|regression (suite|selection)|exploratory|keşif testi|explorativ|exploratoire/i,
  },
  {
    id: "product-owner",
    summary: "visual release readiness, acceptance evidence, outcome hypotheses/KPIs and demo digest",
    tools: ["get_release_readiness", "review_acceptance", "get_feature_outcomes", "get_demo_digest"],
    guide: [
      "- Use release readiness for scope/done/test/sign-off/risk evidence. Missing criteria, PR or test evidence is unknown, not accepted. review_acceptance only proposes a state change when every criterion has sufficient evidence; the user must approve it. Outcome fields are optional.",
    ],
    match:
      /release readiness|review acceptance|acceptance review|outcome tracking|hypothesis|since last demo|yayın hazırl|abnahme|préparation.*livraison|preparación.*versión/i,
  },
  {
    id: "scrum-master",
    summary: "visual sprint risk radar, impediments, retrospective facts and stand-up brief",
    tools: ["get_sprint_risks", "get_impediments", "get_retro_facts", "get_standup_brief"],
    guide: [
      "- Show the radar's observable rules and sources. Capacity and effort must use compatible units. Nudge comments and impediment changes are proposals, never automatic writes. Retrospectives use team facts, never blame or inferred personal productivity.",
    ],
    match: /sprint risk|risk radar|impediment log|retro facts|stand.?up brief|sprint riskleri|hindernis|risques.*sprint|riesgos.*sprint/i,
  },
  {
    id: "manager",
    summary: "portfolio delivery outlook, DORA-style measures, quality trends, ageing and leadership digest",
    tools: ["get_delivery_outlook", "get_engineering_metrics", "get_quality_trend", "get_ageing_report", "get_leadership_digest"],
    guide: [
      "- Show the visual report with its formulas, windows and query basis. Engineering measures require an explicitly selected deployment pipeline; arbitrary CI success is not a production deployment. Forecast ranges are observed-pace scenarios, not invented confidence probabilities. Missing history remains unknown.",
    ],
    match:
      /delivery outlook|DORA|engineering measures|quality trend|ageing report|aging report|leadership digest|portfolio outlook|teslimat görünümü|führungsbericht|tendance qualité/i,
  },
  {
    id: "rte",
    summary: "cross-team dependency heatmap, PI readiness and system demo digest",
    tools: ["get_pi_readiness", "get_dependency_heatmap", "get_system_demo_digest"],
    guide: [
      "- Reuse the project's SAFe mapping. Default PI readiness to next PI; dependencies and demos to current PI. A dependency heatmap cell counts at-risk links, not people. Unmapped owners, estimates, PI fields and unscored business value are explicit gaps, never zeros or a green verdict.",
    ],
    match: /PI readiness|dependency heatmap|system demo|PI hazırl|abhängigkeits.*heatmap|préparation.*PI/i,
  },
  {
    id: "pipeline-quality",
    summary: "read-only steward quality digest, flaky/regression/review reminders and gate evidence",
    tools: ["get_quality_digest"],
    guide: [
      "- Show the quality digest and its sample completeness. It analyzes results; it never runs tests. Incomplete evidence must not pass a quality gate. Link the steward artifact and proposed next actions.",
    ],
    match: /quality digest|quality gate|pipeline parity|review.queue reminder|kalite özeti|qualitätsbericht|synthèse qualité/i,
  },
];
