// StrideAI's dashboard widgets as Add to dashboard places them: their contribution IDs, the sizes the manifest allows
// (first one is the default) and the settings each one reads (WidgetConfig in boards/widgets).
import type { WidgetConfig, WidgetKind } from "../boards/widgets";
import type { NewWidget, WidgetSize } from "../../platform/ado/dashboards";
import { ownContribution } from "../../platform/contributions";

const size = (columnSpan: number, rowSpan: number): WidgetSize => ({ columnSpan, rowSpan });

/** Must match supportedSizes in vss-extension.json; a test compares them. */
export const WIDGET_SIZES: Readonly<Record<WidgetKind, readonly WidgetSize[]>> = {
  visual: [size(4, 3), size(3, 2), size(4, 2), size(6, 3), size(6, 4)],
  budget: [size(3, 2), size(2, 2)],
  sprint: [size(3, 2), size(2, 2), size(2, 3)],
  rollup: [size(3, 2), size(2, 2), size(3, 3)],
  capacity: [
    size(3, 2),
    size(2, 1),
    size(2, 2),
    size(2, 3),
    size(2, 4),
    size(3, 1),
    size(3, 3),
    size(3, 4),
    size(4, 1),
    size(4, 2),
    size(4, 3),
    size(4, 4),
  ],
  maturity: [size(4, 3), size(4, 4), size(6, 4), size(6, 6)],
  realtime: [size(4, 3), size(4, 4), size(6, 4), size(8, 6)],
  tests: [size(4, 2), size(2, 2), size(4, 3), size(6, 4), size(8, 6)],
  impact: [size(3, 2), size(2, 2)],
  goal: [size(3, 2), size(2, 1), size(3, 1), size(2, 2)],
};

/** Azure DevOps' own Markdown widget, for the notes on the Sprint review dashboard. */
export const MARKDOWN_WIDGET = "ms.vss-dashboards-web.Microsoft.VisualStudioOnline.Dashboards.MarkdownWidget";

export function widgetContributionId(kind: WidgetKind): string {
  return ownContribution(`widget-${kind}`);
}

export function sameSize(a: WidgetSize, b: WidgetSize): boolean {
  return a.columnSpan === b.columnSpan && a.rowSpan === b.rowSpan;
}

/** A StrideAI widget with its settings filled in; sizes the widget doesn't support fall back to its default. */
export function strideWidget(kind: WidgetKind, name: string, config: WidgetConfig, wanted?: WidgetSize): NewWidget {
  const sizes = WIDGET_SIZES[kind];
  const chosen = (wanted && sizes.find((option) => sameSize(option, wanted))) || sizes[0];
  const settings = Object.fromEntries(Object.entries(config).filter(([, value]) => value !== undefined && value !== ""));
  return {
    name: name.trim().slice(0, 100) || kind,
    contributionId: widgetContributionId(kind),
    size: chosen,
    settings: Object.keys(settings).length ? JSON.stringify(settings) : null,
  };
}

export function markdownWidget(name: string, text: string): NewWidget {
  return { name, contributionId: MARKDOWN_WIDGET, size: size(4, 3), settings: text };
}
