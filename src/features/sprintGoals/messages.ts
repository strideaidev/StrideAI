import en from "./messages.en";

type Text = typeof en;

const cs: Text = {
  toolSprintGoal: "Navrhuje se cíl sprintu z položek sprintu",
  sprintGoalChatTitle: "Návrh cíle sprintu",
  sprintGoalPrompt: "Navrhni cíl sprintu z položek naplánovaných v tomto sprintu.",
};

const de: Text = {
  toolSprintGoal: "Sprint-Ziel wird aus den Elementen des Sprints entworfen",
  sprintGoalChatTitle: "Entwurf des Sprint-Ziels",
  sprintGoalPrompt: "Entwirf ein Sprint-Ziel aus den Elementen, die in diesem Sprint geplant sind.",
};

const es: Text = {
  toolSprintGoal: "Redactando un objetivo del sprint a partir de sus elementos",
  sprintGoalChatTitle: "Borrador del objetivo del sprint",
  sprintGoalPrompt: "Redacta un objetivo del sprint a partir de los elementos planificados en este sprint.",
};

const fr: Text = {
  toolSprintGoal: "Rédaction d'un objectif de sprint à partir des éléments du sprint",
  sprintGoalChatTitle: "Brouillon de l'objectif de sprint",
  sprintGoalPrompt: "Rédige un objectif de sprint à partir des éléments planifiés dans ce sprint.",
};

const it: Text = {
  toolSprintGoal: "Stesura di un obiettivo dello sprint dagli elementi dello sprint",
  sprintGoalChatTitle: "Bozza dell'obiettivo dello sprint",
  sprintGoalPrompt: "Scrivi un obiettivo dello sprint dagli elementi pianificati in questo sprint.",
};

const ja: Text = {
  toolSprintGoal: "スプリントの項目からスプリント ゴールを下書きしています",
  sprintGoalChatTitle: "スプリント ゴールの下書き",
  sprintGoalPrompt: "このスプリントに計画されている項目からスプリント ゴールを下書きしてください。",
};

const ko: Text = {
  toolSprintGoal: "스프린트 항목으로 스프린트 목표 초안을 쓰는 중",
  sprintGoalChatTitle: "스프린트 목표 초안",
  sprintGoalPrompt: "이 스프린트에 계획된 항목으로 스프린트 목표 초안을 써 주세요.",
};

const pl: Text = {
  toolSprintGoal: "Przygotowywanie celu sprintu z elementów sprintu",
  sprintGoalChatTitle: "Szkic celu sprintu",
  sprintGoalPrompt: "Przygotuj cel sprintu na podstawie elementów zaplanowanych w tym sprincie.",
};

const pt: Text = {
  toolSprintGoal: "Redigindo uma meta da sprint a partir dos itens da sprint",
  sprintGoalChatTitle: "Rascunho da meta da sprint",
  sprintGoalPrompt: "Redija uma meta da sprint a partir dos itens planejados nesta sprint.",
};

const ru: Text = {
  toolSprintGoal: "Составляется цель спринта по элементам спринта",
  sprintGoalChatTitle: "Черновик цели спринта",
  sprintGoalPrompt: "Составь цель спринта по элементам, запланированным в этом спринте.",
};

const tr: Text = {
  toolSprintGoal: "Sprint öğelerinden sprint hedefi taslağı hazırlanıyor",
  sprintGoalChatTitle: "Sprint hedefi taslağı",
  sprintGoalPrompt: "Bu sprintte planlanan öğelerden bir sprint hedefi taslağı hazırla.",
};

const zh: Text = {
  toolSprintGoal: "正在根據衝刺的項目草擬衝刺目標",
  sprintGoalChatTitle: "衝刺目標草稿",
  sprintGoalPrompt: "請根據此衝刺中規劃的項目草擬衝刺目標。",
};

export const SPRINT_GOAL_MESSAGES = { en, cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
