import * as React from "react";
import { t } from "../i18n";
import {
  Card,
  countBy,
  Dict,
  ExternalLink,
  FilterChips,
  lastSegment,
  LinksContext,
  Person,
  Pill,
  relativeTime,
  rows,
  SegmentBar,
  shortDate,
  toneOf,
  typeColor,
  WorkItemList,
  WorkItemRow,
} from "./cards";
import { IconBoard, IconCalendar } from "./icons";

export function WorkItemsCard({
  title,
  items,
  total,
  url,
  collapsed,
}: {
  title: string;
  items: WorkItemRow[];
  total?: number;
  url?: string;
  collapsed: boolean;
}): React.JSX.Element | null {
  const [state, setState] = React.useState<string>();
  if (!items.length) return null;
  const shown = state ? items.filter((item) => (item.state || "") === state) : items;
  return (
    <Card
      icon={<IconBoard size={16} />}
      title={title}
      meta={t("cardItems", { count: total ?? items.length })}
      url={url}
      collapsed={collapsed}
    >
      <FilterChips counts={countBy(items, (item) => item.state || "")} active={state} onChange={setState} />
      <WorkItemList key={state || "all"} items={shown} />
      {total !== undefined && total > items.length && <div className="data-note">{t("cardShowingOf", { shown: items.length, total })}</div>}
    </Card>
  );
}

export interface WorkItemDetail extends WorkItemRow {
  otherFields?: Dict;
  links?: { parent?: number[] };
  children?: WorkItemRow[];
}

function detailFields(fields?: Dict): [string, string][] {
  return Object.entries(fields || {})
    .flatMap(([key, value]): [string, string][] => {
      let shown = typeof value === "number" || typeof value === "boolean" ? String(value) : typeof value === "string" ? value : "";
      if (!shown || shown.length > 60 || /CreatedDate\)?$/.test(key)) return [];
      if (/^\d{4}-\d{2}-\d{2}T/.test(shown)) shown = shortDate(shown);
      const label = key.includes(" (")
        ? key.slice(0, key.lastIndexOf(" ("))
        : (key.split(".").pop() || key).replace(/([a-z])([A-Z])/g, "$1 $2");
      return [[label, shown]];
    })
    .slice(0, 12);
}

export function WorkItemDetailCard({ item, collapsed }: { item: WorkItemDetail; collapsed: boolean }): React.JSX.Element {
  const links = React.useContext(LinksContext);
  const url = item.url || links?.workItemUrl(item.id);
  const children = rows<WorkItemRow>(item.children);
  const done = children.filter((child) => toneOf(child.state) === "done").length;
  const fields = detailFields(item.otherFields);
  const parent = item.links?.parent?.[0];
  return (
    <Card
      icon={<span className="type-square" style={{ background: typeColor(item.type) }} />}
      title={`${item.type || ""} ${item.id}`.trim()}
      url={url}
      collapsed={collapsed}
    >
      <div className="detail">
        <ExternalLink className="detail-title" href={url}>
          {item.title}
        </ExternalLink>
        <div className="detail-meta">
          <Pill text={item.state} />
          <Person name={item.assignedTo} />
          {item.iteration && (
            <span className="meta-item" title={item.iteration}>
              <IconCalendar size={13} />
              {lastSegment(item.iteration)}
            </span>
          )}
          {item.area && (
            <span className="meta-item" title={item.area}>
              {lastSegment(item.area)}
            </span>
          )}
          {item.changed && <span className="meta-item muted">{relativeTime(item.changed)}</span>}
          {parent && (
            <ExternalLink className="meta-item" href={links?.workItemUrl(parent)}>
              {t("cardParent")} #{parent}
            </ExternalLink>
          )}
        </div>
        {fields.length > 0 && (
          <dl className="field-grid">
            {fields.map(([label, value]) => (
              <div key={label}>
                <dt title={label}>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {children.length > 0 && (
        <div className="detail-section">
          <div className="section-label">{t("cardChildren", { done, total: children.length })}</div>
          <SegmentBar
            segments={[
              { tone: "done", value: done, label: t("prCompleted") },
              { tone: "progress", value: children.length - done, label: t("prActive") },
            ]}
          />
          <WorkItemList items={children} />
        </div>
      )}
    </Card>
  );
}
