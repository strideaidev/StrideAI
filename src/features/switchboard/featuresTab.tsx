import * as React from "react";
import { BuiltInSkillId, SKILL_IDS, skillSummary } from "../../assistant/skills";
import { MessageKey, t } from "../../i18n";
import { FeatureSettings } from "./features";
import { st } from "../quickSums/text";
import { tt } from "../taskTemplates/text";
import { gt } from "../sprintGoals/text";
import { ct } from "../checklists/text";
import { rt } from "../related/text";
import { dt } from "../dashboards/text";
import { at } from "../alerts/text";
import { tg } from "../tagCleanup/text";
import { pc } from "../printCards/text";

/** 0:00 to 24:00, the choices for the start and end of the working day. */
const HOURS = Array.from({ length: 25 }, (_, hour) => hour);

const SKILL_LABEL: Record<BuiltInSkillId, MessageKey> = {
  sprints: "featSprints",
  estimation: "featEstimation",
  safe: "featSafe",
  backlog: "featBacklog",
  charts: "featCharts",
  documents: "featDocuments",
  queries: "featQueries",
  tests: "featTests",
  pullrequests: "featPullRequests",
  code: "featCode",
  pipelines: "featPipelines",
  wiki: "featWiki",
  security: "featSecurity",
  screenshots: "featScreenshots",
  intake: "featIntake",
  visualize: "featVisualize",
  bulk: "featBulk",
  discovery: "featDiscovery",
  "qa-quality": "rolesQuality",
  "qa-insights": "rolesQualityInsights",
  "product-owner": "rolesPo",
  "scrum-master": "rolesSm",
  manager: "rolesManager",
  rte: "rolesRte",
  "pipeline-quality": "rolesPipeline",
};

