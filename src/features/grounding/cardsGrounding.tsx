import * as React from "react";
import { Card, CardModule, Dict, ExternalLink, rows } from "../../chat/cards";
import { IconSearch } from "../../chat/icons";
import { t } from "../../i18n";
import type { Hit } from "./grounding";
import { SEARCH_SOURCES } from "./toolsGrounding";

export const groundingCards: CardModule = {
  tools: [SEARCH_SOURCES],
  render: (name, data) => (name === SEARCH_SOURCES && Array.isArray(data.hits) ? <SourcesCard data={data} /> : null),
};

function SourcesCard({ data }: { data: Dict }): React.JSX.Element {
  const hits = rows<Hit>(data.hits);
  const searched = (data.searched || {}) as { documents?: number; passages?: number };
  const issues = rows<string>(data.issues);
  return (
    <Card
      icon={<IconSearch size={16} />}
      title={t("sourcesTitle", { query: String(data.query || "") })}
      meta={t("sourcesMeta", { documents: searched.documents || 0, passages: searched.passages || 0 })}
      collapsed={data.open !== true}
    >
      {hits.length === 0 && <p className="hint diagram-hint">{t("sourcesNothing")}</p>}
      <ul className="sources-list">
        {hits.map((hit, index) => (
          <li key={index} className="source-hit">
            <div className="source-head">
              <ExternalLink href={hit.url}>{hit.title}</ExternalLink>
              {hit.heading && <small className="muted"> › {hit.heading}</small>}
            </div>
            <p className="source-excerpt">{hit.excerpt}</p>
          </li>
        ))}
      </ul>
      {issues.length > 0 && (
        <ul className="intake-issues">
          {issues.map((issue, index) => (
            <li key={index}>{issue}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}
