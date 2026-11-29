import * as React from "react";
import { IconPlus, IconTrash } from "../chat/icons";
import { loadUsage, monthKey, promptUsage } from "../features/usage/usage";
import { getLanguage, t } from "../i18n";
import { AdoProject } from "../platform/ado";
import { newPromptId, TeamPrompt } from "./settingsStore";

interface PromptsCardProps {
  project: AdoProject;
  prompts: TeamPrompt[];
  onChange: (prompts: TeamPrompt[]) => void;
}

/** The team prompt library: prompts with categories, pinning, and how often each was used this month. */
export function PromptsCard({ project, prompts, onChange }: PromptsCardProps): React.JSX.Element {
  const [uses, setUses] = React.useState<Record<string, { uses: number; people: number }>>();
  React.useEffect(() => {
    let active = true;
    void loadUsage(project.id, monthKey()).then((docs) => {
      if (active) setUses(promptUsage(docs));
    });
    return () => {
      active = false;
    };
  }, [project.id]);
  const categories = [...new Set(prompts.map((prompt) => (prompt.category || "").trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, getLanguage()),
  );
  const change = (index: number, patch: Partial<TeamPrompt>) =>
    onChange(prompts.map((item, position) => (position === index ? { ...item, ...patch } : item)));
  const usedText = (id: string) => {
    if (!uses) return "";
    const used = uses[id];
    if (!used) return t("promptUnused");
    if (used.uses === 1) return t("promptUsedOnce");
    return t(used.people === 1 ? "promptUsesOne" : "promptUses", { count: used.uses, people: used.people });
  };
  return (
    <section className="card">
      <h2>{t("teamPromptsTitle")}</h2>
      <p className="hint">{t("teamPromptsHint")}</p>
      <datalist id="prompt-categories">
        {categories.map((category) => (
          <option key={category} value={category} />
        ))}
      </datalist>
      {prompts.map((prompt, index) => (
        <div className="type-prompt team-prompt" key={prompt.id}>
          <div className="type-prompt-head">
            <input
              className="input"
              value={prompt.title}
              placeholder={t("teamPromptTitle")}
              aria-label={t("teamPromptTitle")}
              onChange={(event) => change(index, { title: event.target.value })}
            />
            <input
              className="input category-input"
              list="prompt-categories"
              maxLength={40}
              value={prompt.category || ""}
              placeholder={t("promptCategory")}
              aria-label={t("promptCategory")}
              onChange={(event) => change(index, { category: event.target.value })}
            />
            <button
              type="button"
              className="icon-button"
              aria-label={t("removeTeamPrompt", { title: prompt.title })}
              onClick={() => onChange(prompts.filter((_, position) => position !== index))}
            >
              <IconTrash size={16} />
            </button>
          </div>
          <textarea
            className="textarea"
            rows={3}
            value={prompt.prompt}
            placeholder={t("teamPromptPlaceholder")}
            aria-label={t("teamPromptText")}
            onChange={(event) => change(index, { prompt: event.target.value })}
          />
          <div className="team-prompt-foot">
            <label className="check inline">
              <input
                type="checkbox"
                checked={!!prompt.pinned}
                onChange={(event) => change(index, { pinned: event.target.checked || undefined })}
              />
              <span>{t("promptPin")}</span>
            </label>
            <span className="hint prompt-uses">{usedText(prompt.id)}</span>
          </div>
        </div>
      ))}
      <button type="button" className="link-button" onClick={() => onChange([...prompts, { id: newPromptId(), title: "", prompt: "" }])}>
        <IconPlus size={14} />
        {t("addTeamPrompt")}
      </button>
    </section>
  );
}
