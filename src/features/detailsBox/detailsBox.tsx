// The StrideAI box on the Details tab of a work item: how far the items below it have come, and three one-click actions
// that open the chat in a side panel. It only reads; every change still goes through the approval card in the panel.
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { AdoProject, initializeAdo, workItemUrl } from "../../platform/ado";
import { AgentFocus, openWorkItemPanel, watchWorkItemForm } from "../../platform/host";
import { detectLanguage, loadLanguage, t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { levelOf } from "../../lib/backlogLevels";
import { loadSettings } from "../../settings/settingsStore";
import { featureOn, FeatureSettings } from "../switchboard/features";
import { boxActions, StudioAction } from "../studio/actions";
import { loadRollup, LoadedRollup } from "./loadRollup";
import { RollupBar } from "./rollupBar";
import { BoxButtons } from "./boxButtons";
import { LinksContext } from "../../chat/cards";
import { loadTestExecution, TestExecutionReport } from "../testExecution/loadTestExecution";
import { TestExecutionView } from "../testExecution/cardsTestExecution";

/** The rollup of one item; anything for another item means the current one is still loading. */
type Rollup = { id: number; state: "ready"; data: LoadedRollup } | { id: number; state: "error"; message: string };
type Tests = { id: number; report?: TestExecutionReport; error?: string };

export function DetailsBox(): React.JSX.Element {
  const [project, setProject] = React.useState<AdoProject>();
  const [features, setFeatures] = React.useState<FeatureSettings>();
  const [focus, setFocus] = React.useState<AgentFocus>();
  const [ready, setReady] = React.useState(false);
  const [failed, setFailed] = React.useState("");
  const [loaded, setLoaded] = React.useState<Rollup>();
  const [tests, setTests] = React.useState<Tests>();
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    SDK.ready()
      .then(async () => {
        const adoProject = await initializeAdo();
        const loaded = await loadSettings(adoProject);
        await loadLanguage(loaded.uiLanguage || detectLanguage()).catch(() => undefined);
        setProject(adoProject);
        setFeatures(loaded.shared.features);
        watchWorkItemForm(setFocus);
        setReady(true);
        SDK.notifyLoadSucceeded();
      })
      .catch((reason: unknown) => {
        setFailed(errorText(reason));
        setReady(true);
        SDK.notifyLoadSucceeded();
      });
  }, []);

  React.useEffect(() => {
    if (!project || !focus || !features?.detailsBox) return;
    let active = true;
    const id = focus.id;
    loadRollup(project, id, focus.type || "")
      .then((data) => active && setLoaded({ id, state: "ready", data }))
      .catch((reason: unknown) => active && setLoaded({ id, state: "error", message: errorText(reason) }));
    return () => {
      active = false;
    };
  }, [project, focus, features?.detailsBox]);

  // Loaded on its own, so the rollup bar doesn't wait for the test plans.
  const testsOn = !!features?.detailsBox && featureOn(features, "tests");
  React.useEffect(() => {
    if (!project || !focus || !testsOn) return;
    let active = true;
    const id = focus.id;
    loadTestExecution(project, id)
      .then((report) => active && setTests({ id, report }))
      .catch((reason: unknown) => active && setTests({ id, error: errorText(reason) }));
    return () => {
      active = false;
    };
  }, [project, focus, testsOn]);

  // The form gives the group the height it asks for; ask again whenever the content changes.
  React.useLayoutEffect(() => {
    const height = rootRef.current?.offsetHeight;
    if (height) SDK.resize(undefined, height + 4);
  });

  const rollup = loaded && focus && loaded.id === focus.id ? loaded : undefined;
  const level = rollup?.state === "ready" && focus ? levelOf(rollup.data.levels, focus.type)?.kind : undefined;
  const actions = features && focus ? boxActions(level || "unknown", features) : [];
  const open = (action: StudioAction) => {
    if (!focus) return;
    const title = focus.label?.replace(/^[^:]*:\s*/, "") || "";
    void openWorkItemPanel(
      { workItemId: focus.id, ...(focus.type ? { type: focus.type } : {}), ...(title ? { title } : {}), action: action.id },
      `${t(action.label)} · #${focus.id}`,
    );
  };

  let body: React.ReactNode;
  if (!ready) body = <span className="spinner" />;
  else if (failed) body = <p className="box-note">{failed}</p>;
  else if (!features?.detailsBox) body = <p className="box-note">{t("boxOff")}</p>;
  else if (!focus) body = <p className="box-note">{t("boxNew")}</p>;
  else
    body = (
      <>
        {!rollup && <span className="spinner" />}
        {rollup?.state === "error" && <p className="box-note">{t("boxLoadFailed", { error: rollup.message })}</p>}
        {rollup?.state === "ready" &&
          (rollup.data.summary ? (
            <RollupBar summary={rollup.data.summary} capped={rollup.data.capped} />
          ) : (
            <p className="box-note">{t("boxNoChildren")}</p>
          ))}
        {testsOn && tests?.id === focus.id && <BoxTests tests={tests} project={project} />}
        <BoxButtons actions={actions} onOpen={open} />
      </>
    );
  return (
    <div className="details-box" ref={rootRef}>
      {body}
    </div>
  );
}

/** The test execution section: shown only when tests are linked to the item or below it, so other items stay as they were. */
function BoxTests({ tests, project }: { tests: Tests; project?: AdoProject }): React.JSX.Element | null {
  const links = React.useMemo(() => (project ? { workItemUrl: (id: number) => workItemUrl(project, id) } : undefined), [project]);
  if (tests.error) return <p className="box-note">{t("testExecFailed", { error: tests.error })}</p>;
  if (!tests.report?.testCases) return null;
  return (
    <section className="box-tests" aria-label={t("testExecTitle")}>
      <strong className="box-tests-title">{t("testExecTitle")}</strong>
      <LinksContext.Provider value={links}>
        <TestExecutionView report={tests.report} compact />
      </LinksContext.Provider>
    </section>
  );
}
