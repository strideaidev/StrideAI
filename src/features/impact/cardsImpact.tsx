import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, Pill, rows, toneOf, typeColor } from "../../chat/cards";
import { IconBranch } from "../../chat/icons";
import { MessageKey, t } from "../../i18n";
import type { ArtifactRef, ImpactedItem, ImpactReport, ImpactRisk, RelationKind } from "./impact";
import { ImpactMap, LEVEL_COLORS } from "./impactMap";
import { ASSESS_IMPACT } from "./toolsImpact";

export const impactCards: CardModule = {
  tools: [ASSESS_IMPACT],
  render: (name, data) =>
    name === ASSESS_IMPACT && Array.isArray(data.items) && Array.isArray(data.roots) ? <ImpactCard data={data} /> : null,
};

const KIND_LABEL: Record<RelationKind, MessageKey> = {
  parent: "impactParent",
  child: "impactChild",
  related: "impactRelated",
  predecessor: "impactPredecessor",
  successor: "impactSuccessor",
  tests: "impactTests",
  testedBy: "impactTestedBy",
  duplicate: "impactDuplicate",
  pullRequest: "impactPullRequest",
  commit: "impactCommit",
  branch: "impactBranch",
  build: "impactBuild",
  other: "impactOther",
};
const ORDER: RelationKind[] = [
  "successor",
  "child",
  "testedBy",
  "predecessor",
  "related",
  "parent",
  "duplicate",
  "tests",
  "pullRequest",
  "commit",
  "branch",
  "build",
  "other",
];
const LEVEL_CLASS = { high: "offTrack", medium: "atRisk", low: "onTrack" } as const;

function ImpactCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const roots = rows<ImpactReport["roots"][number]>(data.roots);
  const items = rows<ImpactedItem>(data.items);
  const artifacts = rows<ArtifactRef>(data.artifacts);
  const risks = rows<ImpactRisk>(data.risks).map((risk) => ({
    ...risk,
    text: String(risk.text || ""),
    ids: rows<number>(risk.ids).filter((id) => typeof id === "number"),
  }));
  const change = String(data.change || "");
  const rootLabel = roots.map((root) => `#${root.id}`).join(", ");
  const [filter, setFilter] = React.useState<RelationKind | "all">("all");
  // Mitigation tasks: one per ticked risk, under the first root item; high and medium risks start ticked.
  const [picked, setPicked] = React.useState<Record<number, boolean>>(() =>
    Object.fromEntries(risks.map((risk, index) => [index, risk.level !== "low"])),
  );
  const [proposed, setProposed] = React.useState(false);
  const chosen = risks.filter((_, index) => picked[index]);
  const mitigate = () => {
    if (!actions?.propose || !chosen.length) return;
    const root = roots[0];
    const parent = root && !/^(Task|Bug|Issue|Impediment)$/i.test(root.type) ? { parentId: root.id } : {};
    actions.propose("create_work_items", {
      items: chosen.map((risk) => ({
        type: "Task",
        title: t("impactTaskTitle", { risk: risk.text.replace(/[.:;]\s*$/, "").slice(0, 110) }),
        fields: {
          "System.Description": `${t("impactTaskBody", { ids: rootLabel, change: change || "—" })}\n\n${risk.text}${
            risk.ids.length ? `\n\n${t("impactTaskItems")}: ${risk.ids.map((id) => `#${id}`).join(", ")}` : ""
          }`,
        },
        ...parent,
      })),
    });
    setProposed(true);
  };
  const kinds = ORDER.filter((kind) => items.some((item) => item.via === kind) || artifacts.some((artifact) => artifact.kind === kind));
  const shownItems = filter === "all" ? items : items.filter((item) => item.via === filter);
  const shownArtifacts = filter === "all" ? artifacts : artifacts.filter((artifact) => artifact.kind === filter);
  return (
    <Card icon={<IconBranch size={16} />} title={t("impactTitle", { ids: rootLabel })} meta={change || undefined}>
      <div className="impact-roots">
        {roots.map((root) => (
          <div className="impact-root" key={root.id} style={{ "--type-color": typeColor(root.type) } as React.CSSProperties}>
            <ExternalLink href={root.url}>#{root.id}</ExternalLink> <strong>{root.title}</strong>{" "}
            <Pill text={root.state} tone={toneOf(root.state)} />
            <small className="muted">
              {root.type}
              {root.iteration ? ` · ${root.iteration.split("\\").pop()}` : ""}
            </small>
          </div>
        ))}
      </div>
      <ImpactMap roots={roots.map((root) => root.id)} items={items} kindLabel={(item) => t(KIND_LABEL[item.via] || "impactOther")} />
      <div className="impact-risks">
        {risks.map((risk, index) => (
          <div key={index} className={`pi-verdict ${LEVEL_CLASS[risk.level]} impact-risk`}>
            {actions?.propose && !proposed && (
              <input
                type="checkbox"
                aria-label={t("impactPickRisk")}
                checked={!!picked[index]}
                onChange={(event) => setPicked({ ...picked, [index]: event.target.checked })}
              />
            )}
            <strong>{t(risk.level === "high" ? "impactHigh" : risk.level === "medium" ? "impactMedium" : "impactLow")}</strong>
            <span>
              {risk.text}
              {risk.ids.length > 0 && (
                <>
                  {" "}
                  {risk.ids.slice(0, 6).map((id, position) => (
                    <React.Fragment key={id}>
                      {position ? ", " : ""}
                      <ExternalLink href={items.find((item) => item.id === id)?.url}>#{id}</ExternalLink>
                    </React.Fragment>
                  ))}
                  {risk.ids.length > 6 ? ` +${risk.ids.length - 6}` : ""}
                </>
              )}
            </span>
          </div>
        ))}
      </div>
      <div className="intake-summary">
        <button type="button" className={`chip ${filter === "all" ? "on" : ""}`} onClick={() => setFilter("all")}>
          {t("discoveryAll")}
          <b>{items.length + artifacts.length}</b>
        </button>
        {kinds.map((kind) => (
          <button type="button" key={kind} className={`chip ${filter === kind ? "on" : ""}`} onClick={() => setFilter(kind)}>
            {t(KIND_LABEL[kind])}
            <b>{items.filter((item) => item.via === kind).length + artifacts.filter((artifact) => artifact.kind === kind).length}</b>
          </button>
        ))}
      </div>
      {shownItems.length > 0 && (
        <ul className="impact-list">
          {shownItems.map((item) => (
            <li
              key={item.id}
              className={`impact-item distance-${item.distance}`}
              style={{ "--type-color": typeColor(item.type) } as React.CSSProperties}
            >
              {item.level ? (
                <span
                  className="impact-level"
                  style={{ background: LEVEL_COLORS[Math.max(1, Math.min(5, item.level)) - 1] }}
                  title={t("impactLevel", { level: item.level })}
                >
                  {item.level}
                </span>
              ) : null}
              <span className="impact-via">{t(KIND_LABEL[item.via])}</span>
              <ExternalLink href={item.url}>#{item.id}</ExternalLink>
              <span className="impact-title">{item.title}</span>
              <Pill text={item.state} tone={toneOf(item.state)} />
              <small className="muted">
                {item.assignedTo || ""}
                {item.iteration ? ` · ${item.iteration.split("\\").pop()}` : ""}
                {item.distance === 2 ? ` · ${t("impactIndirect")}` : ""}
              </small>
            </li>
          ))}
        </ul>
      )}
      {shownArtifacts.length > 0 && (
        <ul className="impact-list">
          {shownArtifacts.map((artifact, index) => (
            <li key={`${artifact.kind}:${artifact.id}:${index}`} className="impact-item">
              <span className="impact-via">{t(KIND_LABEL[artifact.kind])}</span>
              <ExternalLink href={artifact.url}>{artifact.label}</ExternalLink>
            </li>
          ))}
        </ul>
      )}
      {!items.length && !artifacts.length && <p className="hint diagram-hint">{t("impactNothing")}</p>}
      {data.truncated ? <p className="hint diagram-hint">{t("impactTruncated")}</p> : null}
      {actions && (
        <div className="intake-actions">
          {actions.propose && risks.length > 0 && !proposed && (
            <button type="button" className="btn btn-primary" disabled={!chosen.length} onClick={mitigate}>
              {t("impactMitigate", { count: chosen.length })}
            </button>
          )}
          {proposed && <span className="hint">{t("intakeProposed")}</span>}
          <button type="button" className="btn btn-ghost" onClick={() => actions.ask(t("impactAskComment", { ids: rootLabel }))}>
            {t("impactComment")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => actions.ask(t("impactAskNotify", { ids: rootLabel }))}>
            {t("impactNotify")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => actions.ask(t("impactAskDocument", { ids: rootLabel }))}>
            {t("impactDocument")}
          </button>
        </div>
      )}
    </Card>
  );
}
