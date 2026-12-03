// The Task templates card's own words. They load with the cards and with Settings, not with the chat page.
const en = {
  featureTitle: "Task templates",
  featureHint:
    "A Task templates button in the StrideAI box and Studio: saved sets of child items per team and work item type, shown as an outline you edit and create with one approval. An optional AI pass fits the titles and hours to the item.",
  title: "Task templates for {type}",
  none: "No template for {type} yet. Write the child items below, then save them as a template.",
  blank: "Blank",
  wholeProject: "Whole project",
  items: "{count} items",
  fit: "Fit to this item",
  fitHint: "AI rewrites the titles for this item and fills in the hours. Nothing is created until you approve.",
  fitting: "Fitting…",
  fitFailed: "The items could not be fitted: {error}",
  save: "Save as template",
  name: "Template name",
  scope: "Belongs to",
  saveNow: "Save",
  cancel: "Cancel",
  saved: "Saved “{name}”.",
  saveFailed: "The template could not be saved: {error}",
  remove: "Delete template",
  removeAsk: "Delete “{name}” for everyone?",
  removeYes: "Delete",
  removed: "Deleted “{name}”.",
  hours: "Hours",
  activity: "Activity",
  noActivity: "None",
  tokens: "In a saved title, {title} and {id} stand for the item the template is applied to.",
};

export type TemplateTextKey = keyof typeof en;
export default en;
