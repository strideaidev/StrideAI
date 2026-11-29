import * as React from "react";
import { t } from "../i18n";
import { ACTION_LABELS } from "../features/usage/usageInsights";
import { ACTION_KINDS, ActionMode, SafetySettings, SecretSettings } from "./settingsStore";
import { AdoProject } from "../platform/ado";
import { IconPlus, IconTrash } from "../chat/icons";
import { loadUsage, monthKey, secretTotals } from "../features/usage/usage";
import { BUILT_IN_RULES, CustomSecretRule, customRules, MAX_CUSTOM_RULES, patternProblem, redactText } from "../assistant/redact";

const MODE_LABELS = { on: "safetyModeOn", managers: "safetyModeManagers", off: "safetyModeOff" } as const;

export function SafetyTab({
  project,
  safety,
  onChange,
}: {
  project: AdoProject;
  safety: SafetySettings;
  onChange: (safety: SafetySettings) => void;
}): React.JSX.Element {
  const setMode = (kind: (typeof ACTION_KINDS)[number], mode: ActionMode) => {
    const modes = { ...safety.modes };
    if (mode === "on") delete modes[kind];
    else modes[kind] = mode;
    onChange({ ...safety, modes });
  };
  return (
    <>
      <section className="card">
        <h2>{t("safetyTitle")}</h2>
        <p className="hint">{t("safetyHint")}</p>
        <table className="usage-table safety-table">
          <thead>
            <tr>
              <th>{t("safetyKind")}</th>
              <th>{t("safetyWho")}</th>
            </tr>
          </thead>
          <tbody>
            {ACTION_KINDS.map((kind) => (
              <tr key={kind}>
                <td>{t(ACTION_LABELS[kind])}</td>
                <td>
                  <select
                    className="input"
                    aria-label={`${t(ACTION_LABELS[kind])}: ${t("safetyWho")}`}
                    value={safety.modes[kind] || "on"}
                    onChange={(event) => setMode(kind, event.target.value as ActionMode)}
                  >
                    {(Object.keys(MODE_LABELS) as ActionMode[]).map((mode) => (
                      <option key={mode} value={mode}>
                        {t(MODE_LABELS[mode])}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <label className="check">
          <input
            type="checkbox"
            checked={safety.confirmHighRisk}
            onChange={(event) => onChange({ ...safety, confirmHighRisk: event.target.checked })}
          />
          <span>
            <strong>{t("safetyConfirm")}</strong>
            <small>{t("safetyConfirmHint")}</small>
          </span>
        </label>
        <div className="field">
          <label htmlFor="safety-max">{t("safetyMaxPerHour")}</label>
          <input
            id="safety-max"
            className="input price-input"
            type="number"
            min={0}
            max={500}
            value={safety.maxPerHour}
            onChange={(event) =>
              onChange({ ...safety, maxPerHour: Math.max(0, Math.min(500, Math.round(Number(event.target.value) || 0))) })
            }
          />
          <small className="hint">{t("safetyMaxHint")}</small>
        </div>
      </section>
      <SecretsSection project={project} secrets={safety.secrets} onChange={(secrets) => onChange({ ...safety, secrets })} />
    </>
  );
}

function SecretsSection({
  project,
  secrets,
  onChange,
}: {
  project: AdoProject;
  secrets: SecretSettings;
  onChange: (secrets: SecretSettings) => void;
}): React.JSX.Element {
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [sample, setSample] = React.useState("");
  React.useEffect(() => {
    let active = true;
    loadUsage(project.id, monthKey())
      .then((docs) => {
        if (active) setCounts(secretTotals(docs));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [project.id]);
  const rules = [...BUILT_IN_RULES, ...customRules(secrets.custom)];
  const preview = sample ? redactText(sample, rules) : undefined;
  const hidden = preview ? Object.values(preview.counts).reduce((sum, count) => sum + count, 0) : 0;
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const setRule = (id: string, patch: Partial<CustomSecretRule>) =>
    onChange({ ...secrets, custom: secrets.custom.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)) });
  return (
    <section className="card">
      <h2>{t("secretsTitle")}</h2>
      <p className="hint">{t("secretsHint")}</p>
      <label className="check">
        <input type="checkbox" checked={secrets.enabled} onChange={(event) => onChange({ ...secrets, enabled: event.target.checked })} />
        <span>
          <strong>{t("secretsEnabled")}</strong>
          <small>{t("secretsThisMonth", { count: total })}</small>
        </span>
      </label>
      {secrets.enabled && (
        <>
          <div className="field">
            <label htmlFor="secrets-typed">{t("secretsTyped")}</label>
            <select
              id="secrets-typed"
              className="input"
              value={secrets.typed}
              onChange={(event) => onChange({ ...secrets, typed: event.target.value === "block" ? "block" : "mask" })}
            >
              <option value="mask">{t("secretsTypedMaskOption")}</option>
              <option value="block">{t("secretsTypedBlockOption")}</option>
            </select>
          </div>

          <h3 className="subheading">{t("secretsBuiltIn")}</h3>
          <ul className="secret-rules">
            {BUILT_IN_RULES.map((rule) => (
              <li key={rule.id}>
                <span>{rule.label}</span>
                {counts[rule.id] ? <em>{counts[rule.id]}</em> : null}
              </li>
            ))}
          </ul>

          <h3 className="subheading">{t("secretsCustom")}</h3>
          <p className="hint">{t("secretsCustomHint")}</p>
          {secrets.custom.length > 0 && (
            <table className="usage-table secret-custom">
              <thead>
                <tr>
                  <th>{t("secretsRuleName")}</th>
                  <th>{t("secretsRulePattern")}</th>
                  <th>{t("secretsRuleCase")}</th>
                  <th>{t("secretsRuleCount")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {secrets.custom.map((rule) => {
                  const problem = rule.pattern ? patternProblem(rule.pattern, rule.caseSensitive) : undefined;
                  return (
                    <tr key={rule.id}>
                      <td>
                        <input
                          className="input"
                          value={rule.name}
                          maxLength={60}
                          aria-label={t("secretsRuleName")}
                          onChange={(event) => setRule(rule.id, { name: event.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          className={`input mono ${problem ? "invalid" : ""}`}
                          value={rule.pattern}
                          maxLength={300}
                          spellCheck={false}
                          aria-label={t("secretsRulePattern")}
                          aria-invalid={!!problem}
                          onChange={(event) => setRule(rule.id, { pattern: event.target.value })}
                        />
                        {problem && <small className="field-error">{problem}</small>}
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={!!rule.caseSensitive}
                          aria-label={t("secretsRuleCase")}
                          onChange={(event) => setRule(rule.id, { caseSensitive: event.target.checked || undefined })}
                        />
                      </td>
                      <td>{counts[`custom:${rule.id}`] || 0}</td>
                      <td>
                        <button
                          type="button"
                          className="icon-button small"
                          aria-label={t("secretsRemoveRule", { name: rule.name || rule.pattern })}
                          onClick={() => onChange({ ...secrets, custom: secrets.custom.filter((item) => item.id !== rule.id) })}
                        >
                          <IconTrash size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {secrets.custom.length < MAX_CUSTOM_RULES && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                onChange({
                  ...secrets,
                  custom: [...secrets.custom, { id: Math.random().toString(36).slice(2, 10), name: "", pattern: "" }],
                })
              }
            >
              <IconPlus size={14} />
              {t("secretsAddRule")}
            </button>
          )}

          <div className="field secret-try">
            <label htmlFor="secrets-try">{t("secretsTry")}</label>
            <textarea
              id="secrets-try"
              className="textarea mono"
              rows={3}
              value={sample}
              onChange={(event) => setSample(event.target.value)}
            />
            {preview && (
              <pre className="secret-preview">
                <small>{t("secretsTryResult", { count: hidden })}</small>
                {"\n"}
                {preview.text}
              </pre>
            )}
          </div>
        </>
      )}
    </section>
  );
}
