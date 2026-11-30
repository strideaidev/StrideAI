import * as React from "react";
import { Card, CardActionsContext, Dict, Pill, rows } from "../../chat/cards";
import { IconBeaker, IconComment, IconSearch } from "../../chat/icons";
import { t } from "../../i18n";
import { InlineText } from "../../chat/markdown";
import { CONFIDENCE, PlacesByRepo, RepoScope, Scope, Shown, someNames } from "../improve/cardsFind";
import { INSPECT_BUG } from "../oneClick/definitions";
import { inspectionComment } from "./inspect";

const strings = (value: unknown) => rows<string>(value).filter((entry) => typeof entry === "string" && entry.trim());

function Section({ title, children }: { title: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="analyze-section">
      <strong>{title}</strong>
      {children}
    </div>
  );
}

/** One bug's inspection: likely root cause, where to fix, fix plan, how to verify and what the report lacks. */
export function InspectCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const item = (data.item || {}) as { id?: number; title?: string; url?: string };
  const scope = (data.repositories || {}) as Scope;
  const skipped = strings(scope.skipped);
  const past = strings(scope.past);
  const places = rows<Shown>(data.places);
  const fixPlan = strings(data.fixPlan);
  const verify = strings(data.verify);
  const missing = strings(data.missing);
  const terms = strings(data.terms);
  const level = data.confidence === "high" || data.confidence === "low" ? data.confidence : "medium";
  const confidence = CONFIDENCE[level];
  const [saved, setSaved] = React.useState(false);
  const save = () => {
    if (!actions?.propose || !item.id) return;
    actions.propose("add_work_item_comment", {
      id: item.id,
      text: inspectionComment(
        {
          heading: t("studioInspectBug"),
          cause: t("inspectCause"),
          where: t("inspectWhere"),
          plan: t("inspectPlan"),
          verify: t("inspectVerify"),
          missing: t("inspectMissing"),
        },
        {
          summary: String(data.summary || ""),
          rootCause: String(data.rootCause || ""),
          confidence: level,
          places,
          fixPlan,
          verify,
          missing,
        },
      ),
    });
    setSaved(true);
  };
  return (
    <Card icon={<IconSearch size={16} />} title={t("studioInspectBug")} meta={`#${item.id ?? ""} ${item.title || ""}`} url={item.url}>
      <div className="oneclick-body">
        {data.summary ? (
          <p>
            <InlineText text={String(data.summary)} />
          </p>
        ) : null}
        <Section title={t("inspectCause")}>
          <div className="analyze-head">
            <span>
              <InlineText text={String(data.rootCause)} />
            </span>
            <Pill text={t(confidence.label)} tone={confidence.tone} />
          </div>
        </Section>
        <Section title={t("inspectWhere")}>
          <RepoScope scope={scope} id={item.id} scopeKey={String(data.scopeKey || "")} tool={INSPECT_BUG} />
          {places.length ? <PlacesByRepo places={places} /> : <p className="hint">{t("inspectNoPlaces")}</p>}
        </Section>
        {fixPlan.length > 0 && (
          <Section title={t("inspectPlan")}>
            <ol>
              {fixPlan.map((step, index) => (
                <li key={index}>
                  <InlineText text={step} />
                </li>
              ))}
            </ol>
          </Section>
        )}
        {verify.length > 0 && (
          <Section title={t("inspectVerify")}>
            <ul>
              {verify.map((step, index) => (
                <li key={index}>
                  <InlineText text={step} />
                </li>
              ))}
            </ul>
          </Section>
        )}
        {missing.length > 0 && (
          <Section title={t("inspectMissing")}>
            <ul className="improve-missing">
              {missing.map((step, index) => (
                <li key={index}>
                  <InlineText text={step} />
                </li>
              ))}
            </ul>
          </Section>
        )}
        <p className="hint">
          {t(data.searched === "paths" ? "findSearchedPaths" : "findSearchedCode", { count: Number(data.candidates) || 0 })}
          {terms.length > 0 && ` · ${terms.join(", ")}`}
        </p>
        {past.length > 0 && <p className="hint">{t("codeScopePast", { list: someNames(past) })}</p>}
        {skipped.length > 0 && (
          <p className="hint">{t("codeScopeSkipped", { count: Number(scope.searched) || 0, list: someNames(skipped) })}</p>
        )}
        {(actions?.propose || actions?.run) && item.id && (
          <div className="intake-actions">
            {actions?.propose && !saved && (
              <button type="button" className="btn" onClick={save}>
                <IconComment size={14} />
                {t("findSave")}
              </button>
            )}
            {actions?.run && (
              <button type="button" className="btn" onClick={() => actions.run?.("check_test_coverage", { id: item.id })}>
                <IconBeaker size={14} />
                {t("inspectTests")}
              </button>
            )}
          </div>
        )}
        {saved && <p className="hint">{t("intakeProposed")}</p>}
      </div>
    </Card>
  );
}
