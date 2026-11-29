import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, rows } from "../../chat/cards";
import { IconDownload, IconChart, IconSave } from "../../chat/icons";
import { saveFile } from "../../chat/charts";
import { t } from "../../i18n";
import { FONT, INK, layoutScreen, Primitive, Screen, SOFT } from "./wireframe";
import { ATTACH_WIREFRAME, DRAFT_WIREFRAME } from "./toolsWireframe";

export const wireframeCards: CardModule = {
  tools: [DRAFT_WIREFRAME],
  render: (name, data) => (name === DRAFT_WIREFRAME && Array.isArray(data.screens) ? <WireframeCard data={data} /> : null),
};

interface ScreenData extends Screen {
  svg: string;
  notes: { n: number; text: string }[];
}

/** One primitive as a React SVG element; the same list becomes the downloadable file. */
function Shape({ p }: { p: Primitive }): React.JSX.Element {
  switch (p.kind) {
    case "rect":
      return (
        <rect
          x={p.x}
          y={p.y}
          width={p.w}
          height={p.h}
          rx={p.r || 0}
          fill={p.fill || "none"}
          stroke={p.stroke || "none"}
          strokeWidth={1.2}
          strokeDasharray={p.dash ? "5 4" : undefined}
        />
      );
    case "text":
      return (
        <text
          x={p.x}
          y={p.y}
          fontSize={p.size || FONT}
          fontWeight={p.bold ? 600 : 400}
          fill={p.inverse ? "#fff" : p.muted ? SOFT : INK}
          textAnchor={p.anchor || "start"}
        >
          {p.text}
        </text>
      );
    case "line":
      return <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={SOFT} strokeWidth={1.2} strokeDasharray={p.dash ? "5 4" : undefined} />;
    case "circle":
      return <circle cx={p.x} cy={p.y} r={p.r} fill={p.fill || "none"} stroke={INK} strokeWidth={1.2} />;
    case "note":
      return (
        <g>
          <circle cx={p.x} cy={p.y} r={9} fill="#ffd966" stroke="#8a6d00" />
          <text x={p.x} y={p.y + 4} fontSize={11} fontWeight={700} fill="#5a4600" textAnchor="middle">
            {p.n}
          </text>
        </g>
      );
  }
}

function ScreenView({ screen }: { screen: Screen }): React.JSX.Element {
  const drawing = React.useMemo(() => layoutScreen(screen), [screen]);
  return (
    <svg
      className="wireframe-svg"
      viewBox={`0 0 ${drawing.width} ${drawing.height}`}
      width={drawing.width}
      height={drawing.height}
      role="img"
      aria-label={screen.name}
      fontFamily="ui-sans-serif, system-ui, sans-serif"
      fontSize={FONT}
    >
      <rect width="100%" height="100%" fill="#fff" />
      {drawing.primitives.map((p, index) => (
        <Shape key={index} p={p} />
      ))}
    </svg>
  );
}

function WireframeCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const screens = rows<ScreenData>(data.screens);
  const issues = rows<string>(data.issues);
  const items = rows<{ id: number; url: string }>(data.workItems);
  const title = String(data.title || t("wireframeTitle"));
  const [current, setCurrent] = React.useState(0);
  const [attached, setAttached] = React.useState<Record<string, boolean>>({});
  const [target, setTarget] = React.useState(items[0]?.id ? String(items[0].id) : "");
  const screen = screens[Math.min(current, screens.length - 1)];
  if (!screen) return <></>;
  const fileName = `${title}-${screen.name}`.replace(/[\\/:*?"<>|]/g, "-").slice(0, 80);
  const download = () => saveFile(new Blob([screen.svg], { type: "image/svg+xml;charset=utf-8" }), `${fileName}.svg`);
  const attach = () => {
    const id = Number(target.replace(/^#/, ""));
    if (!actions?.propose || !Number.isSafeInteger(id) || id < 1) return;
    actions.propose(ATTACH_WIREFRAME, {
      workItemId: id,
      name: fileName,
      svg: screen.svg,
      comment: t("wireframeComment", { screen: screen.name, title }),
    });
    setAttached({ ...attached, [screen.id]: true });
  };
  return (
    <Card icon={<IconChart size={16} />} title={title} meta={t("wireframeMeta", { count: screens.length })}>
      {screens.length > 1 && (
        <div className="wireframe-tabs" role="tablist">
          {screens.map((item, index) => (
            <button
              type="button"
              role="tab"
              key={item.id}
              aria-selected={index === current}
              className={`chip ${index === current ? "on" : ""}`}
              onClick={() => setCurrent(index)}
            >
              {item.name}
              {item.next?.length ? (
                <b>→ {item.next.map((next) => screens.find((other) => other.id === next)?.name || next).join(", ")}</b>
              ) : null}
            </button>
          ))}
        </div>
      )}
      <div className={`wireframe-stage size-${screen.size}`}>
        <ScreenView screen={screen} />
      </div>
      {screen.notes.length > 0 && (
        <ol className="wireframe-notes">
          {screen.notes.map((note) => (
            <li key={note.n}>
              <i>{note.n}</i> {note.text}
            </li>
          ))}
        </ol>
      )}
      {issues.length > 0 && (
        <ul className="intake-issues">
          {issues.map((issue, index) => (
            <li key={index}>{issue}</li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <p className="diagram-links">
          {t("diagramDrawnFrom")}{" "}
          {items.map((item, index) => (
            <React.Fragment key={item.id}>
              {index ? ", " : ""}
              <ExternalLink href={item.url}>#{item.id}</ExternalLink>
            </React.Fragment>
          ))}
        </p>
      )}
      {actions && (
        <div className="intake-actions wireframe-actions">
          <button type="button" className="btn btn-ghost" onClick={download}>
            <IconDownload size={14} />
            {t("wireframeDownload")}
          </button>
          {actions.propose && !attached[screen.id] && (
            <>
              <input
                className="input wireframe-target"
                aria-label={t("wireframeTarget")}
                placeholder="#123"
                value={target}
                onChange={(event) => setTarget(event.target.value)}
              />
              <button type="button" className="btn btn-primary" disabled={!/^#?\d+$/.test(target.trim())} onClick={attach}>
                <IconSave size={14} />
                {t("wireframeAttach")}
              </button>
            </>
          )}
          {attached[screen.id] && <span className="hint">{t("wireframeProposed")}</span>}
          <button type="button" className="btn btn-ghost" onClick={() => actions.ask(t("wireframeAskRevise", { screen: screen.name }))}>
            {t("diagramRevise")}
          </button>
        </div>
      )}
    </Card>
  );
}
