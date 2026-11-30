import * as React from "react";
import { IconChevron } from "../../chat/icons";
import { LANGUAGES, t } from "../../i18n";
import type { Lens } from "../health/lenses";
import { FeatureSettings, featureOn } from "../switchboard/features";
import type { LevelKind } from "../../lib/backlogLevels";
import {
  actionsForLevel,
  CONVERT_FORMATS,
  DIAGRAM_OPTIONS,
  STUDIO_ACTIONS,
  STUDIO_GROUP_LABELS,
  STUDIO_GROUPS,
  StudioAction,
  StudioOption,
  studioPrompt,
} from "./actions";

/** Below this height (CSS pixels) the tiles start folded until the person opens them. */
const SHORT_TAB = 620;

/** Tiles above the message box of a work item: one click runs an action on the item and opens its result. */
export function StudioPanel({
  workItemId,
  lenses,
  disabled,
  onRun,
  features,
  level,
  childTypes = [],
}: {
  workItemId: number;
  lenses: Lens[];
  disabled: boolean;
  onRun: (prompt: string, title: string, actionId: string) => void;
  features?: FeatureSettings;
  /** The item's backlog level; tiles that don't fit it are hidden. Unknown shows every tile. */
  level?: LevelKind;
  /** Work item types on the level below the item, for Break down; the first is the default. */
  childTypes?: string[];
}): React.JSX.Element {
  const [open, setOpen] = React.useState(() => {
    try {
      const saved = localStorage.getItem("strideai:studio:open");
      if (saved !== null) return saved !== "0";
    } catch {
      // Storage may be blocked; fall back to the size of the tab.
    }
    // A short work item tab starts with the tiles folded, so the chat and the message box keep their room.
    return typeof window === "undefined" || window.innerHeight >= SHORT_TAB;
  });
  const [choices, setChoices] = React.useState<Record<string, string>>({});
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem("strideai:studio:open", open ? "0" : "1");
    } catch {
      // Storage may be blocked; the panel still toggles for this page.
    }
  };
  const optionsFor = (action: StudioAction): StudioOption[] => {
    switch (action.options) {
      case "lens":
        return lenses.map((lens) => ({ value: lens.id, label: lens.name }));
      case "format":
        return CONVERT_FORMATS;
      case "diagram":
        return DIAGRAM_OPTIONS;
      case "language":
        return LANGUAGES.map((language) => ({ value: language.englishName, label: language.name }));
      case "children":
        return childTypes.map((type) => ({ value: type, label: type }));
      default:
        return [];
    }
  };
  const run = (action: StudioAction) => {
    const options = optionsFor(action);
    const chosen = options.find((option) => option.value === choices[action.id]) || options[0];
    const title = `${t(action.label)}${chosen ? ` · ${chosen.label}` : ""} · #${workItemId}`;
    const prompt = studioPrompt(t(action.prompt), workItemId, chosen?.value);
    onRun(action.optionSuffix && chosen ? `${prompt} ${t(action.optionSuffix, { type: chosen.value })}` : prompt, title, action.id);
  };
  const shown = actionsForLevel(
    STUDIO_ACTIONS.filter((action) => featureOn(features, action.skill)),
    level,
  );
  const tile = (action: StudioAction) => {
    const options = optionsFor(action);
    return (
      <div className="studio-tile" key={action.id}>
        <button type="button" className="studio-run" disabled={disabled} onClick={() => run(action)}>
          <strong>{t(action.label)}</strong>
          <small>{t(action.description)}</small>
        </button>
        {options.length > 0 && (
          <select
            className="studio-option"
            aria-label={`${t(action.label)}: ${t("studioOption")}`}
            value={choices[action.id] || options[0].value}
            disabled={disabled}
            onChange={(event) => setChoices({ ...choices, [action.id]: event.target.value })}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </div>
    );
  };
  return (
    <section className={`studio ${open ? "open" : ""}`} aria-label={t("studioTitle")}>
      <button type="button" className="studio-head" aria-expanded={open} onClick={toggle}>
        <strong>{t("studioTitle")}</strong>
        <span className="hint">{t("studioHint")}</span>
        <span className="spacer" />
        <IconChevron size={14} />
      </button>
      {open && (
        <div className="studio-grid">
          {STUDIO_GROUPS.map((group) => {
            const actions = shown.filter((action) => action.group === group);
            return actions.length
              ? [
                  <h3 className="studio-group" key={`group-${group}`}>
                    {t(STUDIO_GROUP_LABELS[group])}
                  </h3>,
                  ...actions.map(tile),
                ]
              : [];
          })}
        </div>
      )}
    </section>
  );
}
