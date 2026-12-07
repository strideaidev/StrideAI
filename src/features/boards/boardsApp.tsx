import * as React from "react";
import { ErrorNote } from "../../chat/errorNote";
import * as SDK from "azure-devops-extension-sdk";
import { AdoProject, initializeAdo, workItemUrl } from "../../platform/ado";
import { AgentContext } from "../../assistant/toolkit";
import { Board, deleteBoard, listBoards, Pin, removePin, renameBoard } from "./boards";
import { LinksContext } from "../../chat/cards";
import { preloadCards, ResultCard } from "../../chat/lazyCard";
import { IconClose, IconEdit, IconRetry, IconTrash } from "../../chat/icons";
import { detectLanguage, getLanguage, loadLanguage, setLanguage, t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { friendlyText } from "../../chat/friendlyError";
import { runReadTool, ToolRun } from "./pinRunner";
import { loadSettings } from "../../settings/settingsStore";
import { finishStart } from "../../platform/startTimes";
import { AddToDashboardButton } from "../dashboards/dashboardButton";

const SprintReviewPanel = React.lazy(() => import(/* webpackChunkName: "sprint-review" */ "../dashboards/sprintReviewPanel"));

type PinResult = Partial<ToolRun>;

/** Runs a pinned chart again with the viewer's own permissions. */
export function runPin(ctx: AgentContext, pin: Pin): Promise<ToolRun> {
  return runReadTool(ctx, pin.tool, pin.args);
}

/** Runs tasks two at a time, so a board with many charts doesn't flood Azure DevOps. */
async function inTurns<T>(items: T[], task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    [0, 1].map(async () => {
      while (next < items.length) await task(items[next++]);
    }),
  );
}

