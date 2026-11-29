import * as React from "react";
import { AdoProject, FieldDefinition, getFieldDefinitions } from "../platform/ado";
import { MessageKey, t } from "../i18n";
import { FIELD_ROLES, FieldMap, FieldRole, fieldsForRole, suggestFields } from "./settingsStore";

const ROLE_LABELS: Record<FieldRole, [MessageKey, MessageKey]> = {
  project: ["fieldRoleProject", "fieldRoleProjectHint"],
  start: ["fieldRoleStart", "fieldRoleStartHint"],
  target: ["fieldRoleTarget", "fieldRoleTargetHint"],
  businessValue: ["fieldRoleBusinessValue", "fieldRoleWsjfHint"],
  timeCriticality: ["fieldRoleTimeCriticality", "fieldRoleWsjfHint"],
  riskReduction: ["fieldRoleRiskReduction", "fieldRoleWsjfHint"],
  jobSize: ["fieldRoleJobSize", "fieldRoleJobSizeHint"],
  actualValue: ["fieldRoleActualValue", "fieldRoleActualValueHint"],
  riskStatus: ["fieldRoleRiskStatus", "fieldRoleRiskStatusHint"],
  probability: ["fieldRoleProbability", "fieldRoleRiskHint"],
  impact: ["fieldRoleImpact", "fieldRoleRiskHint"],
  hypothesis: ["rolesHypothesis", "rolesFieldHint"],
  outcomeKpi: ["rolesKpi", "rolesFieldHint"],
  outcomeEvidence: ["rolesOutcomeEvidence", "rolesFieldHint"],
};

interface FieldMappingProps {
  project: AdoProject;
  fields: FieldMap;
  onChange: (fields: FieldMap) => void;
}

/** Which of the project's fields mean the project, dates, and prioritization values. */
export function FieldMapping({ project, fields, onChange }: FieldMappingProps): React.JSX.Element {
  const [definitions, setDefinitions] = React.useState<FieldDefinition[]>();
  const [suggested, setSuggested] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    getFieldDefinitions(project)
      .then((map) => {
        if (active) setDefinitions([...map.values()]);
      })
      .catch(() => {
        if (active) setDefinitions([]);
      });
    return () => {
      active = false;
    };
  }, [project]);

  const suggest = () => {
    if (!definitions) return;
    onChange({ ...suggestFields(definitions), ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value)) });
    setSuggested(true);
  };
  const nameOf = (reference: string) => definitions?.find((field) => field.referenceName.toLowerCase() === reference.toLowerCase())?.name;

  return (
    <section className="card">
      <h2>{t("fieldsTitle")}</h2>
      <p className="hint">{t("fieldsHint")}</p>
      <button type="button" className="btn" onClick={suggest} disabled={!definitions}>
        {t("fieldsSuggest")}
      </button>
      {suggested && <p className="info-note">{t("fieldsSuggested")}</p>}
      <div className="field-map">
        {FIELD_ROLES.map((role) => {
          const choices = definitions ? fieldsForRole(role, definitions) : [];
          const value = fields[role] || "";
          const known = !value || choices.some((field) => field.referenceName === value);
          return (
            <div className="field" key={role}>
              <label htmlFor={`field-${role}`}>{t(ROLE_LABELS[role][0])}</label>
              <select
                id={`field-${role}`}
                className="input"
                value={value}
                disabled={!definitions}
                onChange={(event) => onChange({ ...fields, [role]: event.target.value || undefined })}
              >
                <option value="">{t("fieldsNone")}</option>
                {!known && <option value={value}>{nameOf(value) || value}</option>}
                {choices.map((field) => (
                  <option key={field.referenceName} value={field.referenceName}>
                    {field.name} ({field.referenceName})
                  </option>
                ))}
              </select>
              <small>{t(ROLE_LABELS[role][1])}</small>
            </div>
          );
        })}
      </div>
    </section>
  );
}
