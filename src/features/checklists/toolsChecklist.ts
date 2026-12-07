// Checklists, the AI check: reads the item's own text and its checklist lines and asks the model once whether the item
// shows each line. Nothing is ticked and the item is not changed; the card shows the verdicts next to the ticks.
import { getWorkItem, workItemUrl } from "../../platform/ado";
import { htmlToText, requireId, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { CHECK_CHECKLIST, CHECKLIST_TOOLS } from "../oneClick/definitions";
import { AnswerError, askJson, contentLanguageName } from "../oneClick/modelJson";
import { checklistView, checkPrompts, readVerdicts } from "./checklists";
import { loadChecklist } from "./loadChecklist";

/** The fields whose words the check reads, in this order. */
const TEXT_FIELDS: [string, string][] = [
  ["System.Description", "Description"],
  ["Microsoft.VSTS.Common.AcceptanceCriteria", "Acceptance criteria"],
  ["Microsoft.VSTS.TCM.ReproSteps", "Repro steps"],
  ["Microsoft.VSTS.TCM.SystemInfo", "System info"],
];
const VALUE_FIELDS = [
  "System.AssignedTo",
  "System.IterationPath",
  "System.Tags",
  "Microsoft.VSTS.Scheduling.StoryPoints",
  "Microsoft.VSTS.Scheduling.Effort",
  "Microsoft.VSTS.Common.Priority",
];

export const checklistTools: ToolModule = {
  tools: CHECKLIST_TOOLS,
  label(name, args) {
    return name === CHECK_CHECKLIST ? t("toolChecklist", { id: String(args.id ?? "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== CHECK_CHECKLIST) return undefined;
    const id = requireId(args.id);
    const [item, loaded] = await Promise.all([getWorkItem(ctx.project, id), loadChecklist(ctx.project, id)]);
    const groups = checklistView(loaded.applicable, loaded.item);
    if (!groups.some((group) => group.total))
      return { error: `#${id} has no checklist lines yet. Add lines or a Definition of Done template in the StrideAI box first.` };
    const fields = item.fields;
    const value = (field: string) => {
      const raw = fields[field];
      const shown = raw && typeof raw === "object" ? (raw as { displayName?: string }).displayName : raw;
      return shown === undefined || shown === null || shown === "" ? "" : String(shown);
    };
    const words = [
      ...TEXT_FIELDS.map(([field, label]) => [label, htmlToText(fields[field], 3000)] as const).filter(([, text]) => !!text),
      ...VALUE_FIELDS.map((field) => [field.split(".").pop() || field, value(field)] as const).filter(([, text]) => !!text),
      [
        "Links",
        String(
          (item.relations || [])
            .map((relation) => relation.attributes?.name || relation.rel)
            .filter(Boolean)
            .join(", "),
        ),
      ] as const,
    ]
      .filter(([, text]) => !!text)
      .map(([label, text]) => `${label}: ${text}`)
      .join("\n\n");
    const title = String(fields["System.Title"] || "");
    const prompts = checkPrompts({ id, type: loaded.type, title, state: loaded.state, text: words }, groups, contentLanguageName(ctx));
    const { value: verdicts } = await askJson(ctx, prompts.system, prompts.user, (json) => {
      try {
        return readVerdicts(json, groups);
      } catch (error) {
        throw new AnswerError(error instanceof Error ? error.message : String(error));
      }
    });
    const met = verdicts.filter((verdict) => verdict.verdict === "met").length;
    return {
      item: { id, type: loaded.type, title, state: loaded.state, url: workItemUrl(ctx.project, id) },
      groups,
      verdicts,
      met,
      total: verdicts.length,
      brief: `${met} of ${verdicts.length} checklist lines are met by what #${id} says.`,
      next: "The verdicts are shown as a card next to the ticks. Don't repeat them line by line; say in one or two sentences what is missing before the item is ready or done. Nothing was ticked or changed.",
    };
  },
};
