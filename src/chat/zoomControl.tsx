import * as React from "react";
import { t } from "../i18n";
import { currentZoom, onZoom, setZoom, stepZoom, ZOOM_LEVELS } from "../platform/zoom";

/** −, the current level (selecting it resets to 100%), and +. */
export function ZoomControl(): React.JSX.Element {
  const [level, setLevel] = React.useState(currentZoom);
  React.useEffect(() => onZoom(setLevel), []);
  const percent = `${Math.round(level * 100)}%`;
  return (
    <span className="zoom-control" role="group" aria-label={t("zoomTitle")}>
      <button
        type="button"
        className="icon-button small"
        aria-label={t("zoomOut")}
        title={t("zoomOut")}
        disabled={level <= ZOOM_LEVELS[0]}
        onClick={() => setZoom(stepZoom(level, -1))}
      >
        −
      </button>
      <button
        type="button"
        className="zoom-level"
        title={t("zoomReset")}
        aria-label={`${t("zoomReset")} (${percent})`}
        onClick={() => setZoom(1)}
      >
        {percent}
      </button>
      <button
        type="button"
        className="icon-button small"
        aria-label={t("zoomIn")}
        title={t("zoomIn")}
        disabled={level >= ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}
        onClick={() => setZoom(stepZoom(level, 1))}
      >
        +
      </button>
    </span>
  );
}