/** Settings → Features: one switch per area, plus the two panels outside the chat. */
export function FeaturesTab({
  features,
  onChange,
}: {
  features: FeatureSettings;
  onChange: (features: FeatureSettings) => void;
}): React.JSX.Element {
  const off = new Set<string>(features.off);
  const toggle = (id: BuiltInSkillId, on: boolean) =>
    onChange({ ...features, off: on ? features.off.filter((item) => item !== id) : [...features.off, id] });
  return (
    <>
      <section className="card">
        <h2>{t("featuresTitle")}</h2>
        <p className="hint">{t("featuresHint")}</p>
        <ul className="lens-list">
          {SKILL_IDS.map((id) => (
            <li key={id} className="lens-row">
              <label className="check">
                <input type="checkbox" checked={!off.has(id)} onChange={(event) => toggle(id, event.target.checked)} />
                <span>
                  <strong>
                    {t(SKILL_LABEL[id])} <code>{id}</code>
                  </strong>
                  <small>{skillSummary(id)}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {features.off.length > 0 && <p className="hint">{t("featuresOffCount", { count: features.off.length })}</p>}
      </section>
      <section className="card">
        <h2>{t("featuresPanelsTitle")}</h2>
        <p className="hint">{t("featuresPanelsHint")}</p>
        <label className="check">
          <input
            type="checkbox"
            checked={features.workbench}
            onChange={(event) => onChange({ ...features, workbench: event.target.checked })}
          />
          <span>
            <strong>{t("workbenchTitle")}</strong>
            <small>{t("workbenchHint")}</small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={features.studio} onChange={(event) => onChange({ ...features, studio: event.target.checked })} />
          <span>
            <strong>{t("studioTitle")}</strong>
            <small>{t("studioHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.detailsBox}
            onChange={(event) => onChange({ ...features, detailsBox: event.target.checked })}
          />
          <span>
            <strong>{t("detailsBoxTitle")}</strong>
            <small>{t("detailsBoxHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.testTracker}
            onChange={(event) => onChange({ ...features, testTracker: event.target.checked })}
          />
          <span>
            <strong>{t("texFeatureTitle")}</strong>
            <small>{t("texFeatureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.capacity}
            onChange={(event) => onChange({ ...features, capacity: event.target.checked })}
          />
          <span>
            <strong>{t("capacityFeatureTitle")}</strong>
            <small>{t("capacityFeatureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.realTime}
            onChange={(event) => onChange({ ...features, realTime: event.target.checked })}
          />
          <span>
            <strong>{t("realTimeFeatureTitle")}</strong>
            <small>{t("realTimeFeatureHint")}</small>
          </span>
        </label>
        {features.realTime && (
          <div className="feature-hours">
            <span>{t("realTimeHours")}</span>
            <select
              className="input"
              aria-label={t("realTimeHoursStart")}
              value={features.workStart}
              onChange={(event) => onChange({ ...features, workStart: Number(event.target.value) })}
            >
              {HOURS.filter((hour) => hour < features.workEnd).map((hour) => (
                <option key={hour} value={hour}>{`${String(hour).padStart(2, "0")}:00`}</option>
              ))}
            </select>
            <span aria-hidden="true">–</span>
            <select
              className="input"
              aria-label={t("realTimeHoursEnd")}
              value={features.workEnd}
              onChange={(event) => onChange({ ...features, workEnd: Number(event.target.value) })}
            >
              {HOURS.filter((hour) => hour > features.workStart).map((hour) => (
                <option key={hour} value={hour}>{`${String(hour).padStart(2, "0")}:00`}</option>
              ))}
            </select>
            <small className="hint">{t("realTimeHoursHint")}</small>
          </div>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={features.maturity}
            onChange={(event) => onChange({ ...features, maturity: event.target.checked })}
          />
          <span>
            <strong>{t("maturityFeatureTitle")}</strong>
            <small>{t("maturityFeatureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.deliveryTrack}
            onChange={(event) => onChange({ ...features, deliveryTrack: event.target.checked })}
          />
          <span>
            <strong>{t("deliveryTrackFeatureTitle")}</strong>
            <small>{t("deliveryTrackFeatureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.quickSums}
            onChange={(event) => onChange({ ...features, quickSums: event.target.checked })}
          />
          <span>
            <strong>{st("featureTitle")}</strong>
            <small>{st("featureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.taskTemplates}
            onChange={(event) => onChange({ ...features, taskTemplates: event.target.checked })}
          />
          <span>
            <strong>{tt("featureTitle")}</strong>
            <small>{tt("featureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.sprintGoals}
            onChange={(event) => onChange({ ...features, sprintGoals: event.target.checked })}
          />
          <span>
            <strong>{gt("featureTitle")}</strong>
            <small>{gt("featureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.checklists}
            onChange={(event) => onChange({ ...features, checklists: event.target.checked })}
          />
          <span>
            <strong>{ct("featureTitle")}</strong>
            <small>{ct("featureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.related}
            onChange={(event) => onChange({ ...features, related: event.target.checked })}
          />
          <span>
            <strong>{rt("featureTitle")}</strong>
            <small>{rt("featureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.dashboards}
            onChange={(event) => onChange({ ...features, dashboards: event.target.checked })}
          />
          <span>
            <strong>{dt("featureTitle")}</strong>
            <small>{dt("featureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={features.alerts} onChange={(event) => onChange({ ...features, alerts: event.target.checked })} />
          <span>
            <strong>{at("featureTitle")}</strong>
            <small>{at("featureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.tagCleanup}
            onChange={(event) => onChange({ ...features, tagCleanup: event.target.checked })}
          />
          <span>
            <strong>{tg("featureTitle")}</strong>
            <small>{tg("featureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={features.printCards}
            onChange={(event) => onChange({ ...features, printCards: event.target.checked })}
          />
          <span>
            <strong>{pc("featureTitle")}</strong>
            <small>{pc("featureHint")}</small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={features.desk} onChange={(event) => onChange({ ...features, desk: event.target.checked })} />
          <span>
            <strong>{t("deskTitle")}</strong>
            <small>{t("deskHint")}</small>
          </span>
        </label>
      </section>
    </>
  );
}
