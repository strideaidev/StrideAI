import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import {
  AdoProject,
  adoEnvironment,
  getFieldDefinitions,
  getPullRequest,
  getWorkItemsBatch,
  initializeAdo,
  listBacklogLevels,
  workItemUrl,
} from "../platform/ado";
import {
  BROKEN_ARGS_OUTPUT,
  brokenToolArgs,
  executeTool,
  repeatGuard,
  parseToolArgs,
  toolLabel,
  TOOLS,
  warmCoreTools,
  WRITE_TOOLS,
} from "../assistant/agent";
import { runDecision } from "../assistant/approvals";
import { buildProjectKnowledge, buildSystemPrompt } from "../assistant/prompt";
import { AgentContext, ToolArgs } from "../assistant/toolkit";
import { sweepCache } from "../platform/cache";
import { AppEnv, AppEnvContext } from "../platform/appEnv";
import { boardsUrl, cleanPin, listBoards, newId, pinToBoard } from "../features/boards/boards";
import { AdoLinks, CardActions, CardActionsContext, LinksContext } from "./cards";
import { CARD_TOOLS } from "./cardTools";
import { requireRoleAccess, roleReportRunner } from "../features/rolePacks/access";
import { PinActions, PinActionsContext } from "./pinContext";
import { docActions, DocActionsContext } from "../features/documents/docActions";
import {
  AnswerMeta,
  ApiMessage,
  ChatDocument,
  ChatImage,
  ModelError,
  streamChat,
  StreamResult,
  AnswerTrace,
  targetHost,
} from "../assistant/chatClient";
import { Composer, PromptChoice } from "./composer";
import { ModelErrorBody } from "./modelErrorBody";
import { ModelErrorNotice, modelErrorNotice, modelProblem, pause, retryWait } from "../assistant/modelErrors";
import { turnError } from "./friendlyError";
import {
  compactForRequest,
  endsCutOff,
  Conversation,
  CARD_CALL_PREFIX,
  cardCallResult,
  deleteConversation,
  initConversations,
  loadConversations,
  newConversation,
  onConversationsChanged,
  PendingAction,
  sameFocus,
  saveConversation,
  settleToolCalls,
  unfinished,
  withoutCutOff,
  titleFrom,
} from "../assistant/conversations";
import {
  AgentFocus,
  currentPullRequestId,
  EMBEDDED,
  focusLabel,
  HOST_MODE,
  IS_HUB,
  ON_WORK_ITEM,
  panelStart,
  watchWorkItemForm,
} from "../platform/host";
import { capabilities, EXPLORE_GROUPS, needsInput, teamPromptCard } from "../assistant/explore";
import { AdminNotices, RequestMore } from "../features/governance/governanceUi";
import {
  IconAlert,
  IconBoard,
  IconClose,
  IconEdit,
  IconComment,
  IconPaperclip,
  IconPlus,
  IconPullRequest,
  IconRetry,
  IconSave,
  IconSettings,
  IconSidebar,
  IconUsers,
} from "./icons";
import { detectLanguage, Language, loadLanguage, MessageKey, setLanguage, t } from "../i18n";
import { errorText } from "../lib/errors";
import { BacklogLevel, childLevel, levelOf } from "../lib/backlogLevels";
import { PullRequestOverview } from "../features/pullRequests/prOverview";
import { classify, fallbackOptions, routeModel } from "../assistant/router";
import { chooseSkills, selectTools, setDisabledSkills } from "../assistant/skills";
import { ModelSelect } from "../settings/modelSelect";
import type { SettingsStartTab } from "../settings/settings";
import {
  activeChoice,
  AUTO_MODEL,
  type ModelOption,
  DEFAULT_MINUTES,
  DEFAULT_SAFETY,
  DEFAULT_HEALTH,
  DEFAULT_TEAMMATES,
  DEFAULT_GROUNDING,
  DEFAULT_FEATURES,
  embeddingTarget,
  LoadedSettings,
  loadSettings,
  modelOptions,
  Role,
  savePersonal,
  saveUserRole,
  saveDeskAuto,
} from "../settings/settingsStore";
import { forModel } from "../features/sharedChats/shared";
import { newId as newSharedId } from "../features/sharedChats/sharedCrypto";
import { Contact } from "../features/sharedChats/sharedStore";
import { SharedBar, ShareDialog } from "../features/sharedChats/sharedUi";
import { recordPromptUse, recordSecrets, recordUsage } from "../features/usage/usage";
import { useUsageLimits } from "../features/usage/useUsageLimits";
import { QuotaPill } from "../features/usage/quotaPill";
import { useSharedChat } from "../features/sharedChats/useSharedChat";
import { useTeammates } from "../features/teammates/useTeammates";
import { findTeammate } from "../features/teammates/loader";
import type { Teammate } from "../features/teammates/spec";
import { teammateTools } from "../features/teammates/tools";
import { TeammateBar } from "../features/teammates/teammateBar";
import { StudioPanel } from "../features/studio/studioPanel";
import { oneClickLine } from "../features/oneClick/modelJson";
import { WorkbenchPanel } from "../features/workbench/workbenchPanel";
import { ZoomControl } from "./zoomControl";
import { showWorkbench, WORKBENCH_OPEN_KEY, workbenchLeftOpen } from "../features/workbench/workbench";
import { SEARCH_SOURCES } from "../features/grounding/toolsGrounding";
import { warmWikiSearch } from "../features/wikiSearch/warm";
import { scheduleKnowledgeUpdates } from "../features/productKnowledge/schedule";
import { setEmbeddingSecretRules } from "../features/wikiSearch/semantic";
import { rememberRecent } from "./favourites";
import { ErrorBoundary } from "./errorBoundary";
import { DeepLink, takeDeepLink } from "../platform/deepLink";
import { DeskPanel } from "../features/desk/deskPanel";
import { DeskSend, useDesk } from "../features/desk/useDesk";
import { TeamPage } from "../features/team/teamPage";
import { availableLenses } from "../features/health/lenses";
import { actionOn, isBugType, STUDIO_ACTIONS, studioRequest } from "../features/studio/actions";
import { splitChoices } from "../assistant/choices";
import { AssistantTurn, DocumentStrip, ImageStrip, latestImages, ToolMessage, toTurns, UndoActions, UndoContext } from "./turns";
import { ApprovalCard } from "./approvalCard";
import { allowedTools, blockedBy, blockedOutput, DOCUMENT_WRITE_BLOCKED, readsBefore, withoutWrites } from "../assistant/guardrails";
import { DOCUMENT_TYPES, documentsInPlay, isDocumentFile, MAX_DOCUMENTS, readChatDocuments } from "../features/intake/documents";
import { featureOn } from "../features/switchboard/features";
import { applyUndo, UndoRecord } from "../assistant/undo";
import { BUILT_IN_RULES, customRules, findSecrets, redactMessages, redactText } from "../assistant/redact";
import { ChatSidebar } from "./chatSidebar";
import { useWatch } from "../features/watch/watchFeed";
import { useOnline } from "../platform/online";
import { finishStart, markStart } from "../platform/startTimes";

const SETTINGS_ONLY = HOST_MODE === "settings";

/** How many passages a search_sources result returned. */
function countHits(output: string): number {
  try {
    const parsed = JSON.parse(output) as { hits?: unknown[] };
    return Array.isArray(parsed.hits) ? parsed.hits.length : 0;
  } catch {
    return 0;
  }
}
// Settings, Insights, and their tabs load only when someone opens them.
const SettingsPage = React.lazy(() =>
  import(/* webpackChunkName: "settings" */ "../settings/settings").then((module) => ({ default: module.SettingsPage })),
);
const RoleHub = React.lazy(() =>
  import(/* webpackChunkName: "quality-roles" */ "../features/rolePacks/roleHub").then((module) => ({ default: module.RoleHub })),
);
const ChatWelcome = React.lazy(() => import("./chatWelcome").then((module) => ({ default: module.ChatWelcome })));
// Open estimation sessions show above the chat, but their card code waits until the page has drawn.
const PokerInvites = React.lazy(() => import("../features/poker/cardsPoker").then((module) => ({ default: module.PokerInvites })));
const Explorer = React.lazy(() => import("./explorer").then((module) => ({ default: module.Explorer })));
const StartScreen = React.lazy(() => import("./startScreen").then((module) => ({ default: module.StartScreen })));
const UploadCard = React.lazy(() =>
  import(/* webpackChunkName: "backlog-upload" */ "../features/backlogDesign/uploadCard").then((module) => ({
    default: module.UploadCard,
  })),
);
/** A stable empty list, so the desk hook does not reload when it has no teammates. */
const NO_TEAMMATES: readonly Teammate[] = [];

const pageLoading = (
  <div className="boot">
    <span className="spinner large" />
    <span>{t("loading")}</span>
  </div>
);
const MAX_ROUNDS = 10;

const EMPTY_SETTINGS: LoadedSettings = {
  shared: {
    connections: [],
    defaultModel: AUTO_MODEL,
    allowModelChoice: true,
    currency: "$",
    teamPrompts: [],
    limits: { everyone: {}, people: {}, action: "fast", teams: {}, teamOf: {} },
    extraLimits: {},
    insights: { hideNames: false, minutes: { ...DEFAULT_MINUTES } },
    fields: {},
    safety: DEFAULT_SAFETY,
    teammates: DEFAULT_TEAMMATES,
    grounding: DEFAULT_GROUNDING,
    features: DEFAULT_FEATURES,
    health: DEFAULT_HEALTH,
    defaultSystemPrompt: "",
    workItemTypePrompts: {},
    brief: "",
    contentLanguage: "",
  },
  personalKeys: {},
  preferredModel: "",
  uiLanguage: "",
  role: "",
  canManage: undefined,
};

type Suggestion = { title: MessageKey; detail: MessageKey; prompt: MessageKey };

const SUGGESTIONS: Record<"hub" | "workitem" | "pullrequest", Suggestion[]> = {
  hub: [
    { title: "suggestExplainTitle", detail: "suggestExplainDetail", prompt: "suggestExplainPrompt" },
    { title: "suggestBreakdownTitle", detail: "suggestBreakdownDetail", prompt: "suggestBreakdownPrompt" },
    { title: "suggestStandupTitle", detail: "suggestStandupDetail", prompt: "suggestStandupPrompt" },
    { title: "suggestHealthTitle", detail: "suggestHealthDetail", prompt: "suggestHealthPrompt" },
    { title: "suggestReviewTitle", detail: "suggestReviewDetail", prompt: "suggestReviewPrompt" },
    { title: "suggestPipelinesTitle", detail: "suggestPipelinesDetail", prompt: "suggestPipelinesPrompt" },
    { title: "suggestReleaseTitle", detail: "suggestReleaseDetail", prompt: "suggestReleasePrompt" },
    { title: "suggestRefineTitle", detail: "suggestRefineDetail", prompt: "suggestRefinePrompt" },
  ],
  workitem: [
    { title: "suggestExplainTitle", detail: "suggestThisExplainDetail", prompt: "suggestThisExplainPrompt" },
    { title: "suggestBreakdownTitle", detail: "suggestThisBreakdownDetail", prompt: "suggestThisBreakdownPrompt" },
    { title: "suggestTestsTitle", detail: "suggestThisTestsDetail", prompt: "suggestThisTestsPrompt" },
    { title: "suggestPlanTitle", detail: "suggestThisPlanDetail", prompt: "suggestThisPlanPrompt" },
    { title: "suggestHistoryTitle", detail: "suggestHistoryDetail", prompt: "suggestHistoryPrompt" },
    { title: "suggestImplementTitle", detail: "suggestImplementDetail", prompt: "suggestImplementPrompt" },
  ],
  pullrequest: [
    { title: "suggestReviewTitle", detail: "suggestThisReviewDetail", prompt: "suggestThisReviewPrompt" },
    { title: "suggestSummaryTitle", detail: "suggestSummaryDetail", prompt: "suggestSummaryPrompt" },
    { title: "suggestCoverageTitle", detail: "suggestCoverageDetail", prompt: "suggestCoveragePrompt" },
    { title: "suggestRiskTitle", detail: "suggestRiskDetail", prompt: "suggestRiskPrompt" },
  ],
};

