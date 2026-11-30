import * as React from "react";
import { IconBeaker, IconBranch, IconChart, IconCheck, IconEdit, IconGrid, IconSpark, IconStar } from "../../chat/icons";
import { t } from "../../i18n";
import { boxActions, BOX_ACTIONS, StudioAction } from "../studio/actions";
import { FeatureSettings } from "../switchboard/features";

/**
 * The buttons for the item: none until its backlog level has loaded (or failed to), so a first set of buttons doesn't
 * flash and then change into the level's own set; the general set when the level is unknown.
 */
export function shownBoxActions(
  features: FeatureSettings | undefined,
  level: keyof typeof BOX_ACTIONS | undefined,
  settled: boolean,
): StudioAction[] {
  return features && settled ? boxActions(level || "unknown", features) : [];
}

/** An icon per box action, so the buttons read at a glance. */
const ACTION_ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  breakdown: IconGrid,
  impact: IconBranch,
  health: IconStar,
  criteria: IconCheck,
  tests: IconBeaker,
  improve: IconEdit,
  estimate: IconChart,
  find: IconBranch,
  analyze: IconChart,
};

/** The box's one-click buttons, in the accent color so they stand out among the form's fields in light and dark themes. */
export function BoxButtons({
  actions,
  onOpen,
}: {
  actions: StudioAction[];
  onOpen: (action: StudioAction) => void;
}): React.JSX.Element | null {
  if (!actions.length) return null;
  return (
    <div className="box-actions">
      {actions.map((action) => {
        const Icon = ACTION_ICONS[action.id] || IconSpark;
        return (
          <button key={action.id} type="button" className="btn box-action" title={t(action.description)} onClick={() => onOpen(action)}>
            <Icon size={14} />
            {t(action.label)}
          </button>
        );
      })}
    </div>
  );
}
