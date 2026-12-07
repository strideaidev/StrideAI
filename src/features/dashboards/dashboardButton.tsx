// The Add to dashboard button. Its panel and words load on the first click, so the pages showing it stay light.
import * as React from "react";
import type { AdoProject } from "../../platform/ado";
import { t } from "../../i18n";
import type { WidgetRequest } from "./addToDashboard";

const Panel = React.lazy(() => import(/* webpackChunkName: "add-to-dashboard" */ "./addToDashboard"));

export function AddToDashboardButton({
  project,
  widget,
  small,
}: {
  project: AdoProject;
  widget: WidgetRequest;
  small?: boolean;
}): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="dashboard-add">
      <button type="button" className={`btn ${small ? "btn-small" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {t("dashAdd")}
      </button>
      {open && (
        <React.Suspense fallback={<span className="hint">{t("loading")}</span>}>
          <Panel project={project} widget={widget} onClose={() => setOpen(false)} />
        </React.Suspense>
      )}
    </div>
  );
}