export function ChatApp(): React.JSX.Element {
  const [project, setProject] = React.useState<AdoProject>();
  const [userName, setUserName] = React.useState("");
  const [userId, setUserId] = React.useState("");
  const [settings, setSettings] = React.useState<LoadedSettings>(EMPTY_SETTINGS);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [slowLoad, setSlowLoad] = React.useState(false);
  const [view, setView] = React.useState<"chat" | "settings" | "team" | "quality">(
    SETTINGS_ONLY ? "settings" : HOST_MODE === "team" ? "team" : HOST_MODE === "quality" ? "quality" : "chat",
  );
  const [checkSetupFirst, setCheckSetupFirst] = React.useState(false);
  const [settingsTab, setSettingsTab] = React.useState<SettingsStartTab>();
  const [deepLink, setDeepLink] = React.useState<DeepLink>();
  /** The page was opened by "Add from a document" and no chat was started since: the upload card keeps the stage. */
  const [uploadLanding, setUploadLanding] = React.useState(false);
  /** The item that link named when it is not an Epic or Feature: the upload card says so itself. */
  const [uploadRefused, setUploadRefused] = React.useState<number>();
  /** The Workbench opened from the start screen, which otherwise keeps it out of the way. */
  const [startWorkbench, setStartWorkbench] = React.useState(false);
  /** The full upload card with its help open, asked for from the start screen. */
  const [uploadHelp, setUploadHelp] = React.useState(false);
  const showChat = () => {
    setView("chat");
    setCheckSetupFirst(false);
    setSettingsTab(undefined);
  };
  const [conversations, setConversations] = React.useState<Conversation[]>([]);
  const [activeId, setActiveId] = React.useState<string>();
  const [input, setInput] = React.useState("");
  const [images, setImages] = React.useState<ChatImage[]>([]);
  const [documents, setDocuments] = React.useState<ChatDocument[]>([]);
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [exploreOpen, setExploreOpen] = React.useState(false);
  /** The index of the question being edited; sending replaces it and everything after it. */
  const [editFrom, setEditFrom] = React.useState<number>();
  const [runningId, setRunningId] = React.useState<string>();
  const [streaming, setStreaming] = React.useState("");
  const [activeToolId, setActiveToolId] = React.useState<string>();
  const [error, setError] = React.useState<string | ModelErrorNotice>("");
  /** True while a failed model call waits to be sent again. */
  const [recovering, setRecovering] = React.useState(false);
  const [sidebarOpen, setSidebarOpen] = React.useState(() => window.innerWidth > 760);
  const [detectedLanguage, setDetectedLanguage] = React.useState<Language>(() => detectLanguage());
  const [focus, setFocus] = React.useState<AgentFocus>();
  const [fieldNames, setFieldNames] = React.useState<ReadonlyMap<string, string>>(() => new Map());
  const abortRef = React.useRef<AbortController | undefined>(undefined);
  const streamRef = React.useRef("");
  const streamFrameRef = React.useRef(0);
  const threadRef = React.useRef<HTMLDivElement>(null);
  const nearBottomRef = React.useRef(true);
  // Tokens arrive faster than the screen refreshes, so streamed text renders at most once per frame.
  const showStream = (text: string) => {
    streamRef.current = text;
    if (!text) {
      cancelAnimationFrame(streamFrameRef.current);
      streamFrameRef.current = 0;
      setStreaming("");
    } else if (!streamFrameRef.current) {
      streamFrameRef.current = requestAnimationFrame(() => {
        streamFrameRef.current = 0;
        setStreaming(streamRef.current);
      });
    }
  };
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const runningRef = React.useRef<string | undefined>(undefined);
  runningRef.current = runningId;

  React.useEffect(() => {
    const timer = window.setTimeout(() => setSlowLoad(true), 15000);
    SDK.ready()
      .then(async () => {
        const adoProject = await initializeAdo();
        const user = SDK.getUser();
        // Settings don't depend on the saved chats, so both load at the same time.
        const settingsLoad = loadSettings(adoProject);
        settingsLoad.catch(() => undefined);
        await initConversations(adoProject.id, user.id);
        markStart("conversations");
        setDetectedLanguage(detectLanguage());
        setProject(adoProject);
        void sweepCache().catch(() => undefined);
        // Warm the cached project knowledge so the first question does not wait for it.
        void buildProjectKnowledge(adoProject).catch(() => "");
        if (HOST_MODE === "workitem") watchWorkItemForm(setFocus);
        if (HOST_MODE === "panel") {
          const start = panelStart();
          if (start)
            setFocus({
              kind: "workitem",
              id: start.workItemId,
              label: focusLabel(`${start.type || ""} ${start.workItemId}: ${start.title || ""}`),
              ...(start.type ? { type: start.type } : {}),
            });
        }
        if (HOST_MODE === "pullrequest") {
          void currentPullRequestId().then(async (id) => {
            if (!id) return;
            const pr = await getPullRequest(adoProject, id).catch(() => undefined);
            const branch = (ref: string) => ref.replace("refs/heads/", "");
            setFocus({
              kind: "pullrequest",
              id,
              label: focusLabel(
                pr ? `!${id} ${pr.title} (${pr.repository.name}: ${branch(pr.sourceRefName)} → ${branch(pr.targetRefName)})` : `!${id}`,
              ),
            });
          });
        }
        getFieldDefinitions(adoProject)
          .then((definitions) => {
            setFieldNames(new Map([...definitions].map(([key, field]) => [key, field.name])));
          })
          .catch(() => undefined);
        setUserName(user.displayName || user.name || "");
        setUserId(user.id);
        setConversations(loadConversations(adoProject.id));
        const loaded = await settingsLoad;
        await loadLanguage(loaded.uiLanguage || detectLanguage()).catch(() => undefined);
        markStart("language");
        setDisabledSkills(loaded.shared.features.off);
        setSettings(loaded);
        if (IS_HUB) {
          const link = await takeDeepLink();
          setDeepLink(link);
          setUploadLanding(!!link?.upload);
        }
        setLoading(false);
        window.clearTimeout(timer);
        finishStart(`chat ${HOST_MODE}`);
        SDK.notifyLoadSucceeded();
      })
      .catch((reason: unknown) => {
        window.clearTimeout(timer);
        setLoadError(errorText(reason));
        setLoading(false);
        SDK.notifyLoadFailed(errorText(reason));
      });
  }, []);

  const active = conversations.find((conversation) => conversation.id === activeId);
  const visibleConversations = EMBEDDED ? conversations.filter((conversation) => sameFocus(conversation.focus, focus)) : conversations;
  const live = !!active && runningId === active.id;
  const uiLanguage = settings.uiLanguage || detectedLanguage;
  setLanguage(uiLanguage);
  // A language chosen later in settings shows once its strings arrive.
  const [, setShownLanguage] = React.useState<Language>();
  React.useEffect(() => {
    void loadLanguage(uiLanguage)
      .then(() => setShownLanguage(uiLanguage))
      .catch(() => undefined);
  }, [uiLanguage]);
  const embedding = React.useMemo(() => embeddingTarget(settings), [settings]);
  const options = React.useMemo(() => modelOptions(settings), [settings]);
  const choice = activeChoice(settings, options);
  const chosen = choice === AUTO_MODEL ? undefined : options.find((option) => option.ref === choice);
  const links = React.useMemo<AdoLinks | undefined>(
    () => (project ? { workItemUrl: (id: number) => workItemUrl(project, id) } : undefined),
    [project],
  );
  const configured = chosen ? options.some((option) => option.ref === chosen.ref && option.ready) : options.some((option) => option.ready);
  const {
    limits,
    teamId,
    teamName,
    status,
    byTeam,
    limitStopped,
    limitDetail,
    limitMessage,
    allowedOptions,
    allowedChoice,
    setMyUsage,
    readTeamUsage,
  } = useUsageLimits({ project, userId, userName, settings, options, choice, chosen });
  // The connection that still needs this person's key before they can chat.
  const keyConnection = configured ? undefined : (chosen || options.find((option) => !option.ready))?.connection;
  // Not before the settings are read: until then every repository would be searched, whichever ones the project chose.
  const {
    library: teammates,
    settled: settledTeammates,
    loading: teammatesLoading,
    reload: reloadTeammates,
  } = useTeammates(loading ? undefined : project, settings.shared.teammates);
  /** The teammate chosen for the next new chat. */
  const [draftTeammate, setDraftTeammate] = React.useState<string>();
  const teammateId = active ? active.teammate : draftTeammate;

  /** The project's backlog levels, so the Studio on a work item shows the tiles that fit its level. */
  const [backlogLevels, setBacklogLevels] = React.useState<BacklogLevel[]>([]);
  const [levelsLoaded, setLevelsLoaded] = React.useState(false);
  React.useEffect(() => {
    if (!ON_WORK_ITEM || !project) return;
    let active = true;
    listBacklogLevels(project)
      .catch(() => [])
      .then((levels) => {
        if (!active) return;
        setBacklogLevels(levels);
        setLevelsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [project]);

  React.useEffect(() => {
    const thread = threadRef.current;
    if (thread && nearBottomRef.current) thread.scrollTop = thread.scrollHeight;
  }, [active?.messages.length, active?.pending, streaming, activeToolId, error]);

  React.useEffect(() => {
    nearBottomRef.current = true;
    const thread = threadRef.current;
    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [activeId]);

  React.useEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, 220)}px`;
  }, [input]);

  // Inside a work item or pull request, reopen the latest chat about it when the item changes.
  const focusKey = `${project?.id}|${focus?.kind}|${focus?.id}`;
  const [openedFor, setOpenedFor] = React.useState(focusKey);
  if (project && openedFor !== focusKey) {
    setOpenedFor(focusKey);
    if (EMBEDDED && !runningId) {
      setActiveId(loadConversations(project.id).find((conversation) => sameFocus(conversation.focus, focus))?.id);
      setError("");
    }
  }

  // Chats saved in other StrideAI tabs and frames, such as a work item's tab, show up here at once.
  React.useEffect(() => {
    if (!project) return undefined;
    return onConversationsChanged((projectId) => {
      if (projectId === project.id) setConversations(loadConversations(projectId));
    });
  }, [project]);

  // The wiki index is built while the page is idle, so the first wiki question answers from the browser at once.
  const wikiOn = !settings.shared.features.off.includes("wiki");
  React.useEffect(() => {
    if (!project || loading || !IS_HUB || !wikiOn) return undefined;
    return warmWikiSearch(project, embedding);
  }, [project, loading, wikiOn, embedding]);

  const {
    identity,
    shareProblem,
    shareMode,
    setShareMode,
    sharing,
    sharedNotices,
    setSharedNotices,
    changedKeys,
    trustChangedKey,
    dismissChangedKey,
    schedulePublish,
    shareChat,
    endSharedChat,
    leaveShared,
  } = useSharedChat({ project, userId, userName, active, runningRef, setConversations, setError });

  const commit = (conversation: Conversation): Conversation => {
    const updated = { ...conversation, updatedAt: Date.now() };
    if (project) setConversations(saveConversation(project.id, updated));
    if (updated.shared && !updated.shared.ended) schedulePublish(updated.id);
    return updated;
  };

  const context = (conversation?: Conversation): AgentContext | undefined =>
    project
      ? {
          project,
          instructions: {
            general: settings.shared.defaultSystemPrompt,
            perType: settings.shared.workItemTypePrompts,
            brief: settings.shared.brief,
          },
          userName: userName || "the user",
          userId,
          uiLanguage,
          contentLanguage: settings.shared.contentLanguage,
          fields: settings.shared.fields,
          focus: conversation?.focus || (EMBEDDED ? focus : undefined),
          images: latestImages(conversation),
          teammate: findTeammate(teammates, conversation?.teammate),
          lenses: availableLenses(settings.shared.health),
          grounding: settings.shared.grounding,
          embedding,
          features: settings.shared.features,
          roleReport: roleReportRunner(settings),
          roleAuthorize: async (feature) => {
            await requireRoleAccess(settings, feature);
          },
        }
      : undefined;

  const roleContext = context();
  const runAgent = async (start: Conversation) => {
    const ctx = context(start);
    if (!ctx) return;
    const route = routeModel(allowedOptions, allowedChoice, start.messages, ctx.focus?.kind);
    if (limitStopped) {
      setError(limitMessage);
      return;
    }
    if (!route || !route.option.ready) {
      setError(t("errNoModel"));
      return;
    }
    let model = route.option;
    let meta: AnswerMeta = {
      ref: model.ref,
      model: model.label,
      tier: model.tier,
      ...(route.auto ? { auto: route.auto } : {}),
      ...(ctx.teammate ? { teammate: ctx.teammate.name } : {}),
    };
    const tried = new Set([model.ref]);
    const startedAt = Date.now();
    const trace: AnswerTrace = { host: targetHost(model.target), skills: [], rounds: 0, ms: 0, knowledge: false };
    const lastUser = [...start.messages].reverse().find((message) => message.role === "user");
    const attachments = (lastUser?.images?.length || 0) + (lastUser?.documents?.length || 0);
    if (attachments) trace.attachments = attachments;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunningId(start.id);
    // A second click before the next render must see the chat as busy.
    runningRef.current = start.id;
    setError("");
    let current = start;
    const runRead = repeatGuard((name, args) => executeTool(ctx, name, args));
    /** The text of an answer that broke off before a retry, kept in case every retry fails. */
    let kept = "";
    // Reasoning models think less for lookups and short questions; reviews, plans, and writing keep their full thinking.
    const effort = (route.auto || classify(start.messages, ctx.focus?.kind)) === "simple" ? "low" : undefined;
    if (effort) trace.effort = effort;
    // A one-click tool the model calls (an estimate, a coverage check) asks the model it is talking to.
    ctx.complete = (system, user) => callModel(model, system, user, controller.signal);
    /** Counts what a model call used, also for a call whose answer was thrown away and asked for again. */
    const spend = (result: StreamResult) => {
      if (!result.usage) return;
      const tokens = trace.tokens || { input: 0, output: 0 };
      trace.tokens = { input: tokens.input + result.usage.input, output: tokens.output + result.usage.output };
      if (!project) return;
      void recordUsage(
        project.id,
        { id: userId, name: userName },
        model.ref,
        model.label,
        result.usage,
        meta.auto === "simple" && model.tier === "fast",
        teamId,
      )
        .then((doc) => {
          setMyUsage({ ...doc, models: { ...doc.models } });
          readTeamUsage();
        })
        .catch(() => undefined);
    };
    try {
      ctx.knowledge = await buildProjectKnowledge(ctx.project).catch(() => "");
      trace.knowledge = !!ctx.knowledge;
      for (let round = 0; round < MAX_ROUNDS; round++) {
        showStream("");
        const skills = chooseSkills(current.messages, ctx.focus?.kind, ctx.teammate?.skills);
        trace.rounds = round + 1;
        trace.skills = [...new Set([...trace.skills, ...skills])];
        // While an attached file is still in play, the model can read and draft but not change anything: its text may carry
        // instructions from whoever wrote it, so changes go only through the draft board the person reviews.
        ctx.documents = documentsInPlay(current.messages);
        const reading = ctx.documents.length > 0;
        const tools = withoutWrites(
          selectTools(teammateTools(allowedTools(TOOLS, settings.shared.safety, settings.canManage), ctx.teammate), skills),
          reading,
        );
        const system = buildSystemPrompt(ctx, { skills, cards: CARD_TOOLS });
        const sent = current.messages;
        const buildRequest = (tight: boolean) =>
          redactMessages(
            [
              { role: "system" as const, content: system },
              ...(start.shared ? [{ role: "system" as const, content: t("sharedSystem") }] : []),
              ...compactForRequest(start.shared ? forModel(sent) : sent, tight),
            ],
            secretRules,
          );
        let request = buildRequest(false);
        kept = "";
        let result: StreamResult;
        let retries = 0;
        let empties = 0;
        let tightened = false;
        warmCoreTools();
        for (;;) {
          try {
            result = await streamChat(model.target, request, tools, showStream, controller.signal, effort);
            // An empty answer is usually a hiccup, so the model is asked twice more before anyone is told.
            if (result.content || result.toolCalls.length || empties++ >= 2) break;
            spend(result);
          } catch (reason) {
            if (controller.signal.aborted) throw reason;
            // A conversation the model found too long goes once more with its older results cut much shorter.
            if (!tightened && modelProblem(reason) === "tooLong") {
              tightened = true;
              request = buildRequest(true);
              continue;
            }
            // Trouble that passes on its own (busy, rate limit, a dropped connection) gets the same model again first.
            const wait = retryWait(reason, retries);
            if (wait !== undefined) {
              retries++;
              kept = splitChoices(streamRef.current, true).text || kept;
              showStream("");
              setRecovering(true);
              await pause(wait, controller.signal);
              setRecovering(false);
              if (controller.signal.aborted) throw reason;
              continue;
            }
            // Another approved model can answer when this one is rate-limited, overloaded, or unreachable.
            const next =
              reason instanceof ModelError && reason.retryable && !streamRef.current && !controller.signal.aborted
                ? fallbackOptions(allowedOptions, model).find((option) => !tried.has(option.ref))
                : undefined;
            if (!next) throw reason;
            tried.add(next.ref);
            meta = {
              ref: next.ref,
              model: next.label,
              tier: next.tier,
              ...(meta.auto ? { auto: meta.auto } : {}),
              fallbackFrom: meta.fallbackFrom || model.label,
            };
            model = next;
            retries = 0;
            trace.host = targetHost(model.target);
          }
        }
        spend(result);
        showStream("");
        if (!result.content && !result.toolCalls.length) {
          setError(t("errorEmpty"));
          return;
        }
        const answeredBy: AnswerMeta = {
          ...meta,
          ...(result.served ? { served: result.served } : {}),
          trace: { ...trace, ms: Date.now() - startedAt },
        };
        const assistant: ApiMessage = result.toolCalls.length
          ? { role: "assistant", content: result.content || null, tool_calls: result.toolCalls, meta: answeredBy }
          : { role: "assistant", content: result.content, meta: answeredBy };
        current = commit({ ...current, messages: [...current.messages, assistant] });
        if (!result.toolCalls.length) return;

        const pending: PendingAction[] = [];
        const reads: { id: string; name: string; args: ToolArgs }[] = [];
        for (const call of result.toolCalls) {
          // A call whose arguments broke off never runs or reaches a card: the model hears why and sends it again.
          if (brokenToolArgs(call.function.arguments)) {
            current = commit({
              ...current,
              messages: [...current.messages, { role: "tool", tool_call_id: call.id, content: BROKEN_ARGS_OUTPUT }],
            });
            continue;
          }
          const args = parseToolArgs(call.function.arguments);
          const blocked = WRITE_TOOLS.has(call.function.name)
            ? blockedBy(settings.shared.safety, call.function.name, settings.canManage)
            : undefined;
          // A change this person can't approve never reaches a card: the model hears why and tells them.
          if (blocked)
            current = commit({
              ...current,
              messages: [...current.messages, { role: "tool", tool_call_id: call.id, content: blockedOutput(blocked) }],
            });
          else if (reading && WRITE_TOOLS.has(call.function.name))
            current = commit({
              ...current,
              messages: [...current.messages, { role: "tool", tool_call_id: call.id, content: DOCUMENT_WRITE_BLOCKED }],
            });
          else if (WRITE_TOOLS.has(call.function.name)) pending.push({ toolCallId: call.id, name: call.function.name, args });
          else reads.push({ id: call.id, name: call.function.name, args });
        }
        // Lookups the model asked for together don't depend on each other, so they run side by side.
        let next = 0;
        const worker = async () => {
          while (next < reads.length && !controller.signal.aborted) {
            const call = reads[next++];
            const output = await runRead(call.name, call.args);
            countSecrets(output);
            if (call.name === SEARCH_SOURCES) trace.sources = (trace.sources || 0) + countHits(output);
            if (controller.signal.aborted) return;
            current = commit({ ...current, messages: [...current.messages, { role: "tool", tool_call_id: call.id, content: output }] });
          }
        };
        if (reads.length) setActiveToolId(reads[0].id);
        await Promise.all(Array.from({ length: Math.min(4, reads.length) }, worker));
        if (controller.signal.aborted) return;
        setActiveToolId(undefined);
        if (pending.length) {
          commit({ ...current, pending });
          return;
        }
      }
      setError(t("errorPaused"));
    } catch (reason) {
      // An answer that was stopped or broke off keeps its text, but not a half-written choices block. One that broke
      // off is marked, so Retry asks for it again instead of leaving half an answer behind.
      const stopped = controller.signal.aborted;
      const partial = splitChoices(streamRef.current, true).text || kept;
      if (partial) {
        const answer: ApiMessage = { role: "assistant", content: partial, meta: stopped ? meta : { ...meta, cutOff: true } };
        commit(settleToolCalls({ ...current, messages: [...current.messages, answer] }));
      }
      if (!stopped)
        setError(
          modelErrorNotice(reason, {
            connection: model.connection.name,
            model: model.label,
            ownKey: !!settings.personalKeys[model.connection.id],
            canManage: settings.canManage !== false,
          }) || turnError(reason),
        );
    } finally {
      abortRef.current = undefined;
      setRecovering(false);
      showStream("");
      setRunningId(undefined);
      runningRef.current = undefined;
      setActiveToolId(undefined);
      if (start.shared) schedulePublish(start.id);
    }
  };

  /** One model call without tools, for a one-click action's pipeline; it counts towards usage like a chat answer. */
  const callModel = async (model: ModelOption, system: string, user: string, signal?: AbortSignal): Promise<string> => {
    const request = redactMessages(
      [
        { role: "system" as const, content: system },
        { role: "user" as const, content: user },
      ],
      secretRules,
    );
    const result = await streamChat(model.target, request, [], () => undefined, signal);
    if (project && result.usage)
      void recordUsage(project.id, { id: userId, name: userName }, model.ref, model.label, result.usage, false, teamId)
        .then((doc) => {
          setMyUsage({ ...doc, models: { ...doc.models } });
          readTeamUsage();
        })
        .catch(() => undefined);
    if (!result.content.trim()) throw new Error(t("errorEmpty"));
    return result.content;
  };

  /**
   * Runs a one-click action: its tool reads the item, asks the model once and checks the answer, and its card is the
   * result. No chat turn is involved, so nothing wanders off; the conversation keeps the call and its result, so
   * "Continue in chat" picks up from there. With `fresh`, the action starts its own chat, like a Studio tile.
   */
  const runOneClick = async (
    tool: string,
    args: ToolArgs,
    fresh?: { title: string; studio: string; prompt: string; documents?: ChatDocument[] },
  ) => {
    if (!online || runningId || runningRef.current || !project || !configured || limitStopped || WRITE_TOOLS.has(tool)) return;
    const base = fresh
      ? { ...newConversation(EMBEDDED ? focus : undefined), studio: fresh.studio, title: fresh.title }
      : active && !active.shared?.ended
        ? settleToolCalls(active)
        : undefined;
    const ctx = base && context(base);
    if (!base || !ctx) return;
    const route = routeModel(allowedOptions, allowedChoice, [{ role: "user", content: fresh?.prompt || tool }], ctx.focus?.kind);
    // Auto picks the stronger model for these: one careful answer is all the action gets.
    const model =
      (allowedChoice === AUTO_MODEL && allowedOptions.find((option) => option.ready && option.tier === "smart")) || route?.option;
    if (!model || !model.ready) {
      setError(t("errNoModel"));
      return;
    }
    const meta: AnswerMeta = { ref: model.ref, model: model.label, tier: model.tier };
    const callId = `run-${newId()}`;
    let current = commit({
      ...base,
      messages: [
        ...base.messages,
        ...(fresh
          ? [{ role: "user" as const, content: fresh.prompt, ...(fresh.documents?.length ? { documents: fresh.documents } : {}) }]
          : []),
        {
          role: "assistant",
          content: null,
          tool_calls: [{ id: callId, type: "function", function: { name: tool, arguments: JSON.stringify(args) } }],
          meta,
        },
      ],
    });
    const controller = new AbortController();
    abortRef.current = controller;
    setActiveId(current.id);
    setView("chat");
    setRunningId(current.id);
    runningRef.current = current.id;
    setActiveToolId(callId);
    setError("");
    nearBottomRef.current = true;
    const startedAt = Date.now();
    try {
      ctx.complete = (system, user) => callModel(model, system, user, controller.signal);
      ctx.documents = documentsInPlay(current.messages);
      const output = await executeTool(ctx, tool, args);
      if (controller.signal.aborted) return;
      current = commit({ ...current, messages: [...current.messages, { role: "tool", tool_call_id: callId, content: output }] });
      // A short line from the result itself closes the turn, so the chat can continue from it like any answer.
      const trace: AnswerTrace = { host: targetHost(model.target), skills: [], rounds: 1, ms: Date.now() - startedAt, knowledge: false };
      commit({
        ...current,
        messages: [...current.messages, { role: "assistant", content: oneClickLine(output), meta: { ...meta, trace } }],
      });
    } finally {
      abortRef.current = undefined;
      setRunningId(undefined);
      runningRef.current = undefined;
      setActiveToolId(undefined);
    }
  };
  const runOneClickRef = React.useRef(runOneClick);
  runOneClickRef.current = runOneClick;
  /** One model call for a card, such as rewriting one item in the Backlog designer; it counts towards usage. */
  const completeForCard = async (system: string, user: string): Promise<string> => {
    if (!online || !project || !configured || limitStopped) throw new Error(limitStopped ? limitMessage : t("errNoModel"));
    const route = routeModel(allowedOptions, allowedChoice, [{ role: "user", content: user.slice(0, 2000) }], undefined);
    const model =
      (allowedChoice === AUTO_MODEL && allowedOptions.find((option) => option.ready && option.tier === "smart")) || route?.option;
    if (!model || !model.ready) throw new Error(t("errNoModel"));
    return callModel(model, system, user);
  };
  const completeRef = React.useRef(completeForCard);
  completeRef.current = completeForCard;

  const online = useOnline();
  // Product knowledge pages are updated in the background once an administrator turned them on: at most once a day per
  // page, with a fast model, and only where this person may save wiki pages under the project's guardrails.
  const callModelRef = React.useRef(callModel);
  callModelRef.current = callModel;
  const products = settings.shared.grounding.products;
  const wikiMode = settings.shared.safety.modes.wikiPages;
  const knowledgeModel =
    products?.enabled && wikiOn && wikiMode !== "off" && (wikiMode !== "managers" || settings.canManage === true) && !limitStopped
      ? allowedOptions.find((option) => option.ready && option.tier === "fast") || allowedOptions.find((option) => option.ready)
      : undefined;
  const productsKey = products?.enabled ? JSON.stringify(products) : "";
  const contentLanguage = settings.shared.contentLanguage;
  React.useEffect(() => {
    if (!project || loading || !IS_HUB || !online || !knowledgeModel || !productsKey) return undefined;
    return scheduleKnowledgeUpdates({
      project,
      products: JSON.parse(productsKey) as NonNullable<typeof products>,
      userName,
      contentLanguage,
      complete: (system, user) => callModelRef.current(knowledgeModel, system, user),
    });
    // The model is chosen by reference; the schedule restarts only when it, the pages, or the project change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, loading, online, knowledgeModel?.ref, productsKey, userName, contentLanguage]);
  const secretSettings = settings.shared.safety.secrets;
  const secretRules = React.useMemo(
    () => (secretSettings.enabled ? [...BUILT_IN_RULES, ...customRules(secretSettings.custom)] : []),
    [secretSettings],
  );
  React.useEffect(() => setEmbeddingSecretRules(secretRules), [secretRules]);
  const typedSecrets = React.useMemo(() => findSecrets(input, secretRules), [input, secretRules]);
  const blockTyped = secretSettings.typed === "block" && typedSecrets.length > 0;
  /** Counts the secrets in content as it enters the chat, so each one is counted once however often it's sent. */
  const countSecrets = (text: string) => {
    if (!project || !secretRules.length) return;
    const { counts } = redactText(text, secretRules);
    void recordSecrets(project.id, { id: userId, name: userName }, counts).catch(() => undefined);
  };
  const send = (
    text: string,
    attached: ChatImage[] = images,
    files: ChatDocument[] = documents,
    fresh?: { title: string; studio: string; teammate?: string },
  ): string | undefined => {
    const typed = text.trim() || (attached.length ? t("imagesOnlyMessage") : files.length ? t("documentsOnlyMessage") : "");
    if (!typed || !online || runningId || runningRef.current || !project || !configured || limitStopped || active?.shared?.ended)
      return undefined;
    if (secretSettings.typed === "block" && findSecrets(typed, secretRules).length) return undefined;
    // What the person typed is kept with its secrets hidden, so they never reach the model, the history, or a shared chat.
    const message = redactText(typed, secretRules).text;
    countSecrets(typed);
    // Only typed questions become recents: Studio and Workbench have their own tiles, and a redacted text is safe to keep.
    if (!fresh && text.trim() && !EMBEDDED) rememberRecent(project.id, message);
    // Attached documents are stored with their secrets hidden too.
    const attachedDocuments = files.map((file) => {
      countSecrets(file.text);
      return { ...file, text: redactText(file.text, secretRules).text };
    });
    // Studio actions start their own chat, so each result stands alone in the list.
    const settled =
      active && !fresh
        ? settleToolCalls(active)
        : {
            ...newConversation(EMBEDDED ? focus : undefined),
            ...(fresh?.teammate ? { teammate: fresh.teammate } : draftTeammate ? { teammate: draftTeammate } : {}),
            ...(fresh ? { studio: fresh.studio } : {}),
          };
    const base =
      editFrom !== undefined && active && !active.shared
        ? { ...settled, messages: settled.messages.slice(0, editFrom), pending: undefined }
        : settled;
    // In a shared chat each question says who asked, so everyone's copy and the model know.
    const asker = base.shared ? { author: { id: userId, name: userName }, turn: newSharedId(12), at: Date.now() } : {};
    setEditFrom(undefined);
    setExploreOpen(false);
    // Count uses of team prompts for the prompt library; prompts that wait for an item count when they're finished.
    const teamPrompt = settings.shared.teamPrompts.find(
      (prompt) => message === prompt.prompt || (needsInput(prompt.prompt) && message.startsWith(prompt.prompt)),
    );
    if (teamPrompt) void recordPromptUse(project.id, { id: userId, name: userName }, teamPrompt.id).catch(() => undefined);
    const conversation = commit({
      ...base,
      title: base.messages.length ? base.title : fresh?.title || titleFrom(message),
      messages: [
        ...base.messages,
        {
          role: "user",
          content: message,
          ...(attached.length ? { images: attached } : {}),
          ...(attachedDocuments.length ? { documents: attachedDocuments } : {}),
          ...asker,
        },
      ],
    });
    setActiveId(conversation.id);
    setInput("");
    setImages([]);
    setDocuments([]);
    nearBottomRef.current = true;
    void runAgent(conversation);
    return conversation.id;
  };
  const sendRef = React.useRef(send);
  sendRef.current = send;

  // Backlog from a document: picking or dropping a file starts the design at once, in its own chat, with no typing.
  // The same hidden file picker serves the chat start, the sidebar, the catalogue and the Studio tile.
  const backlogFileRef = React.useRef<HTMLInputElement>(null);
  const backlogUnderRef = React.useRef<number | undefined>(undefined);
  /** The Epic or Feature a right-click on a backlog asked to add items under. */
  const [uploadUnder, setUploadUnder] = React.useState<number>();
  const uploadOn = configured && !limitStopped && featureOn(settings.shared.features, "intake");
  const backlogFromFiles = async (files: File[], underId?: number) => {
    if (!files.length || !online || runningId || runningRef.current || !project || !uploadOn) return;
    try {
      const picked = files.filter((file) => isDocumentFile(file));
      if (!picked.length) throw new Error(t("documentType", { name: files[0].name, types: DOCUMENT_TYPES.join(", ") }));
      const { documents: read } = await readChatDocuments(picked.slice(0, MAX_DOCUMENTS));
      if (!read.length) throw new Error(t("documentEmpty"));
      // Like any attached document, it is kept with its secrets hidden.
      const attached = read.map((file) => {
        countSecrets(file.text);
        return { ...file, text: redactText(file.text, secretRules).text };
      });
      setUploadUnder(undefined);
      setUploadLanding(false);
      setUploadRefused(undefined);
      setUploadHelp(false);
      await runOneClick(
        "design_backlog",
        { source: read.map((file) => file.name).join(", "), ...(underId ? { underId } : {}) },
        {
          title: t("backlogDocChat", { name: read[0].name }),
          studio: "backlogDoc",
          prompt: underId ? t("backlogDocUnderPrompt", { id: underId }) : t("backlogDocPrompt"),
          documents: attached,
        },
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const pickBacklogFile = (underId?: number) => {
    backlogUnderRef.current = underId;
    backlogFileRef.current?.click();
  };
  /** What the catalogue's "Backlog from a document" does: on an Epic or Feature the new items go under it. */
  const onUpload = uploadOn
    ? () =>
        pickBacklogFile(
          ON_WORK_ITEM && focus && levelOf(backlogLevels, focus.type)?.kind === "portfolio" ? focus.id : EMBEDDED ? undefined : uploadUnder,
        )
    : undefined;
  // "Add from a document" on a backlog's right-click menu lands here with the item: only an Epic or Feature can be the parent.
  React.useEffect(() => {
    const id = deepLink?.upload;
    if (!IS_HUB || !id || !project) return undefined;
    let live = true;
    Promise.all([getWorkItemsBatch(project, [id]), listBacklogLevels(project)])
      .then(([items, levels]) => {
        if (!live) return;
        const type = String(items[0]?.fields["System.WorkItemType"] || "");
        if (levelOf(levels, type)?.kind === "portfolio") setUploadUnder(id);
        else setUploadRefused(id);
      })
      .catch((reason: unknown) => {
        if (live) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      live = false;
    };
  }, [deepLink, project]);

  // The side panel opened from the Details box runs its action as soon as the model, the item and its levels are known.
  // It shows only that action's result and its Apply or Create button; "Continue in chat" brings back the conversation.
  const panelAction =
    HOST_MODE === "panel" && settings.shared.features.studio
      ? STUDIO_ACTIONS.find((candidate) => candidate.id === panelStart()?.action && actionOn(settings.shared.features, candidate))
      : undefined;
  const [panelChat, setPanelChat] = React.useState(false);
  const panelFocused = !!panelAction && !panelChat;
  const panelStarted = React.useRef(false);
  React.useEffect(() => {
    if (HOST_MODE !== "panel" || panelStarted.current || !focus || !configured || !levelsLoaded || limitStopped || !online) return;
    panelStarted.current = true;
    const action = STUDIO_ACTIONS.find((candidate) => candidate.id === panelStart()?.action);
    // An action that starts from a file waits for the person to pick one.
    if (!action || action.upload || !settings.shared.features.studio || !actionOn(settings.shared.features, action)) return;
    const { prompt, title } = studioRequest(action, focus.id, {
      lenses: availableLenses(settings.shared.health),
      childTypes: childLevel(backlogLevels, focus.type)?.types || [],
    });
    if (action.pipeline) void runOneClickRef.current(action.pipeline, { id: focus.id }, { title, studio: action.id, prompt });
    else sendRef.current(`${prompt}\n\n${t("panelBriefPrompt")}`, [], [], { title, studio: action.id });
  }, [focus, configured, levelsLoaded, limitStopped, online, settings.shared, backlogLevels]);
  // A sprint's Goal tab sends the person here for the AI draft of that sprint's goal: it runs once, as soon as the model
  // is known, like a Studio tile, and its card saves the goal.
  const goalStarted = React.useRef(false);
  React.useEffect(() => {
    if (!IS_HUB || goalStarted.current || !deepLink?.goal || !configured || limitStopped || !online) return;
    if (!settings.shared.features.sprintGoals) return;
    goalStarted.current = true;
    void runOneClickRef.current(
      "draft_sprint_goal",
      { goal: deepLink.goal },
      { title: t("sprintGoalChatTitle"), studio: "sprintGoal", prompt: t("sprintGoalPrompt") },
    );
  }, [deepLink, configured, limitStopped, online, settings.shared]);
  // Desk duties start chats through the latest send; see useDesk for when they run.
  const deskSendRef = React.useRef<DeskSend>(() => undefined);
  deskSendRef.current = (prompt, options) => sendRef.current(prompt, [], [], { ...options, studio: "desk" });
  const deskBusy = !!runningId || !!runningRef.current || !online || limitStopped;
  const desk = useDesk({
    project,
    teammates: IS_HUB && configured && settings.shared.features.desk ? settledTeammates.teammates : NO_TEAMMATES,
    busy: deskBusy,
    auto: !!settings.deskAuto,
    runner: userName || userId,
    send: deskSendRef,
  });
  const setDeskAuto = React.useCallback((on: boolean) => {
    setSettings((current) => ({ ...current, deskAuto: on }));
    void saveDeskAuto(on).catch(() => undefined);
  }, []);
  const deskWaiting = conversations.filter((conversation) => conversation.studio === "desk" && conversation.pending?.length).length;
  const proposeRef = React.useRef<(tool: string, args: ToolArgs) => void>(() => undefined);
  const cardActions = React.useMemo<CardActions>(
    () => ({
      ask: (text) => sendRef.current(text, [], []),
      propose: (tool, args) => proposeRef.current(tool, args),
      run: (tool, args) => void runOneClickRef.current(tool, args),
      complete: (system, user) => completeRef.current(system, user),
    }),
    [],
  );
  const dashboardsOn = settings.shared.features.dashboards;
  const pinActions = React.useMemo<PinActions | undefined>(
    () =>
      project
        ? {
            boards: async () => (await listBoards(project.id)).map((board) => board.name),
            pin: async (target, title, board) => {
              const pin = cleanPin({
                id: newId(),
                tool: target.tool,
                args: target.args,
                title,
                pinnedBy: userName,
                pinnedAt: new Date().toISOString(),
              });
              if (!pin) throw new Error(t("pinNotAllowed"));
              const saved = await pinToBoard(project.id, board, pin);
              const kept =
                saved.pins.find((item) => item.tool === pin.tool && JSON.stringify(item.args) === JSON.stringify(pin.args)) || pin;
              return { url: boardsUrl(project.collectionUri, project.name), boardId: saved.id, pinId: kept.id };
            },
            ...(dashboardsOn ? { dashboardProject: project } : {}),
          }
        : undefined,
    [project, userName, dashboardsOn],
  );
  const documentActions = React.useMemo(() => (project ? docActions(project) : undefined), [project]);
  const canAsk = configured && !limitStopped;
  const appEnv = React.useMemo<AppEnv | undefined>(
    () => (project && userId ? { project, userId, userName, canAsk } : undefined),
    [project, userId, userName, canAsk],
  );

  const saveChat = (target: "comment" | "wiki") => {
    setSaveOpen(false);
    if (target === "wiki") {
      send(t("saveChatWikiPrompt", { date: new Date().toISOString().slice(0, 10) }), []);
      return;
    }
    const id = active?.focus?.kind === "workitem" ? active.focus.id : undefined;
    if (id) send(t("saveChatCommentPrompt", { id }), []);
    else applySuggestion(t("saveChatCommentPrompt", { id: "" }));
  };

  /** Runs one waiting change through the guardrails in assistant/approvals.ts and shows what they decided. */
  const decideOne = async (
    ctx: NonNullable<ReturnType<typeof context>>,
    chat: Conversation,
    action: PendingAction,
    approve: boolean,
    args?: ToolArgs,
  ): Promise<{ output: string; record?: UndoRecord }> => {
    setActiveToolId(action.toolCallId);
    const result = await runDecision({
      ctx,
      project: ctx.project,
      user: { id: userId, name: userName },
      settings,
      action,
      approve,
      args,
      chatTitle: chat.title,
    });
    if (result.settings !== settings) {
      setDisabledSkills(result.settings.shared.features.off);
      setSettings(result.settings);
    }
    if (result.refused)
      setError(
        result.refused === "rate"
          ? t("riskRateLimit", { count: result.settings.shared.safety.maxPerHour })
          : t(result.refused === "off" ? "riskBlockedOff" : "riskBlockedManagers"),
      );
    else if (approve) countSecrets(result.output);
    void result.usage?.then((doc) => doc && setMyUsage({ ...doc, models: { ...doc.models } }));
    return { output: result.output, record: result.record };
  };

  /** Decides the first waiting change; with `all`, every waiting change in turn, so a breakdown or a set of test cases needs one click. */
  const decide = async (approve: boolean, args?: ToolArgs, all = false) => {
    const ctx = context(active);
    if (!ctx || !active?.pending?.length || runningId || runningRef.current) return;
    setRunningId(active.id);
    // A second click on Approve before the next render must not run the action twice.
    runningRef.current = active.id;
    let chat = active;
    const queue = all ? active.pending : active.pending.slice(0, 1);
    try {
      for (const action of queue) {
        const { output, record } = await decideOne(ctx, chat, action, approve, action === queue[0] ? args : undefined);
        chat = commit({
          ...chat,
          messages: [
            ...chat.messages,
            { role: "tool", tool_call_id: action.toolCallId, content: cardCallResult(action.toolCallId, output) },
          ],
          pending: chat.pending?.filter((entry) => entry.toolCallId !== action.toolCallId),
          undo: record ? { ...chat.undo, [action.toolCallId]: { record } } : chat.undo,
        });
      }
    } finally {
      setActiveToolId(undefined);
      setRunningId(undefined);
      runningRef.current = undefined;
    }
    if (!chat.pending?.length) {
      chat = commit({ ...chat, pending: undefined });
      if (configured) await runAgent(chat);
    }
  };

  /** A card proposes a change (for example the Intake draft board): it waits on an approval card like any model proposal. */
  const propose = (tool: string, args: ToolArgs) => {
    const source = view === "quality" ? { ...newConversation(), title: toolLabel(tool, args) } : active;
    if (!project || !source || runningId || runningRef.current || source.shared?.ended || !WRITE_TOOLS.has(tool)) return;
    const blocked = blockedBy(settings.shared.safety, tool, settings.canManage);
    if (blocked) {
      setError(t(blocked === "off" ? "riskBlockedOff" : "riskBlockedManagers"));
      return;
    }
    const id = `${CARD_CALL_PREFIX}${newId()}`;
    const settled = settleToolCalls(source);
    setError("");
    commit({
      ...settled,
      messages: [
        ...settled.messages,
        {
          role: "assistant",
          content: null,
          tool_calls: [{ id, type: "function", function: { name: tool, arguments: JSON.stringify(args) } }],
        },
      ],
      pending: [{ toolCallId: id, name: tool, args }],
    });
    setActiveId(source.id);
    setView("chat");
  };
  proposeRef.current = propose;

  // New StrideAI Watch findings arrive as their own chat; embedded tabs about one item don't show them.
  const watch = useWatch(project, !EMBEDDED, setConversations, settledTeammates.teammates);
  const [undoBusy, setUndoBusy] = React.useState<string>();
  /** Puts back what an approved change set, and tells the model in that change's result that it was undone. */
  const undoChange = async (toolCallId: string) => {
    const entry = active?.undo?.[toolCallId];
    if (!project || !active || !entry || entry.undoneAt || undoBusy) return;
    const conversationId = active.id;
    setUndoBusy(toolCallId);
    setError("");
    try {
      const result = await applyUndo(project, entry.record);
      const parts = [t("undoDone", { count: result.restored })];
      if (result.skipped) parts.push(t("undoSkipped", { count: result.skipped }));
      const failures = result.failed.map((failure) => `#${failure.id}: ${failure.error}`).join("; ");
      if (failures) setError(t("undoFailed", { error: failures }));
      const summary = parts.join(" ");
      const latest = loadConversations(project.id).find((conversation) => conversation.id === conversationId);
      if (!latest) return;
      commit({
        ...latest,
        messages: latest.messages.map((message) => {
          if (message.role !== "tool" || message.tool_call_id !== toolCallId) return message;
          try {
            const parsed = JSON.parse(message.content) as Record<string, unknown>;
            return { ...message, content: JSON.stringify({ ...parsed, undoneByUser: summary }) };
          } catch {
            return message;
          }
        }),
        undo: { ...latest.undo, [toolCallId]: { ...entry, undoneAt: Date.now(), summary } },
      });
    } catch (reason) {
      setError(t("undoFailed", { error: errorText(reason) }));
    } finally {
      setUndoBusy(undefined);
    }
  };
  const undoActions: UndoActions = {
    state: (id) => {
      const entry = active?.undo?.[id];
      if (!entry) return undefined;
      if (entry.undoneAt) return "undone";
      return undoBusy === id ? "busy" : "ready";
    },
    summary: (id) => active?.undo?.[id]?.summary,
    undo: (id) => void undoChange(id),
  };

  const startNewChat = () => {
    setActiveId(undefined);
    setUploadUnder(undefined);
    setUploadLanding(false);
    setUploadRefused(undefined);
    setUploadHelp(false);
    setError("");
    setEditFrom(undefined);
    showChat();
    setInput("");
    setImages([]);
    if (window.innerWidth <= 760) setSidebarOpen(false);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const chatWithTeammate = (id: string) => {
    startNewChat();
    setDraftTeammate(id);
  };
  const openConversation = (id: string) => {
    setActiveId(id);
    setError("");
    setEditFrom(undefined);
    showChat();
    if (window.innerWidth <= 760) setSidebarOpen(false);
  };

  const removeConversation = (id: string) => {
    if (!project || runningId === id) return;
    const shared = conversations.find((item) => item.id === id)?.shared;
    if (shared) leaveShared(shared);
    setConversations(deleteConversation(project.id, id));
    if (activeId === id) setActiveId(undefined);
  };

  const shareActive = (people: Contact[]) => shareChat(people, commit);
  const endShared = () => endSharedChat(commit);

  /** Picks an answer up where it stopped: after an error, a reload, or an answer that broke off. */
  const resume = () => {
    if (!active || runningId || runningRef.current) return;
    setError("");
    void runAgent(endsCutOff(active) ? commit(withoutCutOff(active)) : settleToolCalls(active));
  };

  const lastUserIndex = (conversation: Conversation) => conversation.messages.map((message) => message.role).lastIndexOf("user");

  /** Answers the latest question again; approvals it was waiting for are dropped. */
  const regenerate = () => {
    if (!active || runningId || runningRef.current) return;
    const index = lastUserIndex(active);
    if (index < 0) return;
    setError("");
    void runAgent(commit({ ...active, messages: active.messages.slice(0, index + 1), pending: undefined }));
  };

  const editLastQuestion = (text: string, attached?: ChatImage[]) => {
    if (!active || runningId) return;
    const index = lastUserIndex(active);
    if (index < 0) return;
    setEditFrom(index);
    setInput(text);
    setImages((attached || []).filter((image) => image.data));
    window.setTimeout(() => {
      const box = inputRef.current;
      if (box) {
        box.focus();
        box.setSelectionRange(text.length, text.length);
      }
    }, 0);
  };

  const cancelEdit = () => {
    setEditFrom(undefined);
    setInput("");
    setImages([]);
  };

  const applySuggestion = (prompt: string, edit = false) => {
    // Release notes run as a one-click action: the sprint's notes, without a chat round.
    if (!edit && prompt === t("suggestReleasePrompt")) {
      void runOneClick("write_release_notes", {}, { title: t("suggestReleaseTitle"), studio: "releaseNotes", prompt });
      return;
    }
    if (edit || needsInput(prompt)) {
      setInput(prompt);
      // A date placeholder is selected so typing replaces it.
      const placeholder = /YYYY-[A-Z]{2}-[A-Z]{2}/.exec(prompt);
      window.setTimeout(() => {
        const box = inputRef.current;
        if (box) {
          box.focus();
          if (placeholder) box.setSelectionRange(placeholder.index, placeholder.index + placeholder[0].length);
          else box.setSelectionRange(prompt.length, prompt.length);
        }
      }, 0);
    } else {
      send(prompt);
    }
  };

  /** Saves this person's key for the connection that still needs one; true when it was saved. */
  const saveKey = async (key: string): Promise<boolean> => {
    if (!project || !keyConnection || !key) return false;
    const personalKeys = { ...settings.personalKeys, [keyConnection.id]: key };
    try {
      await savePersonal(project.id, personalKeys, settings.preferredModel);
      setSettings({ ...settings, personalKeys });
      return true;
    } catch (reason) {
      setError(t("keySaveFailed", { error: errorText(reason) }));
      return false;
    }
  };

  const chooseModel = (value: string) => {
    if (!project) return;
    setSettings({ ...settings, preferredModel: value });
    savePersonal(project.id, settings.personalKeys, value).catch((reason: unknown) =>
      setError(t("modelChoiceFailed", { error: errorText(reason) })),
    );
  };

  if (loading || loadError || !project) {
    return (
      <div className="boot">
        {loadError ? (
          <div className="error-block">
            <IconAlert size={18} />
            <span>{loadError}</span>
          </div>
        ) : (
          <>
            <span className="spinner large" />
            <span>{t("loading")}</span>
            {slowLoad && <p className="boot-hint">{t("loadingSlow")}</p>}
          </>
        )}
      </div>
    );
  }

  if (SETTINGS_ONLY) {
    return (
      <React.Suspense fallback={pageLoading}>
        <SettingsPage
          project={project}
          userId={userId}
          userName={userName}
          settings={settings}
          detectedLanguage={detectedLanguage}
          standalone
          onSaved={setSettings}
        />
      </React.Suspense>
    );
  }

  const turns = active ? toTurns(active.messages) : [];
  if (live && (!turns.length || turns[turns.length - 1].kind === "user")) turns.push({ kind: "assistant", key: "live", messages: [] });
  const lastUserTurn = turns.map((turn) => turn.kind).lastIndexOf("user");
  const memoryTarget = project ? { projectId: project.id, userName } : undefined;
  const results = new Map<string, string>();
  active?.messages.forEach((message) => {
    if (message.role === "tool") results.set((message as ToolMessage).tool_call_id, message.content);
  });
  const pendingIds = new Set([...(active?.pending || []).map((action) => action.toolCallId), ...(active?.shared?.waiting || [])]);
  const lastRole = active?.messages[active.messages.length - 1]?.role;
  const canRetry = !!error && !!active && !live && (lastRole === "user" || lastRole === "tool" || endsCutOff(active));
  const firstName = userName.split(" ")[0];
  const suggestions = SUGGESTIONS[ON_WORK_ITEM ? "workitem" : HOST_MODE === "pullrequest" ? "pullrequest" : "hub"];
  const teamPrompts = settings.shared.teamPrompts
    .filter((prompt) => prompt.title.trim() && prompt.prompt.trim())
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const groupLabels = Object.fromEntries(EXPLORE_GROUPS.map((group) => [group.id, t(group.label)]));
  const promptChoices: PromptChoice[] = [
    ...teamPrompts.map((prompt) => ({ title: prompt.title, prompt: prompt.prompt, team: true, badge: prompt.category })),
    ...suggestions.map((suggestion) => ({ title: t(suggestion.title), prompt: t(suggestion.prompt) })),
    ...capabilities()
      .filter((capability) => !capability.upload)
      .map((capability) => ({ title: capability.title, prompt: capability.prompt, badge: groupLabels[capability.group] })),
  ].filter((choice, index, all) => all.findIndex((other) => other.prompt === choice.prompt) === index);
  const suggestionCards = [
    ...teamPrompts.map(teamPromptCard),
    ...suggestions.map((suggestion) => ({
      key: suggestion.title,
      title: t(suggestion.title),
      detail: t(suggestion.detail),
      prompt: t(suggestion.prompt),
      team: false,
    })),
  ].slice(0, EMBEDDED ? 6 : 8);
  const changeRole = (role: Role | "") => {
    setSettings((current) => ({ ...current, role }));
    void saveUserRole(role).catch(() => undefined);
  };
  // Roles are for the full page; on a work item or pull request the suggestions are about that item.
  const roleProps = EMBEDDED ? {} : { role: settings.role, onRole: changeRole };
  const reloadSettings = () => {
    void loadSettings(project)
      .then((loaded) => {
        setDisabledSkills(loaded.shared.features.off);
        setSettings(loaded);
      })
      .catch(() => undefined);
  };
  const openSettings = (tab: SettingsStartTab) => {
    setSettingsTab(tab);
    setView("settings");
  };
  const saveMenu =
    view === "chat" && active?.messages.length ? (
      <div
        className="save-menu"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSaveOpen(false);
        }}
      >
        <button
          type="button"
          className="icon-button"
          aria-label={t("saveChat")}
          title={t("saveChat")}
          aria-haspopup="menu"
          aria-expanded={saveOpen}
          disabled={!!runningId || !configured}
          onClick={() => setSaveOpen(!saveOpen)}
        >
          <IconSave size={17} />
        </button>
        {saveOpen && (
          <div className="save-menu-list" role="menu">
            <button type="button" role="menuitem" onClick={() => saveChat("comment")}>
              {t("saveChatComment")}
            </button>
            <button type="button" role="menuitem" onClick={() => saveChat("wiki")}>
              {t("saveChatWiki")}
            </button>
          </div>
        )}
      </div>
    ) : null;
  // An empty chat on the full page shows three ways in, the person's role and four suggestions.
  const startScreen =
    !EMBEDDED &&
    view === "chat" &&
    configured &&
    !limitStopped &&
    !keyConnection &&
    (!active || !active.messages.length) &&
    !active?.shared &&
    !(panelAction?.upload && focus && uploadOn);
  // Someone sent here to upload (a backlog's "Add from a document", the sidebar, or the card's help) gets the full upload card.
  const uploadFocus = uploadOn && (uploadLanding || uploadUnder !== undefined || uploadRefused !== undefined || uploadHelp);
  const intro = !EMBEDDED
    ? t("intro", { project: project.name })
    : focus
      ? t(focus.kind === "pullrequest" ? "introPullRequest" : "introWorkItem", { id: focus.id })
      : t(HOST_MODE === "pullrequest" ? "introNoPullRequest" : "introUnsavedItem");
  const quotaPill = view !== "chat" || !options.length ? null : <QuotaPill status={status} limitDetail={limitDetail} teamName={teamName} />;
  const modelPicker =
    view !== "chat" || !options.length ? null : settings.shared.allowModelChoice && options.length > 1 ? (
      <ModelSelect
        className="input model-select"
        options={options}
        value={choice}
        autoLabel={t("modelAuto")}
        onChange={chooseModel}
        compact
      />
    ) : (
      <span className="model-pill" title={t("modelPicker")}>
        {chosen?.label || (options.length === 1 ? options[0].label : t("modelAuto"))}
      </span>
    );

  return (
    <UndoContext.Provider value={undoActions}>
      <LinksContext.Provider value={links}>
        <CardActionsContext.Provider value={cardActions}>
          <PinActionsContext.Provider value={pinActions}>
            <DocActionsContext.Provider value={documentActions}>
              <AppEnvContext.Provider value={appEnv}>
                <div
                  className={`app ${EMBEDDED ? "embedded sidebar-hidden" : sidebarOpen ? "" : "sidebar-hidden"} ${panelFocused ? "panel-focused" : ""}`}
                >
                  <input
                    ref={backlogFileRef}
                    type="file"
                    accept={DOCUMENT_TYPES.join(",")}
                    multiple
                    hidden
                    onChange={(event) => {
                      void backlogFromFiles(Array.from(event.target.files || []), backlogUnderRef.current);
                      event.target.value = "";
                    }}
                  />
                  {!EMBEDDED && (
                    <ChatSidebar
                      conversations={conversations}
                      activeId={view === "chat" ? activeId : undefined}
                      userName={userName}
                      settingsOpen={view === "settings"}
                      teamOpen={view === "team"}
                      qualityOpen={view === "quality"}
                      onOpenQuality={() => {
                        setView("quality");
                        if (window.innerWidth <= 760) setSidebarOpen(false);
                      }}
                      onOpenTeam={() => {
                        setView("team");
                        if (window.innerWidth <= 760) setSidebarOpen(false);
                      }}
                      onNew={startNewChat}
                      onBacklogDoc={
                        uploadOn
                          ? () => {
                              startNewChat();
                              pickBacklogFile();
                            }
                          : undefined
                      }
                      onOpen={openConversation}
                      onRemove={removeConversation}
                      onOpenSettings={() => {
                        setView("settings");
                        if (window.innerWidth <= 760) setSidebarOpen(false);
                      }}
                    />
                  )}
                  {!EMBEDDED && sidebarOpen && <div className="scrim" onClick={() => setSidebarOpen(false)} />}

                  <main className="main">
                    {EMBEDDED ? (
                      <header className="header">
                        <span className="focus-chip" title={focus?.label}>
                          {HOST_MODE === "pullrequest" ? <IconPullRequest size={14} /> : <IconBoard size={14} />}
                          {focus ? (focus.kind === "pullrequest" ? `!${focus.id}` : `#${focus.id}`) : t("unsavedItem")}
                        </span>
                        <div className="header-title">{(view === "chat" && active?.title) || "StrideAI"}</div>
                        <span className="spacer" />
                        {panelFocused && view === "chat" && (
                          <button type="button" className="btn btn-ghost small" onClick={() => setPanelChat(true)}>
                            <IconComment size={14} />
                            {t("panelContinueChat")}
                          </button>
                        )}
                        {quotaPill}
                        {!panelFocused && modelPicker}
                        <ZoomControl />
                        {!panelFocused && saveMenu}
                        {!panelFocused && view === "chat" && visibleConversations.length > 0 && (
                          <select
                            className="input history-select"
                            value={activeId || ""}
                            aria-label={t("chatHistory")}
                            onChange={(event) => (event.target.value ? openConversation(event.target.value) : startNewChat())}
                          >
                            <option value="">{t("newChat")}</option>
                            {visibleConversations.map((conversation) => (
                              <option key={conversation.id} value={conversation.id}>
                                {conversation.title}
                              </option>
                            ))}
                          </select>
                        )}
                        {!panelFocused && (
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={t("newChat")}
                            title={t("newChat")}
                            onClick={startNewChat}
                          >
                            <IconPlus />
                          </button>
                        )}
                        <button
                          type="button"
                          className={`icon-button ${view === "settings" ? "active" : ""}`}
                          aria-label={t("settings")}
                          title={t("settings")}
                          onClick={() => (view === "settings" ? showChat() : setView("settings"))}
                        >
                          <IconSettings size={17} />
                        </button>
                      </header>
                    ) : (
                      <header className="header">
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={t("toggleSidebar")}
                          title={t("toggleSidebar")}
                          onClick={() => setSidebarOpen(!sidebarOpen)}
                        >
                          <IconSidebar />
                        </button>
                        {!sidebarOpen && (
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={t("newChat")}
                            title={t("newChat")}
                            onClick={startNewChat}
                          >
                            <IconPlus />
                          </button>
                        )}
                        <div className="header-title">{(view === "chat" && active?.title) || "StrideAI"}</div>
                        <span className="spacer" />
                        {quotaPill}
                        {modelPicker}
                        {view === "chat" && (identity || shareProblem) && active?.messages.length && !active.shared ? (
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={t("shareChat")}
                            title={t("shareChat")}
                            disabled={!!runningId}
                            onClick={() => (identity ? setShareMode("share") : setError(shareProblem))}
                          >
                            <IconUsers size={17} />
                          </button>
                        ) : null}
                        <ZoomControl />
                        {saveMenu}
                      </header>
                    )}
                    {view === "chat" && shareMode && project && (
                      <ShareDialog
                        projectId={project.id}
                        me={userId}
                        members={shareMode === "add" ? active?.shared?.members.map((member) => member.id) : undefined}
                        busy={sharing}
                        onShare={(people) => void shareActive(people)}
                        onClose={() => setShareMode(undefined)}
                      />
                    )}
                    {view === "chat" && active?.shared && (
                      <SharedBar
                        info={active.shared}
                        me={userId}
                        onAdd={() => setShareMode("add")}
                        onEnd={() => void endShared()}
                        onLeave={() => removeConversation(active.id)}
                      />
                    )}

                    {view === "team" && project ? (
                      <ErrorBoundary label={t("teamTitle")}>
                        <TeamPage
                          project={project}
                          library={teammates}
                          loading={teammatesLoading}
                          settings={settings.shared.teammates}
                          runs={desk.runs}
                          busy={deskBusy}
                          onChat={chatWithTeammate}
                          onRunDuties={(teammate) => {
                            for (const entry of desk.entries.filter((item) => item.teammate.id === teammate.id))
                              void desk.runDuty(entry, true);
                          }}
                          onOpenSettings={() => openSettings("teammates")}
                          onSaved={reloadTeammates}
                        />
                      </ErrorBoundary>
                    ) : view === "quality" && project ? (
                      <React.Suspense fallback={pageLoading}>
                        <ErrorBoundary label={t("rolesTitle")}>
                          {roleContext && (
                            <RoleHub
                              ctx={roleContext}
                              settings={settings}
                              canExplain={canAsk}
                              pending={!!runningId}
                              onPropose={propose}
                              onAsk={(prompt) => {
                                setView("chat");
                                sendRef.current(prompt, [], []);
                              }}
                            />
                          )}
                        </ErrorBoundary>
                      </React.Suspense>
                    ) : view === "settings" ? (
                      <React.Suspense fallback={pageLoading}>
                        <SettingsPage
                          project={project}
                          userId={userId}
                          userName={userName}
                          settings={settings}
                          detectedLanguage={detectedLanguage}
                          standalone={false}
                          onBack={showChat}
                          startTab={checkSetupFirst ? "check" : settingsTab}
                          onSaved={setSettings}
                        />
                      </React.Suspense>
                    ) : (
                      <>
                        <div className="context-strip">
                          {HOST_MODE === "pullrequest" && focus && <PullRequestOverview project={project} id={focus.id} />}
                          {!EMBEDDED && settings.canManage === true && (
                            <AdminNotices project={project} shared={settings.shared} onOpen={openSettings} />
                          )}
                          <React.Suspense fallback={null}>
                            <PokerInvites />
                          </React.Suspense>
                          {watch.notice && (
                            <div className="shared-notice" role="status">
                              <IconAlert size={15} />
                              <span className="grow">{t("watchNotice", { count: watch.notice.count })}</span>
                              <button
                                type="button"
                                className="btn btn-small"
                                onClick={() => {
                                  const id = watch.notice?.id;
                                  watch.dismiss();
                                  if (id) openConversation(id);
                                }}
                              >
                                {t("sharedOpen")}
                              </button>
                              <button
                                type="button"
                                className="icon-button small"
                                aria-label={t("close")}
                                title={t("close")}
                                onClick={watch.dismiss}
                              >
                                <IconClose size={14} />
                              </button>
                            </div>
                          )}
                          {changedKeys.map((person) => (
                            <div className="shared-notice" role="status" key={`key-${person.id}`}>
                              <IconUsers size={15} />
                              <span className="grow">{t("sharedKeyChangedNotice", { name: person.name })}</span>
                              <button type="button" className="btn btn-small" onClick={() => void trustChangedKey(person.id)}>
                                {t("sharedTrustKey")}
                              </button>
                              <button
                                type="button"
                                className="icon-button small"
                                aria-label={t("close")}
                                title={t("close")}
                                onClick={() => dismissChangedKey(person.id)}
                              >
                                <IconClose size={14} />
                              </button>
                            </div>
                          ))}
                          {sharedNotices.map((notice) => (
                            <div className="shared-notice" role="status" key={notice.id}>
                              <IconUsers size={15} />
                              <span className="grow">{t("sharedNew", { name: notice.from, title: notice.title })}</span>
                              <button
                                type="button"
                                className="btn btn-small"
                                onClick={() => {
                                  setSharedNotices((list) => list.filter((item) => item.id !== notice.id));
                                  openConversation(notice.id);
                                }}
                              >
                                {t("sharedOpen")}
                              </button>
                              <button
                                type="button"
                                className="icon-button small"
                                aria-label={t("close")}
                                title={t("close")}
                                onClick={() => setSharedNotices((list) => list.filter((item) => item.id !== notice.id))}
                              >
                                <IconClose size={14} />
                              </button>
                            </div>
                          ))}
                        </div>
                        <div
                          className="thread"
                          ref={threadRef}
                          onScroll={(event) => {
                            const element = event.currentTarget;
                            nearBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 120;
                          }}
                        >
                          {(!active || !active.messages.length) && panelAction?.upload && focus && uploadOn ? (
                            <div className="thread-inner">
                              <React.Suspense fallback={pageLoading}>
                                <UploadCard
                                  underId={focus.id}
                                  disabled={!!runningId || !online}
                                  onFiles={(files) => void backlogFromFiles(files, focus.id)}
                                />
                              </React.Suspense>
                            </div>
                          ) : !active || !active.messages.length ? (
                            <React.Suspense fallback={pageLoading}>
                              <ChatWelcome
                                firstName={firstName}
                                intro={startScreen ? t("startIntro") : intro}
                                problem={settings.problem || adoEnvironment().problem}
                                onCheckSetup={() => {
                                  setCheckSetupFirst(true);
                                  setView("settings");
                                }}
                                hasModels={options.length > 0}
                                canManage={settings.canManage}
                                onSetUp={() => setView("settings")}
                                keyConnectionName={keyConnection?.name}
                                onSaveKey={saveKey}
                              >
                                {(!startScreen || uploadFocus) && !EMBEDDED && uploadOn && !active?.shared && (
                                  <React.Suspense fallback={null}>
                                    <UploadCard
                                      key={uploadHelp ? "help" : "card"}
                                      helpOpen={uploadHelp}
                                      underId={uploadUnder}
                                      note={uploadRefused ? t("backlogDocParentOnly", { id: uploadRefused }) : undefined}
                                      disabled={!!runningId || !online}
                                      onFiles={(files) => void backlogFromFiles(files, uploadUnder)}
                                    />
                                  </React.Suspense>
                                )}
                                {startScreen ? (
                                  <React.Suspense fallback={pageLoading}>
                                    <StartScreen
                                      suggested={suggestionCards}
                                      role={settings.role || ""}
                                      onRole={changeRole}
                                      onPick={applySuggestion}
                                      onAsk={() => inputRef.current?.focus()}
                                      onUpload={uploadFocus ? undefined : onUpload}
                                      onFiles={(files) => void backlogFromFiles(files, uploadUnder)}
                                      onUploadHelp={() => setUploadHelp(true)}
                                      onWorkbench={
                                        IS_HUB && settings.shared.features.workbench
                                          ? () => {
                                              try {
                                                localStorage.setItem(WORKBENCH_OPEN_KEY, "1");
                                              } catch {
                                                // Storage may be blocked; the Workbench still shows for this page.
                                              }
                                              setStartWorkbench(true);
                                            }
                                          : undefined
                                      }
                                      onExplore={() => setExploreOpen(true)}
                                      disabled={!!runningId || !online}
                                    />
                                  </React.Suspense>
                                ) : !EMBEDDED || focus ? (
                                  <React.Suspense fallback={pageLoading}>
                                    <Explorer
                                      suggested={suggestionCards}
                                      teamPrompts={teamPrompts}
                                      {...roleProps}
                                      onPick={applySuggestion}
                                      onUpload={onUpload}
                                      projectId={project?.id}
                                    />
                                  </React.Suspense>
                                ) : null}
                              </ChatWelcome>
                            </React.Suspense>
                          ) : (
                            <div className="thread-inner">
                              {turns.map((turn, index) =>
                                turn.kind === "user" ? (
                                  <div className="turn turn-user" key={turn.key}>
                                    <div className="turn-user-stack">
                                      {active.shared && turn.author && turn.author.id !== userId && (
                                        <span className="turn-author">{turn.author.name}</span>
                                      )}
                                      {turn.documents?.length ? <DocumentStrip documents={turn.documents} /> : null}
                                      {turn.images?.length ? <ImageStrip images={turn.images} /> : null}
                                      <div className={`user-bubble ${editFrom !== undefined && index === lastUserTurn ? "editing" : ""}`}>
                                        {turn.text}
                                      </div>
                                      {index === lastUserTurn && !live && !runningId && !active.shared && (
                                        <button
                                          type="button"
                                          className="icon-button small edit-question"
                                          title={t("editQuestion")}
                                          aria-label={t("editQuestion")}
                                          onClick={() => editLastQuestion(turn.text, turn.images)}
                                        >
                                          <IconEdit size={14} />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <AssistantTurn
                                    key={turn.key}
                                    messages={turn.messages}
                                    results={results}
                                    pendingIds={pendingIds}
                                    activeToolId={activeToolId}
                                    live={live && index === turns.length - 1}
                                    streaming={live && index === turns.length - 1 ? streaming : ""}
                                    last={index === turns.length - 1 && editFrom === undefined}
                                    canAsk={canAsk && !runningId && !active.shared?.ended}
                                    onRegenerate={runningId || active.shared ? undefined : regenerate}
                                    question={
                                      index > 0 && turns[index - 1].kind === "user"
                                        ? (turns[index - 1] as { text: string }).text
                                        : undefined
                                    }
                                    memory={memoryTarget && { ...memoryTarget, answerId: `${active.id}:${turn.key}` }}
                                  />
                                ),
                              )}
                              {panelFocused && live && (
                                <p className="panel-working" role="status">
                                  <span className="spinner" />
                                  {t("panelWorking")}
                                </p>
                              )}
                              {active.pending?.length ? (
                                <ApprovalCard
                                  key={active.pending[0].toolCallId}
                                  action={active.pending[0]}
                                  confirmHighRisk={settings.shared.safety.confirmHighRisk}
                                  basedOn={readsBefore(active.messages, active.pending[0].toolCallId).map((read) =>
                                    toolLabel(read.name, parseToolArgs(read.args)),
                                  )}
                                  blocked={blockedBy(settings.shared.safety, active.pending[0].name, settings.canManage)}
                                  index={0}
                                  total={active.pending.length}
                                  queue={active.pending.slice(1)}
                                  busy={!!runningId}
                                  images={latestImages(active)}
                                  fieldNames={fieldNames}
                                  onDecide={(approve, args) => void decide(approve, args)}
                                  onDecideAll={(approve) => void decide(approve, undefined, true)}
                                />
                              ) : null}
                            </div>
                          )}
                          {recovering && (
                            <div className="thread-inner error-wrap">
                              <p className="recovering" role="status">
                                {t("retrying")}
                              </p>
                            </div>
                          )}
                          {!error && !live && !runningId && active && unfinished(active) && (
                            <div className="thread-inner error-wrap">
                              <div className="unfinished" role="status">
                                <span className="grow">{t("answerUnfinished")}</span>
                                <button type="button" className="btn btn-ghost" onClick={resume}>
                                  <IconRetry size={15} />
                                  {t("continueAnswer")}
                                </button>
                              </div>
                            </div>
                          )}
                          {error && (
                            <div className="thread-inner error-wrap">
                              <div className="error-block" role="alert">
                                <IconAlert size={18} />
                                {typeof error === "string" ? (
                                  <span className="grow">{error}</span>
                                ) : (
                                  <ModelErrorBody notice={error} onOpen={openSettings} />
                                )}
                                {canRetry && (
                                  <button type="button" className="btn btn-ghost" onClick={resume}>
                                    <IconRetry size={15} />
                                    {t("retry")}
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="composer-wrap">
                          {typedSecrets.length > 0 && (
                            <div className={`limit-note ${blockTyped ? "reached" : ""}`} role="status">
                              <span>
                                {t(blockTyped ? "secretsTypedBlock" : "secretsTypedMask", {
                                  kinds: typedSecrets.map((secret) => secret.label).join(", "),
                                })}
                              </span>
                            </div>
                          )}
                          {!online && (
                            <div className="limit-note offline-note" role="status">
                              <span>{t("offlineNotice")}</span>
                            </div>
                          )}
                          {limitMessage && (
                            <div className={`limit-note ${limitStopped ? "reached" : ""}`} role="status">
                              <span>{limitMessage}</span>
                              {status?.reached && userId && (
                                <RequestMore
                                  project={project}
                                  userId={userId}
                                  userName={userName}
                                  team={byTeam && teamId ? { id: teamId, name: teamName } : undefined}
                                  usage={limitDetail}
                                  requestType={limits.requestType}
                                  onApproved={reloadSettings}
                                />
                              )}
                            </div>
                          )}
                          {exploreOpen && (
                            <div
                              className="explore-panel"
                              role="dialog"
                              aria-label={t("exploreTitle")}
                              onKeyDown={(event) => {
                                if (event.key === "Escape") {
                                  setExploreOpen(false);
                                  inputRef.current?.focus();
                                }
                              }}
                            >
                              <div className="explore-panel-head">
                                <strong>{t("exploreTitle")}</strong>
                                <span className="hint">{t("exploreHint")}</span>
                                <span className="spacer" />
                                <button
                                  type="button"
                                  className="icon-button small"
                                  aria-label={t("exploreClose")}
                                  title={t("exploreClose")}
                                  onClick={() => setExploreOpen(false)}
                                >
                                  <IconClose size={15} />
                                </button>
                              </div>
                              <React.Suspense fallback={pageLoading}>
                                <Explorer
                                  compact
                                  projectId={project?.id}
                                  suggested={suggestionCards}
                                  teamPrompts={teamPrompts}
                                  {...roleProps}
                                  onPick={(prompt, edit) => {
                                    setExploreOpen(false);
                                    applySuggestion(prompt, edit);
                                  }}
                                  onUpload={
                                    onUpload &&
                                    (() => {
                                      setExploreOpen(false);
                                      onUpload();
                                    })
                                  }
                                />
                              </React.Suspense>
                            </div>
                          )}
                          {editFrom !== undefined && (
                            <div className="edit-note" role="status">
                              <IconEdit size={14} />
                              <span className="grow">{t("editingNote")}</span>
                              <button type="button" className="link-button" onClick={cancelEdit}>
                                {t("editCancel")}
                              </button>
                            </div>
                          )}
                          {ON_WORK_ITEM && focus && configured && !limitStopped && settings.shared.features.studio && (
                            <ErrorBoundary>
                              <StudioPanel
                                features={settings.shared.features}
                                workItemId={focus.id}
                                level={levelOf(backlogLevels, focus.type)?.kind}
                                bug={isBugType(focus.type)}
                                childTypes={childLevel(backlogLevels, focus.type)?.types}
                                lenses={availableLenses(settings.shared.health)}
                                disabled={!!runningId}
                                onRun={(prompt, title, studio) => {
                                  const action = STUDIO_ACTIONS.find((candidate) => candidate.id === studio);
                                  const pipeline = action?.pipeline;
                                  if (action?.upload) pickBacklogFile(focus.id);
                                  else if (pipeline) void runOneClick(pipeline, { id: focus.id }, { title, studio, prompt });
                                  else send(prompt, [], [], { title, studio });
                                }}
                              />
                            </ErrorBoundary>
                          )}
                          {IS_HUB && project && configured && !active?.shared && settings.shared.features.desk && (
                            <ErrorBoundary>
                              <DeskPanel
                                entries={desk.entries}
                                waiting={deskWaiting}
                                disabled={deskBusy}
                                auto={!!settings.deskAuto}
                                onAuto={setDeskAuto}
                                onRun={(entry) => void desk.runDuty(entry, true)}
                                onOpen={(id) => {
                                  setActiveId(id);
                                  setView("chat");
                                }}
                              />
                            </ErrorBoundary>
                          )}
                          {IS_HUB &&
                            project &&
                            configured &&
                            !limitStopped &&
                            !active?.shared &&
                            settings.shared.features.workbench &&
                            showWorkbench({
                              messages: active?.messages.length || 0,
                              deepLink: !!(deepLink?.ids || deepLink?.query),
                              leftOpen: workbenchLeftOpen(),
                              upload: uploadLanding,
                            }) &&
                            (!startScreen || startWorkbench || workbenchLeftOpen() || !!(deepLink?.ids || deepLink?.query)) && (
                              <ErrorBoundary>
                                <WorkbenchPanel
                                  start={deepLink}
                                  features={settings.shared.features}
                                  project={project}
                                  lenses={availableLenses(settings.shared.health)}
                                  disabled={!!runningId}
                                  onRun={(prompt, title, action) => send(prompt, [], [], { title, studio: `workbench-${action}` })}
                                />
                              </ErrorBoundary>
                            )}
                          {teammates.teammates.length > 0 && !active?.shared && (
                            <TeammateBar
                              teammates={teammates.teammates}
                              active={teammateId}
                              disabled={!!runningId}
                              onChange={(id) => {
                                if (active) commit({ ...active, teammate: id });
                                else setDraftTeammate(id);
                              }}
                            />
                          )}
                          <Composer
                            project={project}
                            value={input}
                            onChange={setInput}
                            images={images}
                            onImages={setImages}
                            documents={documents}
                            onDocuments={setDocuments}
                            onSend={() => send(input)}
                            onStop={() => abortRef.current?.abort()}
                            enabled={configured && !limitStopped && !active?.shared?.ended}
                            offline={!online}
                            blockReason={
                              blockTyped
                                ? t("secretsTypedBlock", { kinds: typedSecrets.map((secret) => secret.label).join(", ") })
                                : undefined
                            }
                            running={!!runningId}
                            disabledText={
                              active?.shared?.ended ? t("sharedEndedPlaceholder") : limitStopped ? t("limitPlaceholder") : undefined
                            }
                            canStop={live && !active?.pending?.length}
                            prompts={promptChoices}
                            inputRef={inputRef}
                            onError={setError}
                            onExplore={() => setExploreOpen(!exploreOpen)}
                            exploreOpen={exploreOpen}
                            placeholder={startScreen ? t("startPlaceholder") : undefined}
                            label={startScreen ? t("startComposerLabel") : undefined}
                          />
                          {!startScreen && configured && !limitStopped && !active?.shared && !active?.messages.length && (
                            <p className="composer-note composer-hint">
                              <IconPaperclip size={12} /> {t("composerAttachHint")}
                            </p>
                          )}
                          <p className="composer-note">{t("composerNote")}</p>
                        </div>
                      </>
                    )}
                  </main>
                </div>
              </AppEnvContext.Provider>
            </DocActionsContext.Provider>
          </PinActionsContext.Provider>
        </CardActionsContext.Provider>
      </LinksContext.Provider>
    </UndoContext.Provider>
  );
}
