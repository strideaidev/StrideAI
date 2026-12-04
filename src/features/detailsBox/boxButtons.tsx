import * as React from "react";
import {
  IconBeaker,
  IconBranch,
  IconChart,
  IconCheck,
  IconChevron,
  IconEdit,
  IconGrid,
  IconPipeline,
  IconPlus,
  IconRetry,
  IconSearch,
  IconSpark,
  IconStar,
  IconUpload,
} from "../../chat/icons";
import { t } from "../../i18n";
import { boxActions, BOX_ACTIONS, moreBoxActions, StudioAction } from "../studio/actions";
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

/** The other actions for the item's level, behind the More button; none until the level has settled. */
export function shownMoreActions(
  features: FeatureSettings | undefined,
  level: keyof typeof BOX_ACTIONS | undefined,
  settled: boolean,
): StudioAction[] {
  return features && settled ? moreBoxActions(level || "unknown", features) : [];
}

/** An icon per box action, so the buttons read at a glance. */
const ACTION_ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  breakdown: IconGrid,
  templates: IconPlus,
  impact: IconBranch,
  health: IconStar,
  quality: IconStar,
  criteria: IconCheck,
  tests: IconBeaker,
  improve: IconEdit,
  estimate: IconChart,
  find: IconSearch,
  codeImpact: IconBranch,
  inspectBug: IconSearch,
  analyze: IconChart,
  catchUp: IconRetry,
  delivery: IconPipeline,
  implement: IconBranch,
  backlogDoc: IconUpload,
};

/**
 * The box's one-click buttons, in the accent color so they stand out among the form's fields in light and dark themes.
 * More opens the other actions that fit the item's level, in place, so the box grows instead of a menu being cut off.
 */
export function BoxButtons({
  actions,
  more = [],
  onOpen,
}: {
  actions: StudioAction[];
  more?: StudioAction[];
  onOpen: (action: StudioAction) => void;
}): React.JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  if (!actions.length && !more.length) return null;
  const button = (action: StudioAction, extra = "") => {
    const Icon = ACTION_ICONS[action.id] || IconSpark;
    return (
      <button
        key={action.id}
        type="button"
        className={`btn box-action${extra}`}
        title={t(action.description)}
        onClick={() => onOpen(action)}
      >
        <Icon size={14} />
        {t(action.label)}
      </button>
    );
  };
  return (
    <>
      <div className="box-actions">
        {actions.map((action) => button(action))}
        {more.length > 0 && (
          <button
            type="button"
            className={`btn box-action box-more${open ? " open" : ""}`}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {t("boxMore")}
            <IconChevron size={12} />
          </button>
        )}
      </div>
      {open && more.length > 0 && (
        <div className="box-actions box-more-list">{more.map((action) => button(action, " box-action-quiet"))}</div>
      )}
    </>
  );
}
