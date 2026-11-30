import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, Pill, rows, Tone } from "../../chat/cards";
import { IconBranch, IconComment } from "../../chat/icons";
import { MessageKey, t } from "../../i18n";
import { Place, placesComment } from "./findImplementation";
import { FIND_IMPLEMENTATION } from "../oneClick/definitions";

export const findCards: CardModule = {
  tools: [FIND_IMPLEMENTATION],
  render: (name, data) => (name === FIND_IMPLEMENTATION && Array.isArray(data.places) ? <FindCard data={data} /> : null),
};

const CONFIDENCE: Record<string, { label: MessageKey; tone: Tone }> = {
  high: { label: "findHigh", tone: "done" },
  medium: { label: "findMedium", tone: "progress" },
  low: { label: "findLow", tone: "proposed" },
};

type Shown = Place & { url?: string; terms?: string[] };

function FindCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const item = (data.item || {}) as { id?: number; title?: string; url?: string };
  const places = rows<Shown>(data.places);
  const terms = rows<string>(data.terms).filter((term) => typeof term === "string");
  const [saved, setSaved] = React.useState(false);
  const byRepo = new Map<string, Shown[]>();
  for (const place of places) byRepo.set(place.repository, [...(byRepo.get(place.repository) || []), place]);
  const save = () => {
    if (!actions?.propose || !item.id || !places.length) return;
    actions.propose("add_work_item_comment", { id: item.id, text: placesComment(t("findTitle"), String(data.summary || ""), places) });
    setSaved(true);
  };
  return (
    <Card icon={<IconBranch size={16} />} title={t("studioFind")} meta={`#${item.id ?? ""} ${item.title || ""}`} url={item.url}>
      <div className="oneclick-body">
        {data.summary ? <p>{String(data.summary)}</p> : null}
        {[...byRepo.entries()].map(([repository, entries]) => (
          <div key={repository} className="find-repo">
            <strong>{repository}</strong>
            <ul className="find-places">
              {entries.map((place) => {
                const confidence = CONFIDENCE[place.confidence] || CONFIDENCE.medium;
                return (
                  <li key={place.path}>
                    <div className="find-path">
                      <ExternalLink href={place.url}>{place.kind === "folder" ? `${place.path}/` : place.path}</ExternalLink>
                      <Pill text={t(confidence.label)} tone={confidence.tone} />
                    </div>
                    {place.reason && <div className="hint">{place.reason}</div>}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <p className="hint">
          {t(data.searched === "paths" ? "findSearchedPaths" : "findSearchedCode", { count: Number(data.candidates) || 0 })}
          {terms.length > 0 && ` · ${terms.join(", ")}`}
        </p>
        {actions?.propose && places.length > 0 && !saved && (
          <div className="intake-actions">
            <button type="button" className="btn" onClick={save}>
              <IconComment size={14} />
              {t("findSave")}
            </button>
          </div>
        )}
        {saved && <p className="hint">{t("intakeProposed")}</p>}
      </div>
    </Card>
  );
}
