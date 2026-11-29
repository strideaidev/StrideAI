import * as React from "react";
import { t } from "../../i18n";
import { IconPlus, IconTrash } from "../../chat/icons";
import { availableLenses, BUILT_IN_LENSES, Criterion, HealthSettings, Lens, MAX_CRITERIA, MAX_LENSES, slug } from "./lenses";

/** Settings → Backlog health: which lenses the project uses and the team's own lenses. */
export function HealthTab({ health, onChange }: { health: HealthSettings; onChange: (health: HealthSettings) => void }): React.JSX.Element {
  const [editing, setEditing] = React.useState<string>();
  const own = new Map(health.lenses.map((lens) => [lens.id, lens]));
  const hidden = new Set(health.hidden);

  const setLens = (lens: Lens) => {
    const lenses = own.has(lens.id) ? health.lenses.map((item) => (item.id === lens.id ? lens : item)) : [...health.lenses, lens];
    onChange({ ...health, lenses });
  };
  const removeLens = (id: string) => {
    onChange({ ...health, lenses: health.lenses.filter((lens) => lens.id !== id) });
    if (editing === id) setEditing(undefined);
  };
  const toggleHidden = (id: string, on: boolean) =>
    onChange({ ...health, hidden: on ? health.hidden.filter((item) => item !== id) : [...hidden, id] });
  const customize = (builtIn: Lens) => {
    setLens({ ...builtIn, builtIn: undefined, criteria: builtIn.criteria.map((criterion) => ({ ...criterion })) });
    setEditing(builtIn.id);
  };
  const addLens = () => {
    let id = "team-lens";
    let n = 2;
    while (own.has(id) || BUILT_IN_LENSES.some((lens) => lens.id === id)) id = `team-lens-${n++}`;
    setLens({
      id,
      name: t("healthNewLens"),
      description: "",
      criteria: [{ id: "first", name: t("healthNewCriterion"), ask: "", weight: 2 }],
    });
    setEditing(id);
  };

  return (
    <>
      <section className="card">
        <h2>{t("healthSettingsTitle")}</h2>
        <p className="hint">{t("healthSettingsHint")}</p>
        <ul className="lens-list">
          {BUILT_IN_LENSES.map((builtIn) => {
            const replaced = own.get(builtIn.id);
            return (
              <li key={builtIn.id} className="lens-row">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!replaced || !hidden.has(builtIn.id)}
                    disabled={!!replaced}
                    onChange={(event) => toggleHidden(builtIn.id, event.target.checked)}
                  />
                  <span>
                    <strong>
                      {builtIn.name} <code>{builtIn.id}</code>
                      {replaced && <em className="lens-tag">{t("healthCustomized")}</em>}
                    </strong>
                    <small>{replaced ? replaced.description || builtIn.description : builtIn.description}</small>
                    <small>{t("healthCriteriaCount", { count: (replaced || builtIn).criteria.length })}</small>
                  </span>
                </label>
                {replaced ? (
                  <span className="lens-actions">
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => setEditing(editing === builtIn.id ? undefined : builtIn.id)}
                    >
                      {editing === builtIn.id ? t("healthDoneEditing") : t("healthEdit")}
                    </button>
                    <button type="button" className="link-button" onClick={() => removeLens(builtIn.id)}>
                      {t("healthRestoreBuiltIn")}
                    </button>
                  </span>
                ) : (
                  <button type="button" className="link-button" onClick={() => customize(builtIn)}>
                    {t("healthCustomize")}
                  </button>
                )}
                {replaced && editing === builtIn.id && <LensEditor lens={replaced} onChange={setLens} />}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card">
        <h2>{t("healthOwnLenses")}</h2>
        <p className="hint">{t("healthOwnLensesHint")}</p>
        <ul className="lens-list">
          {health.lenses
            .filter((lens) => !BUILT_IN_LENSES.some((builtIn) => builtIn.id === lens.id))
            .map((lens) => (
              <li key={lens.id} className="lens-row">
                <div className="lens-head">
                  <strong>
                    {lens.name} <code>{lens.id}</code>
                  </strong>
                  <small>{t("healthCriteriaCount", { count: lens.criteria.length })}</small>
                  <span className="spacer" />
                  <button type="button" className="link-button" onClick={() => setEditing(editing === lens.id ? undefined : lens.id)}>
                    {editing === lens.id ? t("healthDoneEditing") : t("healthEdit")}
                  </button>
                  <button
                    type="button"
                    className="icon-button small"
                    aria-label={t("healthRemoveLens")}
                    title={t("healthRemoveLens")}
                    onClick={() => removeLens(lens.id)}
                  >
                    <IconTrash size={14} />
                  </button>
                </div>
                {editing === lens.id && <LensEditor lens={lens} onChange={setLens} />}
              </li>
            ))}
        </ul>
        <button type="button" className="btn btn-ghost" disabled={health.lenses.length >= MAX_LENSES} onClick={addLens}>
          <IconPlus size={14} />
          {t("healthAddLens")}
        </button>
        <p className="hint">
          {t("healthLensesInUse", {
            names: availableLenses(health)
              .map((lens) => lens.name)
              .join(", "),
          })}
        </p>
      </section>
    </>
  );
}

function LensEditor({ lens, onChange }: { lens: Lens; onChange: (lens: Lens) => void }): React.JSX.Element {
  const setCriterion = (index: number, patch: Partial<Criterion>) =>
    onChange({ ...lens, criteria: lens.criteria.map((criterion, at) => (at === index ? { ...criterion, ...patch } : criterion)) });
  const addCriterion = () => {
    let id = "new";
    let n = 2;
    while (lens.criteria.some((criterion) => criterion.id === id)) id = `new-${n++}`;
    onChange({ ...lens, criteria: [...lens.criteria, { id, name: "", ask: "", weight: 2 }] });
  };
  const renameCriterion = (index: number, name: string) => {
    const base = slug(name) || `criterion-${index + 1}`;
    let id = base;
    let n = 2;
    while (lens.criteria.some((criterion, at) => at !== index && criterion.id === id)) id = `${base}-${n++}`;
    setCriterion(index, { name, id });
  };
  return (
    <div className="lens-editor">
      <div className="field-row">
        <div className="field grow">
          <label htmlFor={`lens-name-${lens.id}`}>{t("healthLensName")}</label>
          <input
            id={`lens-name-${lens.id}`}
            className="input"
            value={lens.name}
            maxLength={60}
            onChange={(event) => onChange({ ...lens, name: event.target.value })}
          />
        </div>
        <div className="field grow">
          <label htmlFor={`lens-desc-${lens.id}`}>{t("healthLensDescription")}</label>
          <input
            id={`lens-desc-${lens.id}`}
            className="input"
            value={lens.description}
            maxLength={300}
            onChange={(event) => onChange({ ...lens, description: event.target.value })}
          />
        </div>
      </div>
      <table className="lens-criteria">
        <thead>
          <tr>
            <th>{t("healthCriterionName")}</th>
            <th>{t("healthCriterionAsk")}</th>
            <th>{t("healthCriterionWeight")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {lens.criteria.map((criterion, index) => (
            <tr key={index}>
              <td>
                <input
                  className="input"
                  aria-label={t("healthCriterionName")}
                  value={criterion.name}
                  maxLength={60}
                  onChange={(event) => renameCriterion(index, event.target.value)}
                />
              </td>
              <td>
                <input
                  className="input"
                  aria-label={t("healthCriterionAsk")}
                  value={criterion.ask}
                  maxLength={300}
                  placeholder={t("healthCriterionAskHint")}
                  onChange={(event) => setCriterion(index, { ask: event.target.value })}
                />
              </td>
              <td>
                <select
                  className="input"
                  aria-label={t("healthCriterionWeight")}
                  value={criterion.weight}
                  onChange={(event) => setCriterion(index, { weight: Number(event.target.value) })}
                >
                  <option value={1}>{t("healthWeightLow")}</option>
                  <option value={2}>{t("healthWeightNormal")}</option>
                  <option value={3}>{t("healthWeightHigh")}</option>
                </select>
              </td>
              <td>
                <button
                  type="button"
                  className="icon-button small"
                  aria-label={t("healthRemoveCriterion")}
                  title={t("healthRemoveCriterion")}
                  disabled={lens.criteria.length <= 1}
                  onClick={() => onChange({ ...lens, criteria: lens.criteria.filter((_, at) => at !== index) })}
                >
                  <IconTrash size={14} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="btn btn-ghost small" disabled={lens.criteria.length >= MAX_CRITERIA} onClick={addCriterion}>
        <IconPlus size={14} />
        {t("healthAddCriterion")}
      </button>
    </div>
  );
}
