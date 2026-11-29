import * as React from "react";
import type { CardModule } from "../../chat/cards";
import { isRoleReport } from "./report";
import { t } from "../../i18n";
import { ROLE_TOOL_FEATURES } from "./tools";
const RoleReportView = React.lazy(() => import("./reportView").then((module) => ({ default: module.RoleReportView })));

export const rolePackCards: CardModule = {
  tools: Object.keys(ROLE_TOOL_FEATURES).filter((name) => name !== "review_test_cases" && name !== "sign_off_feature"),
  render: (_name, data, collapsed) =>
    isRoleReport(data) ? (
      <React.Suspense fallback={<p role="status">{t("loading")}</p>}>
        <RoleReportView report={data} collapsed={collapsed} />
      </React.Suspense>
    ) : null,
};