export function BoardsApp(): React.JSX.Element {
  React.useEffect(preloadCards, []);
  const [project, setProject] = React.useState<AdoProject>();
  const [ctx, setCtx] = React.useState<AgentContext>();
  const [boards, setBoards] = React.useState<Board[]>();
  const [boardId, setBoardId] = React.useState<string>();
  const [results, setResults] = React.useState<Record<string, PinResult | "loading">>({});
  const [error, setError] = React.useState("");
  const [renaming, setRenaming] = React.useState<string>();
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [reviewOpen, setReviewOpen] = React.useState(false);

  React.useEffect(() => {
    SDK.ready()
      .then(async () => {
        const adoProject = await initializeAdo();
        const settings = await loadSettings(adoProject);
        const language = settings.uiLanguage || detectLanguage();
        await loadLanguage(language).catch(() => undefined);
        setLanguage(language);
        const user = SDK.getUser();
        setProject(adoProject);
        setCtx({
          project: adoProject,
          instructions: { general: "", perType: {} },
          userName: user.displayName || user.name || "",
          userId: user.id,
          uiLanguage: getLanguage(),
          contentLanguage: settings.shared.contentLanguage,
          fields: settings.shared.fields,
          features: settings.shared.features,
        });
        const list = await listBoards(adoProject.id);
        setBoards(list);
        setBoardId(list[0]?.id);
        finishStart("boards");
        SDK.notifyLoadSucceeded();
      })
      .catch((reason: unknown) => {
        setError(friendlyText(reason));
        SDK.notifyLoadFailed(errorText(reason));
      });
  }, []);

  const board = boards?.find((item) => item.id === boardId);
  const links = React.useMemo(() => (project ? { workItemUrl: (id: number) => workItemUrl(project, id) } : undefined), [project]);

  const load = React.useCallback(
    async (pins: Pin[]) => {
      if (!ctx) return;
      await inTurns(pins, async (pin) => {
        const result = await runPin(ctx, pin).catch((reason: unknown) => ({ error: errorText(reason), at: Date.now() }));
        setResults((current) => ({ ...current, [pin.id]: result }));
      });
    },
    [ctx],
  );
  const refresh = (pins: Pin[]) => {
    if (!ctx) return;
    setResults((current) => ({ ...current, ...Object.fromEntries(pins.map((pin) => [pin.id, "loading" as const])) }));
    void load(pins);
  };

  // Pins without a result show as loading until theirs arrives.
  const loadMissing = React.useEffectEvent(() => {
    if (board) void load(board.pins.filter((pin) => !results[pin.id]));
  });
  React.useEffect(() => {
    loadMissing();
  }, [board?.id, load]);

  const selectBoard = (id: string | undefined) => {
    setBoardId(id);
    setConfirmDelete(false);
    setRenaming(undefined);
  };

  const update = (saved: Board) =>
    setBoards((list) => (list || []).map((item) => (item.id === saved.id ? saved : item)).sort((a, b) => a.name.localeCompare(b.name)));
  const act = async (task: () => Promise<void>) => {
    setError("");
    try {
      await task();
    } catch (reason) {
      setError(friendlyText(reason));
    }
  };

  if (error && !boards)
    return (
      <div className="boards-page">
        <p className="error-banner" role="alert">
          {error}
        </p>
      </div>
    );
  if (!boards || !ctx || !project)
    return (
      <div className="boards-page">
        <p className="hint">{t("loading")}</p>
      </div>
    );

  const time = (at?: number) => (at ? new Date(at).toLocaleTimeString(getLanguage(), { hour: "2-digit", minute: "2-digit" }) : "");
  const date = (iso: string) =>
    iso ? new Date(iso).toLocaleDateString(getLanguage(), { day: "numeric", month: "short", year: "numeric" }) : "";

  return (
    <LinksContext.Provider value={links}>
      <div className="boards-page">
        <header className="boards-head">
          <div className="grow">
            <h1>{t("boardsTitle")}</h1>
            <p className="hint">{t("boardsIntro")}</p>
          </div>
          {ctx.features?.dashboards && (
            <button type="button" className="btn" aria-expanded={reviewOpen} onClick={() => setReviewOpen(!reviewOpen)}>
              {t("dashReview")}
            </button>
          )}
          {board && board.pins.length > 0 && (
            <button type="button" className="btn" onClick={() => refresh(board.pins)}>
              <IconRetry size={15} />
              {t("boardsRefresh")}
            </button>
          )}
        </header>
        {reviewOpen && ctx.features && (
          <React.Suspense fallback={<p className="hint">{t("loading")}</p>}>
            <SprintReviewPanel project={project} features={ctx.features} userName={ctx.userName} onClose={() => setReviewOpen(false)} />
          </React.Suspense>
        )}
        {error && (
          <p className="error-banner" role="alert">
            {error}
          </p>
        )}
        {boards.length === 0 ? (
          <section className="card boards-empty">
            <h2>{t("boardsEmptyTitle")}</h2>
            <p>{t("boardsEmpty")}</p>
          </section>
        ) : (
          <>
            <div className="boards-bar">
              <div className="chips" role="tablist" aria-label={t("boardsTitle")}>
                {boards.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={item.id === boardId}
                    className={`chip ${item.id === boardId ? "on" : ""}`}
                    onClick={() => selectBoard(item.id)}
                  >
                    {item.name}
                    <b>{item.pins.length}</b>
                  </button>
                ))}
              </div>
              <span className="spacer" />
              {board && renaming === undefined && !confirmDelete && (
                <>
                  <button
                    type="button"
                    className="icon-button small"
                    aria-label={t("boardsRename")}
                    title={t("boardsRename")}
                    onClick={() => setRenaming(board.name)}
                  >
                    <IconEdit size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-button small"
                    aria-label={t("boardsDelete")}
                    title={t("boardsDelete")}
                    onClick={() => setConfirmDelete(true)}
                  >
                    <IconTrash size={15} />
                  </button>
                </>
              )}
              {board && renaming !== undefined && (
                <form
                  className="boards-rename"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void act(async () => {
                      update(await renameBoard(project.id, board.id, renaming));
                      setRenaming(undefined);
                    });
                  }}
                >
                  <input
                    className="input compact-input"
                    value={renaming}
                    maxLength={60}
                    aria-label={t("boardsRename")}
                    autoFocus
                    onChange={(event) => setRenaming(event.target.value)}
                  />
                  <button type="submit" className="btn btn-primary btn-small" disabled={!renaming.trim()}>
                    {t("save")}
                  </button>
                  <button type="button" className="link-button" onClick={() => setRenaming(undefined)}>
                    {t("pinCancel")}
                  </button>
                </form>
              )}
              {board && confirmDelete && (
                <div className="boards-rename" role="alert">
                  <span>{t("boardsDeleteConfirm", { name: board.name })}</span>
                  <button
                    type="button"
                    className="btn btn-danger btn-small"
                    onClick={() =>
                      void act(async () => {
                        await deleteBoard(project.id, board.id);
                        const rest = boards.filter((item) => item.id !== board.id);
                        setBoards(rest);
                        selectBoard(rest[0]?.id);
                      })
                    }
                  >
                    {t("boardsDelete")}
                  </button>
                  <button type="button" className="link-button" onClick={() => setConfirmDelete(false)}>
                    {t("pinCancel")}
                  </button>
                </div>
              )}
            </div>
            {board && board.pins.length === 0 && (
              <section className="card boards-empty">
                <p>{t("boardsNoPins")}</p>
              </section>
            )}
            <div className="board-grid">
              {board?.pins.map((pin) => {
                const result = results[pin.id];
                return (
                  <article className="board-pin" key={pin.id} aria-label={pin.title}>
                    <div className="board-pin-meta">
                      <span className="grow">
                        {t("boardsPinnedBy", { name: pin.pinnedBy || "–", date: date(pin.pinnedAt) })}
                        {result && result !== "loading" && result.at ? ` · ${t("boardsUpdated", { time: time(result.at) })}` : ""}
                      </span>
                      <button
                        type="button"
                        className="icon-button small"
                        aria-label={t("boardsRefreshPin", { title: pin.title })}
                        title={t("boardsRefresh")}
                        disabled={!result || result === "loading"}
                        onClick={() => refresh([pin])}
                      >
                        <IconRetry size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-button small"
                        aria-label={t("boardsRemovePin", { title: pin.title })}
                        title={t("boardsRemove")}
                        onClick={() => void act(async () => update(await removePin(project.id, board.id, pin.id)))}
                      >
                        <IconClose size={14} />
                      </button>
                    </div>
                    {result === "loading" || !result ? (
                      <section className="card board-loading">
                        <h2>{pin.title}</h2>
                        <p className="hint">{t("loading")}</p>
                      </section>
                    ) : result.error ? (
                      <section className="card board-loading">
                        <h2>{pin.title}</h2>
                        <ErrorNote error={result.error} />
                      </section>
                    ) : (
                      <ResultCard name={pin.tool} content={result.content || "{}"} collapsed={false} />
                    )}
                    {ctx.features?.dashboards && (
                      <AddToDashboardButton
                        project={project}
                        widget={{ kind: "visual", name: pin.title, config: { boardId: board.id, pinId: pin.id } }}
                        small
                      />
                    )}
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>
    </LinksContext.Provider>
  );
}
