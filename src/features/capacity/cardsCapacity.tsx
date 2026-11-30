import * as React from "react";
import { CardModule, Dict } from "../../chat/cards";
import { VisualCard } from "../../chat/charts";
import { t } from "../../i18n";
import { CAPACITY_VIEWS, CapacityView } from "./capacityExport";
import { CapacityPanel } from "./capacityView";
import type { CapacityOverview } from "./loadCapacity";

export const capacityCards: CardModule = {
  tools: ["get_capacity_overview"],
  render: (_name, data) => (Array.isArray(data.teams) ? <CapacityCard data={data} /> : null),
};

/** Fills in what an older or shortened result may lack, so the panel never reads undefined lists. */
export function asOverview(data: Dict): CapacityOverview {
  const list = <T,>(value: unknown) => (Array.isArray(value) ? (value as T[]) : []);
  return {
    ...(data as unknown as CapacityOverview),
    teams: list<CapacityOverview["teams"][number]>(data.teams).map((team) => ({
      ...team,
      people: list(team.people),
      activities: list(team.activities),
      items: [],
    })),
    people: list(data.people),
    activities: list(data.activities),
    problems: list(data.problems),
    work: Number(data.work) || 0,
    capacity: typeof data.capacity === "number" ? data.capacity : undefined,
  };
}

function CapacityCard({ data }: { data: Dict }): React.JSX.Element {
  const overview = asOverview(data);
  const view = CAPACITY_VIEWS.find((option) => option === data.view) as CapacityView | undefined;
  return (
    <VisualCard title={t("capacityTitle")} how={t("capacityHow")} image={false}>
      <CapacityPanel data={overview} title={t("capacityTitle")} view={view} filter={{ onlyOver: data.onlyOver === true }} />
    </VisualCard>
  );
}
