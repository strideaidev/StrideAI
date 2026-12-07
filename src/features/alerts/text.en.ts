// The words of Notify me: the Alerts tab in Settings and Follow below in the StrideAI box. They load with those, not
// with the chat page.
const en = {
  featureTitle: "Notify me",
  featureHint:
    "Email alerts that Azure DevOps sends when an item in a team moves to a state, a new bug lands in a team's area or a pipeline fails, and Follow below in the StrideAI box. Each person sets up their own in Settings > Alerts.",
  off: "Alerts are turned off for this project. A project administrator can turn them on in StrideAI Settings > Features.",
  intro:
    "Emails Azure DevOps sends you when something you care about happens. Your own changes never send one. They also show in your Azure DevOps notification settings, and keep working there if StrideAI is removed.",
  serverMail: "On Azure DevOps Server, the emails only go out when the server's mail settings are set up.",
  yours: "Your alerts",
  none: "You have no StrideAI alerts yet.",
  newAlert: "New alert",
  when: "When",
  kindState: "An item in a team moves to a state",
  kindBug: "A new bug lands in a team's area",
  kindPipeline: "A pipeline fails",
  team: "Team",
  state: "State",
  statePlaceholder: "For example Blocked, Resolved or Done",
  priority: "Priority",
  anyPriority: "Any priority",
  pipeline: "Pipeline",
  create: "Create alert",
  creating: "Creating…",
  created: "Alert created. Azure DevOps will email you.",
  followed: "Followed item",
  turnOn: "Turn on",
  turnOff: "Turn off",
  paused: "Off",
  remove: "Remove",
  edit: "Edit in Azure DevOps",
  limit: "You have {count} StrideAI alerts, the most allowed. Remove one first.",
  failed: "That didn't work: {error}",
  loadFailed: "Your alerts could not be read: {error}",
  descState: "An item in {team} moves to {state}",
  descBug: "A new bug in {team}",
  descBugPriority: "A new priority {priority} bug in {team}",
  descPipeline: "Pipeline {pipeline} fails",
  descFollow: "Following #{id} {title}",
  followBelow: "Follow this and everything below",
  followBelowHint:
    "Azure DevOps emails you when this item or any item below it changes, as if you pressed Follow on each (up to {count} items).",
  following: "Following…",
  followDone: "Now following {count} more items.",
  followMore: "{count} items further down were left out.",
};

export type AlertTextKey = keyof typeof en;
export default en;
