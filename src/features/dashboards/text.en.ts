// The words of Add to dashboard and the Sprint review dashboard. They load with those panels, not with the chat page.
const en = {
  featureTitle: "Add to dashboard",
  featureHint:
    "An Add to dashboard button on charts and StrideAI pages puts them on a team dashboard, already set up, and Boards builds a Sprint review dashboard in one click. People need the right to edit the team's dashboards.",
  off: "Add to dashboard is turned off for this project. A project administrator can turn it on in StrideAI Settings > Features.",
  team: "Team",
  dashboard: "Dashboard",
  newDashboard: "New dashboard…",
  newName: "Name of the new dashboard",
  size: "Size",
  add: "Add",
  adding: "Adding…",
  cancel: "Cancel",
  close: "Close",
  added: "Added to {dashboard}.",
  open: "Open the dashboard",
  noRights: "You can't edit this team's dashboards. A team administrator can give you that right, or add the widget for you.",
  failed: "It could not be added: {error}",
  loadFailed: "The team's dashboards could not be read: {error}",
  reviewButton: "Sprint review dashboard",
  reviewHint:
    "Builds one dashboard for the team that follows the current sprint, so it is right again every sprint without rebuilding. Tick what to put on it.",
  reviewName: "Sprint review",
  reviewBuild: "Build the dashboard",
  reviewBuilding: "Building…",
  reviewExists: "{team} already has a Sprint review dashboard, so nothing new was made.",
  reviewDone: "Built the Sprint review dashboard for {team} with {count} widgets.",
  reviewOffNote: "Turned off for this project in Settings > Features.",
  widgetGoal: "Sprint goal",
  widgetSprint: "Sprint health",
  widgetBurnup: "Sprint burnup",
  widgetFlow: "Cumulative flow",
  widgetCapacity: "Sprint capacity",
  widgetRealtime: "Real time",
  widgetMaturity: "Maturity",
  widgetNotes: "Notes for the review",
  notesText: "## Sprint review\n\n- Demo order:\n- Feedback from stakeholders:\n- Decisions and follow-ups:\n",
  boardName: "Sprint review · {team}",
};

export type DashboardTextKey = keyof typeof en;
export default en;
