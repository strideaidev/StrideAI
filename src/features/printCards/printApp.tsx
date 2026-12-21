// The Print cards panel: wall board cards for the work items picked on a backlog, a board or a query result, coloured
// by parent or type, with Print (Save as PDF works from there) and a page to download. It reads and changes nothing.
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { initializeAdo } from "../../platform/ado";
import { configurationOrNothing } from "../../platform/sdkConfiguration";
import { detectLanguage, setLanguage } from "../../i18n";
import { errorText } from "../../lib/errors";
import { saveFile } from "../../lib/files";
import { loadSettings } from "../../settings/settingsStore";
import { finishStart } from "../../platform/startTimes";
import { CARD_CSS, CARD_HEIGHT_MM, CardSize, cardColours, colourLegend, ColourBy, PRINT_LIMIT, PrintCard, printablePage } from "./cards";
import { LoadedCards, loadCards } from "./loadCards";
import { pc } from "./text";

type View = { state: "loading" } | { state: "note"; text: string } | { state: "ready"; data: LoadedCards };

/** The work item IDs the menu handed over. */
export function printIds(configuration: unknown): number[] {
  const ids = (configuration as { ids?: unknown } | undefined)?.ids;
  return Array.isArray(ids) ? [...new Set(ids.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))] : [];
}

const PREFERENCE_KEY = "strideai:print-cards";

function readPreference(): { by: ColourBy; size: CardSize } {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFERENCE_KEY) || "{}") as { by?: unknown; size?: unknown };
    return {
      by: saved.by === "type" ? "type" : "parent",
      size: saved.size === "large" || saved.size === "small" ? saved.size : "medium",
    };
  } catch {
    return { by: "parent", size: "medium" };
  }
}

function Card({ card, colour, size }: { card: PrintCard; colour: string; size: CardSize }): React.JSX.Element {
  return (
    <article
      className={`print-card ${size}`}
      style={{ "--card-colour": colour, height: `${CARD_HEIGHT_MM[size]}mm` } as React.CSSProperties}
    >
      <div className="print-card-head">
        <span>
          <span className="print-card-id">#{card.id}</span> {card.type}
        </span>
        <span>{card.state}</span>
      </div>
      <div className="print-card-title">{card.title}</div>
      {card.parentId && <div className="print-card-parent">{`↑ #${card.parentId} ${card.parentTitle || ""}`}</div>}
      {card.tags.length > 0 && <div className="print-card-tags">{card.tags.join(" · ")}</div>}
      <div className="print-card-foot">
        <span>{card.owner}</span>
        {card.estimate ? <span className="print-card-estimate">{card.estimate}</span> : <span />}
      </div>
    </article>
  );
}

function Cards({ data }: { data: LoadedCards }): React.JSX.Element {
  const [preference, setPreference] = React.useState(readPreference);
  const { by, size } = preference;
  const colours = React.useMemo(() => cardColours(data.cards, by), [data, by]);
  const legend = React.useMemo(() => colourLegend(data.cards, by, colours), [data, by, colours]);
  const choose = (next: { by: ColourBy; size: CardSize }) => {
    setPreference(next);
    try {
      localStorage.setItem(PREFERENCE_KEY, JSON.stringify(next));
    } catch {
      // A private window may block storage; the choice is then forgotten.
    }
  };
  const download = () =>
    saveFile(new Blob([printablePage(data.cards, colours, size, pc("fileTitle"))], { type: "text/html;charset=utf-8" }), "cards.html");
  return (
    <>
      <div className="print-controls">
        <div className="boards-bar">
          <strong>{pc("count", { count: data.cards.length })}</strong>
          <label className="print-choice">
            <span>{pc("colourBy")}</span>
            <select className="input" value={by} onChange={(event) => choose({ by: event.target.value as ColourBy, size })}>
              <option value="parent">{pc("byParent")}</option>
              <option value="type">{pc("byType")}</option>
            </select>
          </label>
          <label className="print-choice">
            <span>{pc("size")}</span>
            <select className="input" value={size} onChange={(event) => choose({ by, size: event.target.value as CardSize })}>
              <option value="large">{pc("large")}</option>
              <option value="medium">{pc("medium")}</option>
              <option value="small">{pc("small")}</option>
            </select>
          </label>
          <span className="print-buttons">
            <button type="button" className="btn btn-small btn-primary" title={pc("printHint")} onClick={() => window.print()}>
              {pc("print")}
            </button>
            <button type="button" className="btn btn-small" title={pc("downloadHint")} onClick={download}>
              {pc("download")}
            </button>
          </span>
        </div>
        <small className="hint">{pc("printHint")}</small>
        {legend.length > 0 && (
          <div className="print-legend">
            {legend.map((entry) => (
              <span key={entry.label}>
                <i style={{ background: entry.colour }} />
                {entry.label}
              </span>
            ))}
          </div>
        )}
        {data.capped && <p className="box-note">{pc("capped", { count: PRINT_LIMIT })}</p>}
        {data.missing > 0 && <p className="box-note">{pc("missing", { count: data.missing })}</p>}
      </div>
      <main className="print-sheet">
        {data.cards.map((card) => (
          <Card key={card.id} card={card} colour={colours.get(card.id) || "#718096"} size={size} />
        ))}
      </main>
    </>
  );
}

export function PrintApp(): React.JSX.Element {
  const [view, setView] = React.useState<View>({ state: "loading" });

  React.useEffect(() => {
    SDK.ready()
      .then(async () => {
        const project = await initializeAdo();
        const settings = await loadSettings(project);
        setLanguage(settings.uiLanguage || detectLanguage());
        finishStart("print");
        SDK.notifyLoadSucceeded();
        const ids = printIds(configurationOrNothing());
        if (!settings.shared.features.printCards) setView({ state: "note", text: pc("off") });
        else if (!ids.length) setView({ state: "note", text: pc("none") });
        else {
          const data = await loadCards(project, ids);
          setView(data.cards.length ? { state: "ready", data } : { state: "note", text: pc("missing", { count: data.missing }) });
        }
      })
      .catch((reason: unknown) => {
        setView({ state: "note", text: pc("failed", { error: errorText(reason) }) });
        SDK.notifyLoadSucceeded();
      });
  }, []);

  return (
    <div className="print-page">
      <style>{CARD_CSS}</style>
      {view.state === "loading" && <span className="spinner" />}
      {view.state === "note" && <p className="box-note">{view.text}</p>}
      {view.state === "ready" && <Cards data={view.data} />}
    </div>
  );
}
