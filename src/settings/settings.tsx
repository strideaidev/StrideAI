import * as React from "react";
import { AdoProject, adoEnvironment, listWorkItemTypes } from "../platform/ado";
import {
  canListModels,
  CatalogModel,
  completeChat,
  endpointRequired,
  keyRequired,
  listModels,
  ModelTier,
  Provider,
  PROVIDERS,
} from "../assistant/chatClient";
import { modelErrorLine } from "../assistant/modelErrors";
import { CheckSetupCard } from "./diagnostics";
import { FieldMapping } from "./fieldMapping";
import { ActivityTab, RequestsCard } from "../features/governance/governanceAdmin";
import { InsightsTab } from "../features/usage/insightsTab";
import { TemplatesTab } from "../features/documents/templatesTab";
import { Language, LANGUAGES, MessageKey, nativeName, t, toLanguage } from "../i18n";
import { IconAlert, IconBack, IconCheck, IconClose, IconPlus, IconTrash } from "../chat/icons";
import { errorText } from "../lib/errors";
import { choiceLabel, ModelSelect } from "./modelSelect";
import {
  AUTO_MODEL,
  BRIEF_LIMIT,
  Connection,
  embeddingTarget,
  LoadedSettings,
  ModelEntry,
  ModelOption,
  modelOptions,
  modelRef,
  newConnectionId,
  PROVIDER_NAMES,
  savePersonal,
  saveSharedSection,
  saveUserLanguage,
  SharedSettings,
} from "./settingsStore";
import { MemoryCard } from "./memoryCard";
import { SafetyTab } from "./safetyTab";
import { TeammatesTab } from "../features/teammates/teammatesTab";
import { HealthTab } from "../features/health/healthTab";
import { applyPreset, COMPATIBLE_PRESETS, matchingPreset } from "./presets";
import { KnowledgeTab } from "../features/grounding/knowledgeTab";
import { FeaturesTab } from "../features/switchboard/featuresTab";
import { browserMemory, menuSwitchKey } from "../lib/menuSwitch";
import { PromptsCard } from "./promptsCard";
import { UsageCard } from "./usageCard";
import { cleanKeys, cleanShared, sameSettings, sharingOf, withSection, SharedSection } from "./sharedDraft";

const AlertsTab = React.lazy(() => import(/* webpackChunkName: "alerts-tab" */ "../features/alerts/alertsTab"));

export type SettingsStartTab = "check" | "usage" | "insights" | "activity" | "teammates" | "features" | "models" | "preferences" | "alerts";

interface SettingsPageProps {
  project: AdoProject;
  userId: string;
  userName: string;
  settings: LoadedSettings;
  detectedLanguage: Language;
  standalone: boolean;
  onSaved: (settings: LoadedSettings) => void;
  onBack?: () => void;
  startTab?: SettingsStartTab;
}

/** "saved" looks like "ok" but gives way to "Unsaved changes" once the tab is edited again. */
type Status = { kind: "ok" | "saved" | "error" | "info"; text: string } | undefined;

type Tab =
  | "models"
  | "usage"
  | "insights"
  | "activity"
  | "prompts"
  | "instructions"
  | "fields"
  | "safety"
  | "teammates"
  | "health"
  | "grounding"
  | "features"
  | "documents"
  | "preferences"
  | "project"
  | "memory"
  | "alerts"
  | "check";
/** The parts of the project settings that each tab saves on its own. */
const SHARED_SECTIONS: SharedSection[] = [
  "models",
  "usage",
  "insights",
  "prompts",
  "instructions",
  "fields",
  "safety",
  "teammates",
  "health",
  "grounding",
  "features",
];
const isSharedSection = (tab: Tab): tab is SharedSection => (SHARED_SECTIONS as Tab[]).includes(tab);
const ADMIN_TABS: Tab[] = [
  "models",
  "usage",
  "insights",
  "activity",
  "prompts",
  "instructions",
  "fields",
  "safety",
  "teammates",
  "health",
  "grounding",
  "features",
  "documents",
  "preferences",
  "memory",
  "alerts",
  "check",
];
const MEMBER_TABS: Tab[] = ["preferences", "usage", "activity", "project", "teammates", "memory", "alerts", "check"];
const TAB_LABELS: Record<Tab, MessageKey> = {
  models: "tabModels",
  usage: "tabUsage",
  insights: "tabInsights",
  activity: "tabActivity",
  prompts: "teamPromptsTitle",
  instructions: "tabInstructions",
  fields: "tabFields",
  safety: "tabSafety",
  teammates: "tabTeammates",
  health: "tabHealth",
  grounding: "tabKnowledge",
  features: "tabFeatures",
  documents: "tabDocuments",
  preferences: "tabPreferences",
  project: "tabProject",
  memory: "tabMemory",
  alerts: "tabAlerts",
  check: "checkSetupTitle",
};

const PROVIDER_LABELS: Record<Provider, MessageKey> = {
  azure: "providerAzure",
  openai: "providerOpenai",
  anthropic: "providerAnthropic",
  compatible: "providerCompatible",
};
const PROVIDER_HINTS: Record<Provider, MessageKey> = {
  azure: "providerHintAzure",
  openai: "providerHintOpenai",
  anthropic: "providerHintAnthropic",
  compatible: "providerHintCompatible",
};
const ENDPOINT_EXAMPLES: Record<Provider, string> = {
  azure: "https://<resource>.openai.azure.com",
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  compatible: "https://openrouter.ai/api/v1",
};
const MODEL_EXAMPLES: Record<Provider, string> = {
  azure: "gpt-4.1",
  openai: "gpt-4.1-mini",
  anthropic: "claude-sonnet-4-5",
  compatible: "openai/gpt-4.1",
};

/** Shows the localized admin-only message instead of the raw service text. */
function adminErrorText(error: unknown): string {
  const message = errorText(error);
  return message.startsWith("Only Project Administrators") ? t("errAdminOnly") : message;
}

/** Names that usually mean a small, quick model, so a picked model starts as Fast. */
const FAST_NAME = /(mini|nano|haiku|flash|small|lite)|(^|[^\d])[1-9]b\b/i;

function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

export function SettingsPage({
  project,
  userId,
  userName,
  settings,
  detectedLanguage,
  standalone,
  onSaved,
  onBack,
  startTab,
}: SettingsPageProps): React.JSX.Element {
  const [shared, setShared] = React.useState<SharedSettings>(settings.shared);
  const [sharing, setSharing] = React.useState<Record<string, boolean>>(() => sharingOf(settings.shared));
  const [personalKeys, setPersonalKeys] = React.useState<Record<string, string>>(settings.personalKeys);
  const [ownKeyOpen, setOwnKeyOpen] = React.useState<Record<string, boolean>>({});
  const [preferredModel, setPreferredModel] = React.useState(settings.preferredModel);
  const [uiLanguage, setUiLanguage] = React.useState<Language | "">(settings.uiLanguage);
  const [deniedFor, setDeniedFor] = React.useState<LoadedSettings>();
  // A save the server refused hides the admin tabs until the settings load again.
  const canManage = deniedFor === settings ? false : settings.canManage;
  const [types, setTypes] = React.useState<string[]>([]);
  const [newType, setNewType] = React.useState("");
  const [newPrompt, setNewPrompt] = React.useState("");
  const [status, setStatus] = React.useState<Status>();
  /** Test outcome per model reference: "ok" or the error. */
  const [results, setResults] = React.useState<Record<string, string>>({});
  /** What each connection's provider listed for its key, by connection id: the models, "loading", or the error. */
  const [catalogs, setCatalogs] = React.useState<Record<string, CatalogModel[] | "loading" | { error: string }>>({});
  const [busy, setBusy] = React.useState(false);
  const isAdmin = canManage !== false;
  const [tab, setTab] = React.useState<Tab>(startTab || (settings.canManage !== false ? "models" : "preferences"));
  // Alerts are each person's own, so every member sees the tab once the feature is on.
  const tabs = (isAdmin ? ADMIN_TABS : MEMBER_TABS).filter((item) => item !== "alerts" || settings.shared.features.alerts);
  const activeTab = tabs.includes(tab) ? tab : tabs[0];

  const personalEdited = (base: LoadedSettings) =>
    !sameSettings(
      { keys: cleanKeys(personalKeys, base.shared), preferredModel, uiLanguage },
      { keys: cleanKeys(base.personalKeys, base.shared), preferredModel: base.preferredModel, uiLanguage: base.uiLanguage },
    );

  // When the saved settings change, for example after saving one tab, unsaved edits in the other tabs stay.
  const previous = React.useRef(settings);
  const justSaved = React.useRef<Tab | undefined>(undefined);
  const keepUnsavedEdits = React.useEffectEvent((before: LoadedSettings, saved: Tab | undefined) => {
    const beforeClean = cleanShared(before.shared, sharingOf(before.shared));
    const editedClean = cleanShared(shared, sharing);
    const keep = SHARED_SECTIONS.filter(
      (section) => section !== saved && !sameSettings(withSection(section, beforeClean, editedClean), beforeClean),
    );
    setShared(keep.reduce((next, section) => withSection(section, next, shared), settings.shared));
    if (!keep.includes("models")) setSharing(sharingOf(settings.shared));
    if (saved === "preferences" || !personalEdited(before)) {
      setPersonalKeys(settings.personalKeys);
      setOwnKeyOpen({});
      setPreferredModel(settings.preferredModel);
      setUiLanguage(settings.uiLanguage);
    }
  });
  React.useEffect(() => {
    const before = previous.current;
    const saved = justSaved.current;
    previous.current = settings;
    justSaved.current = undefined;
    if (before !== settings) keepUnsavedEdits(before, saved);
  }, [settings]);

  React.useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    listWorkItemTypes(project)
      .then((list) => {
        if (active) setTypes(list.map((type) => type.name).sort());
      })
      .catch(() => {
        if (active) setTypes([]);
      });
    return () => {
      active = false;
    };
  }, [project, isAdmin]);

  const update = (patch: Partial<SharedSettings>) => setShared((current) => ({ ...current, ...patch }));
  const setPrice = (ref: string, field: "inputPrice" | "outputPrice", value: number | undefined) =>
    setShared((current) => ({
      ...current,
      connections: current.connections.map((connection) => ({
        ...connection,
        models: connection.models.map((model) => (modelRef(connection.id, model.id.trim()) === ref ? { ...model, [field]: value } : model)),
      })),
    }));
  const configuredTypes = Object.keys(shared.workItemTypePrompts || {});
  const availableTypes = types.filter((type) => !configuredTypes.some((existing) => existing.toLowerCase() === type.toLowerCase()));

  const updateConnection = (id: string, patch: Partial<Connection>) => {
    setResults({});
    if ("endpoint" in patch || "sharedKey" in patch) setCatalogs(({ [id]: _stale, ...rest }) => rest);
    setShared((current) => ({
      ...current,
      connections: current.connections.map((connection) => (connection.id === id ? { ...connection, ...patch } : connection)),
    }));
  };
  const updateModel = (connection: Connection, index: number, patch: Partial<ModelEntry>) =>
    updateConnection(connection.id, {
      models: connection.models.map((model, position) => (position === index ? { ...model, ...patch } : model)),
    });
  /** Asks the connection's own endpoint which chat models its key may use; the key goes nowhere else. */
  const fetchModels = async (connection: Connection) => {
    const { id, provider, endpoint, apiVersion } = connection;
    const apiKey = connection.sharedKey.trim() || personalKeys[id]?.trim() || "";
    if (!apiKey && keyRequired(provider)) {
      setCatalogs((current) => ({ ...current, [id]: { error: t("fetchModelsNeedKey") } }));
      return;
    }
    setCatalogs((current) => ({ ...current, [id]: "loading" }));
    try {
      const models = await listModels({ provider, endpoint, apiVersion, apiKey });
      setCatalogs((current) => ({ ...current, [id]: models }));
    } catch (error) {
      setCatalogs((current) => ({ ...current, [id]: { error: errorText(error) } }));
    }
  };
  /** Adds a listed model: into the first empty row, or as a new row. */
  const pickModel = (connection: Connection, modelId: string) => {
    if (connection.models.some((model) => model.id.trim() === modelId)) return;
    const tier: ModelTier = FAST_NAME.test(modelId) ? "fast" : "smart";
    const empty = connection.models.findIndex((model) => !model.id.trim());
    updateConnection(connection.id, {
      models:
        empty >= 0
          ? connection.models.map((model, position) => (position === empty ? { ...model, id: modelId, tier } : model))
          : [...connection.models, { id: modelId, label: "", tier }],
    });
  };
  const addConnection = (provider: Provider) => {
    const id = newConnectionId();
    update({
      connections: [
        ...shared.connections,
        {
          id,
          name: PROVIDER_NAMES[provider],
          provider,
          endpoint: "",
          apiVersion: "",
          sharedKey: "",
          models: [{ id: "", label: "", tier: "smart" }],
        },
      ],
    });
    setSharing((current) => ({ ...current, [id]: true }));
  };
  const removeConnection = (id: string) => update({ connections: shared.connections.filter((connection) => connection.id !== id) });

  const savedClean = cleanShared(settings.shared, sharingOf(settings.shared));
  const draftClean = cleanShared(shared, sharing);
  /** What a tab shows: its own unsaved edits on top of the saved settings. */
  const view = (section: SharedSection) => withSection(section, savedClean, draftClean);
  const dirty = (item: Tab): boolean =>
    item === "preferences" ? personalEdited(settings) : isAdmin && isSharedSection(item) && !sameSettings(view(item), savedClean);
  const optionsFor = (value: SharedSettings) =>
    modelOptions({
      shared: value,
      personalKeys: cleanKeys(personalKeys, value),
      preferredModel,
      uiLanguage,
      role: settings.role,
      canManage,
    });

  const validateModels = (next: SharedSettings): string | undefined => {
    const { connections } = next;
    if (!connections.some((connection) => connection.models.length)) return t("errNoConnections");
    for (const connection of connections) {
      const name = connection.name;
      if (endpointRequired(connection.provider) && !connection.endpoint) return t("errEndpointRequired", { name });
      if (connection.endpoint) {
        const url = parseUrl(connection.endpoint);
        if (!url) return t("errUrl", { name });
        const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
        if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return t("errHttps", { name });
      }
      if (!connection.models.length) return t("errNoModels", { name });
      const seen = new Set<string>();
      for (const model of connection.models) {
        if (seen.has(model.id.toLowerCase())) return t("errDuplicateModel", { name, model: model.id });
        seen.add(model.id.toLowerCase());
      }
      if (sharing[connection.id] && keyRequired(connection.provider) && !connection.sharedKey) return t("errSharedKey", { name });
    }
    return undefined;
  };

  const saveSection = async (section: SharedSection) => {
    const problem = section === "models" ? validateModels(view("models")) : undefined;
    if (problem) {
      setStatus({ kind: "error", text: problem });
      return;
    }
    setBusy(true);
    setStatus(undefined);
    try {
      const next = await saveSharedSection(project, (latest) => withSection(section, latest, draftClean));
      // The context menu remembers Quick sums and Print cards in this browser; tell it now, so your next right-click already follows.
      if (section === "features") {
        browserMemory(menuSwitchKey(project.id, "quickSums")).set(next.features.quickSums);
        browserMemory(menuSwitchKey(project.id, "printCards")).set(next.features.printCards);
      }
      justSaved.current = section;
      setStatus({ kind: "saved", text: t("statusSaved") });
      setBusy(false);
      onSaved({ ...settings, shared: next, canManage });
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Only Project Administrators")) setDeniedFor(settings);
      setStatus({ kind: "error", text: adminErrorText(error) });
      setBusy(false);
    }
  };

  const savePreferences = async () => {
    const keys = cleanKeys(personalKeys, settings.shared);
    setBusy(true);
    setStatus(undefined);
    try {
      await Promise.all([savePersonal(project.id, keys, preferredModel), saveUserLanguage(uiLanguage)]);
      justSaved.current = "preferences";
      setStatus({ kind: "saved", text: t("statusSaved") });
      setBusy(false);
      onSaved({ ...settings, personalKeys: keys, preferredModel, uiLanguage, canManage });
    } catch (error) {
      setStatus({ kind: "error", text: adminErrorText(error) });
      setBusy(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !dirty(activeTab)) return;
    if (activeTab === "preferences") void savePreferences();
    else if (isSharedSection(activeTab)) void saveSection(activeTab);
  };

  const discard = () => {
    if (activeTab === "preferences") {
      setPersonalKeys(settings.personalKeys);
      setOwnKeyOpen({});
      setPreferredModel(settings.preferredModel);
      setUiLanguage(settings.uiLanguage);
    } else if (isSharedSection(activeTab)) {
      setShared((draft) => withSection(activeTab, draft, settings.shared));
      if (activeTab === "models") {
        setSharing(sharingOf(settings.shared));
        setResults({});
      }
    }
    setStatus(undefined);
  };

  const selectTab = (next: Tab) => {
    setTab(next);
    setStatus(undefined);
  };

  /** Sends a tiny request to every approved model this person can use, with the Models tab's unsaved edits there. */
  const test = async () => {
    const base = activeTab === "models" ? view("models") : savedClean;
    const options = optionsFor(base);
    const problem = (activeTab === "models" ? validateModels(base) : undefined) || (!options.length ? t("errNoConnections") : undefined);
    if (problem) {
      setStatus({ kind: "error", text: problem });
      return;
    }
    setBusy(true);
    setResults({});
    setStatus({ kind: "info", text: t("statusTesting", { count: options.length }) });
    const outcomes = await Promise.all(
      options.map(async (option): Promise<[ModelOption, string]> => {
        if (!option.ready) return [option, t("testNoKey")];
        try {
          await completeChat(option.target, [{ role: "user", content: "Reply with OK." }]);
          return [option, "ok"];
        } catch (error) {
          return [option, modelErrorLine(error, option.connection.name, option.label) || adminErrorText(error)];
        }
      }),
    );
    setResults(Object.fromEntries(outcomes.map(([option, result]) => [option.ref, result])));
    const failed = outcomes.filter(([, result]) => result !== "ok");
    setStatus(
      failed.length
        ? {
            kind: "error",
            text: t("statusSomeFailed", {
              failed: failed.length,
              count: outcomes.length,
              details: failed.map(([option, result]) => `${option.label}: ${result.slice(0, 160)}`).join(" · "),
            }),
          }
        : { kind: "ok", text: t("statusAllWork", { count: outcomes.length }) },
    );
    setBusy(false);
  };

  const addTypePrompt = () => {
    const type = newType.trim();
    if (!type || !newPrompt.trim()) return;
    if (configuredTypes.some((key) => key.toLowerCase() === type.toLowerCase())) {
      setStatus({ kind: "error", text: t("typeExists", { type }) });
      return;
    }
    update({ workItemTypePrompts: { ...shared.workItemTypePrompts, [type]: newPrompt.trim() } });
    setNewType("");
    setNewPrompt("");
  };

  const removeTypePrompt = (type: string) => {
    const next = { ...shared.workItemTypePrompts };
    delete next[type];
    update({ workItemTypePrompts: next });
  };

  // Everything outside a tab's own part shows the saved project settings.
  const savedOptions = optionsFor(savedClean);
  const modelsView = view("models");
  const modelsOptions = optionsFor(modelsView);
  const usageView = isAdmin ? view("usage") : savedClean;
  const hasTier = (tier: ModelTier) => modelsOptions.some((option) => option.tier === tier);
  const contentLanguageLabel = (value: Language | "") => (value ? nativeName(value) : t("contentLanguageAuto"));
  const setPersonalKey = (id: string, value: string) => setPersonalKeys((keys) => ({ ...keys, [id]: value }));

  const keyFields = savedClean.connections
    .filter((connection) => connection.models.length)
    .map((connection) => {
      const projectKey = !!connection.sharedKey;
      const required = !projectKey && keyRequired(connection.provider);
      if (!required && !ownKeyOpen[connection.id] && !personalKeys[connection.id]) {
        return (
          <button
            type="button"
            key={connection.id}
            className="link-button subtle"
            onClick={() => setOwnKeyOpen((open) => ({ ...open, [connection.id]: true }))}
          >
            {t("useOwnKeyFor", { name: connection.name })}
          </button>
        );
      }
      return (
        <div className="field" key={connection.id}>
          <label htmlFor={`own-key-${connection.id}`}>{t("personalKeyFor", { name: connection.name })}</label>
          <input
            id={`own-key-${connection.id}`}
            className="input"
            type="password"
            autoComplete="off"
            value={personalKeys[connection.id] || ""}
            onChange={(event) => setPersonalKey(connection.id, event.target.value)}
            placeholder={t("pasteKeyPlaceholder")}
          />
          <small>{required ? t("personalKeyRequired") : t("personalKeyOptional")}</small>
        </div>
      );
    });

  const preferencesCard = (
    <section className="card">
      <h2>{t("preferencesTitle")}</h2>
      <div className="field">
        <label htmlFor="ui-language">{t("interfaceLanguage")}</label>
        <select
          id="ui-language"
          className="input"
          value={uiLanguage}
          onChange={(event) => setUiLanguage(toLanguage(event.target.value) || "")}
        >
          <option value="">{t("interfaceAuto", { language: nativeName(detectedLanguage) })}</option>
          {LANGUAGES.map((language) => (
            <option key={language.code} value={language.code}>
              {language.name}
            </option>
          ))}
        </select>
        <small>{t("interfaceHint")}</small>
      </div>
      {savedClean.allowModelChoice && savedOptions.length > 1 && (
        <div className="field">
          <label htmlFor="my-model">{t("yourModel")}</label>
          <ModelSelect
            id="my-model"
            options={savedOptions}
            onChange={setPreferredModel}
            value={preferredModel === AUTO_MODEL || savedOptions.some((option) => option.ref === preferredModel) ? preferredModel : ""}
            defaultLabel={t("yourModelDefault", { model: choiceLabel(savedClean.defaultModel, savedOptions) })}
          />
          <small>{t("yourModelHint")}</small>
        </div>
      )}
      {keyFields.length > 0 && <div className="key-fields">{keyFields}</div>}
    </section>
  );

  const connectionCard = (connection: Connection) => {
    const { id, provider } = connection;
    const catalog = catalogs[id];
    const listed = Array.isArray(catalog) ? catalog : undefined;
    return (
      <div className="connection" key={id}>
        <div className="connection-head">
          <span className="provider-badge">{t(PROVIDER_LABELS[provider])}</span>
          <input
            className="input"
            value={connection.name}
            aria-label={t("connectionName")}
            onChange={(event) => updateConnection(id, { name: event.target.value })}
          />
          <button
            type="button"
            className="icon-button"
            aria-label={t("removeConnection", { name: connection.name })}
            title={t("removeConnection", { name: connection.name })}
            onClick={() => removeConnection(id)}
          >
            <IconTrash size={16} />
          </button>
        </div>
        <p className="hint">{t(PROVIDER_HINTS[provider])}</p>
        {provider === "compatible" && (
          <div className="preset-row" role="group" aria-label={t("presetTitle")}>
            <span className="hint">{t("presetTitle")}</span>
            {COMPATIBLE_PRESETS.map((preset) => (
              <button
                type="button"
                key={preset.id}
                className={`chip ${matchingPreset(connection)?.id === preset.id ? "on" : ""}`}
                onClick={() => updateConnection(id, applyPreset(connection, preset))}
              >
                {preset.name}
              </button>
            ))}
            {matchingPreset(connection) && <small className="preset-note">{t(matchingPreset(connection)!.note)}</small>}
          </div>
        )}
        <div className={provider === "azure" ? "field-row" : undefined}>
          <div className="field">
            <label htmlFor={`endpoint-${id}`}>{endpointRequired(provider) ? t("endpoint") : t("endpointOptional")}</label>
            <input
              id={`endpoint-${id}`}
              className="input"
              type="url"
              value={connection.endpoint}
              placeholder={ENDPOINT_EXAMPLES[provider]}
              onChange={(event) => updateConnection(id, { endpoint: event.target.value })}
            />
          </div>
          {provider === "azure" && (
            <div className="field">
              <label htmlFor={`api-version-${id}`}>{t("apiVersion")}</label>
              <input
                id={`api-version-${id}`}
                className="input"
                value={connection.apiVersion}
                placeholder="2025-04-01-preview"
                onChange={(event) => updateConnection(id, { apiVersion: event.target.value })}
              />
            </div>
          )}
        </div>

        <h3 className="subheading">{t("modelsTitle")}</h3>
        <div className="model-rows">
          <div className="model-row model-row-head" aria-hidden="true">
            <span>{provider === "azure" ? t("deploymentName") : t("modelNameLabel")}</span>
            <span>{t("displayName")}</span>
            <span>{t("tier")}</span>
            <span />
          </div>
          {connection.models.map((model, index) => {
            const result = results[modelRef(id, model.id.trim())];
            return (
              <div className="model-row" key={index}>
                <input
                  className="input"
                  value={model.id}
                  placeholder={MODEL_EXAMPLES[provider]}
                  list={listed?.length ? `catalog-${id}` : undefined}
                  aria-label={provider === "azure" ? t("deploymentName") : t("modelNameLabel")}
                  onChange={(event) => updateModel(connection, index, { id: event.target.value })}
                />
                <input
                  className="input"
                  value={model.label}
                  placeholder={t("optional")}
                  aria-label={t("displayName")}
                  onChange={(event) => updateModel(connection, index, { label: event.target.value })}
                />
                <select
                  className="input"
                  value={model.tier}
                  aria-label={t("tier")}
                  onChange={(event) => updateModel(connection, index, { tier: event.target.value === "fast" ? "fast" : "smart" })}
                >
                  <option value="fast">{t("tierFast")}</option>
                  <option value="smart">{t("tierSmart")}</option>
                </select>
                <span className="model-row-actions">
                  {result && (
                    <span className={`test-mark ${result === "ok" ? "ok" : "error"}`} title={result === "ok" ? t("modelWorks") : result}>
                      {result === "ok" ? <IconCheck size={13} /> : <IconClose size={13} />}
                    </span>
                  )}
                  <button
                    type="button"
                    className="icon-button small"
                    aria-label={t("removeModel", { model: model.id || "…" })}
                    disabled={connection.models.length === 1}
                    onClick={() => updateConnection(id, { models: connection.models.filter((_, position) => position !== index) })}
                  >
                    <IconTrash size={14} />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        <div className="model-actions">
          <button
            type="button"
            className="link-button"
            onClick={() => updateConnection(id, { models: [...connection.models, { id: "", label: "", tier: "fast" }] })}
          >
            <IconPlus size={14} />
            {t("addModel")}
          </button>
          {canListModels(provider) && (
            <button type="button" className="link-button" disabled={catalog === "loading"} onClick={() => void fetchModels(connection)}>
              {catalog === "loading" ? t("fetchingModels") : t("fetchModels")}
            </button>
          )}
        </div>
        {!canListModels(provider) && <p className="hint catalog-note">{t("fetchModelsAzure")}</p>}
        {catalog && typeof catalog === "object" && "error" in catalog && <p className="warning catalog-note">{catalog.error}</p>}
        {listed && (
          <div className="catalog">
            <p className="hint">
              {listed.length ? t("fetchedModels", { count: String(listed.length) }) : t("fetchedNone")}
              {listed.length > 0 && provider === "compatible" ? ` ${t("fetchedCompatibleNote")}` : ""}
            </p>
            {listed.length > 0 && (
              <div className="preset-row" role="group" aria-label={t("fetchModels")}>
                {listed.map((model) => (
                  <button
                    type="button"
                    key={model.id}
                    className={`chip ${connection.models.some((entry) => entry.id.trim() === model.id) ? "on" : ""}`}
                    title={model.name}
                    onClick={() => pickModel(connection, model.id)}
                  >
                    {model.id}
                  </button>
                ))}
              </div>
            )}
            <datalist id={`catalog-${id}`}>
              {listed.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name}
                </option>
              ))}
            </datalist>
          </div>
        )}

        {
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={!!sharing[id]}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setSharing((value) => ({ ...value, [id]: checked }));
                }}
              />
              <span>{t("shareKeyToggle")}</span>
            </label>
            {sharing[id] ? (
              <div className="field">
                <label htmlFor={`shared-key-${id}`}>{t("sharedKeyLabel")}</label>
                <input
                  id={`shared-key-${id}`}
                  className="input"
                  type="password"
                  autoComplete="off"
                  value={connection.sharedKey}
                  placeholder={t("pasteKeyPlaceholder")}
                  onChange={(event) => updateConnection(id, { sharedKey: event.target.value })}
                />
                <small className="warning">{t("sharedKeyWarning")}</small>
              </div>
            ) : (
              <p className="hint">{t("shareKeyOffHint")}</p>
            )}
          </>
        }
      </div>
    );
  };

  const saveable = activeTab === "preferences" || (isAdmin && isSharedSection(activeTab));
  const activeDirty = dirty(activeTab);
  const shownStatus = status?.kind === "saved" && activeDirty ? undefined : status;
  const tabLabel = (item: Tab) => t(item === "usage" && !isAdmin ? "tabUsageMine" : TAB_LABELS[item]);

  return (
    <div className="settings">
      <form className="settings-inner" onSubmit={submit}>
        {onBack && (
          <button type="button" className="link-button" onClick={onBack}>
            <IconBack size={16} />
            {t("backToChat")}
          </button>
        )}
        <h1>{standalone ? "StrideAI" : t("settings")}</h1>
        <p className="lead">{isAdmin ? t("adminLead", { project: project.name }) : t("memberLead", { project: project.name })}</p>
        {(settings.problem || adoEnvironment().problem) && (
          <div className="error-block settings-problem" role="alert">
            <IconAlert size={18} />
            <span className="grow">{t("adoProblem", { error: settings.problem || adoEnvironment().problem || "" })}</span>
            <button type="button" className="btn btn-ghost" onClick={() => selectTab("check")}>
              {t("checkSetupTitle")}
            </button>
          </div>
        )}

        <div className="settings-tabs" role="tablist" aria-label={t("settings")}>
          {tabs.map((item) => (
            <button
              type="button"
              role="tab"
              key={item}
              id={`settings-tab-${item}`}
              aria-selected={item === activeTab}
              aria-controls="settings-panel"
              className={`settings-tab ${item === activeTab ? "on" : ""}`}
              onClick={() => selectTab(item)}
            >
              {tabLabel(item)}
              {dirty(item) && <span className="dirty-dot" role="img" aria-label={t("unsavedChanges")} title={t("unsavedChanges")} />}
            </button>
          ))}
        </div>

        <div id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${activeTab}`}>
          {activeTab === "models" && (
            <>
              <section className="card">
                <h2>{t("connectionsTitle")}</h2>
                <p className="hint">
                  {t("connectionsHint")} {t("tierHint")}
                </p>
                {shared.connections.map(connectionCard)}
                <div className="add-connection">
                  <span>{t("addConnection")}</span>
                  {PROVIDERS.map((provider) => (
                    <button type="button" className="btn" key={provider} onClick={() => addConnection(provider)}>
                      <IconPlus size={14} />
                      {t(PROVIDER_LABELS[provider])}
                    </button>
                  ))}
                </div>
              </section>

              <section className="card">
                <h2>{t("routingTitle")}</h2>
                <p className="hint">{t("routingHint")}</p>
                <div className="field">
                  <label htmlFor="default-model">{t("defaultModel")}</label>
                  <ModelSelect
                    id="default-model"
                    options={modelsOptions}
                    value={modelsView.defaultModel}
                    onChange={(value) => update({ defaultModel: value })}
                  />
                </div>
                <p className="info-note">{t("autoExplain")}</p>
                {modelsView.defaultModel === AUTO_MODEL && modelsOptions.length > 0 && !(hasTier("fast") && hasTier("smart")) && (
                  <p className="hint warning-text">{t("autoNeedsBoth")}</p>
                )}
                <label className="check">
                  <input
                    type="checkbox"
                    checked={shared.allowModelChoice}
                    onChange={(event) => update({ allowModelChoice: event.target.checked })}
                  />
                  <span>
                    <strong>{t("allowChoice")}</strong>
                    <small>{t("allowChoiceHint")}</small>
                  </span>
                </label>
              </section>
            </>
          )}

          {activeTab === "usage" && (
            <>
              {isAdmin && (
                <RequestsCard
                  project={project}
                  shared={settings.shared}
                  onApproved={(next) => onSaved({ ...settings, shared: next, canManage })}
                />
              )}
              <UsageCard
                project={project}
                userId={userId}
                isAdmin={isAdmin}
                options={optionsFor(usageView)}
                shared={usageView}
                types={types}
                currency={isAdmin ? shared.currency : usageView.currency}
                onCurrency={isAdmin ? (currency) => update({ currency }) : undefined}
                onPrice={isAdmin ? setPrice : undefined}
                onLimits={isAdmin ? (limits) => update({ limits }) : undefined}
              />
            </>
          )}

          {activeTab === "activity" && <ActivityTab project={project} userId={userId} isAdmin={isAdmin} />}

          {activeTab === "insights" && (
            <InsightsTab
              project={project}
              shared={view("insights")}
              options={savedOptions}
              onChange={(patch) => update({ insights: { ...shared.insights, ...patch } })}
            />
          )}

          {activeTab === "fields" && <FieldMapping project={project} fields={shared.fields} onChange={(fields) => update({ fields })} />}

          {activeTab === "safety" && <SafetyTab project={project} safety={shared.safety} onChange={(safety) => update({ safety })} />}

          {activeTab === "health" && <HealthTab health={shared.health} onChange={(health) => update({ health })} />}

          {activeTab === "features" && <FeaturesTab features={shared.features} onChange={(features) => update({ features })} />}

          {activeTab === "grounding" && (
            <KnowledgeTab
              project={project}
              grounding={shared.grounding}
              connections={shared.connections}
              embedding={embeddingTarget({ ...settings, shared, personalKeys })}
              canManage={isAdmin}
              onChange={(grounding) => update({ grounding })}
            />
          )}

          {activeTab === "teammates" && (
            <TeammatesTab
              project={project}
              userName={userName}
              settings={shared.teammates}
              canManage={isAdmin}
              onChange={(teammates) => update({ teammates })}
            />
          )}

          {activeTab === "documents" && <TemplatesTab project={project} />}

          {activeTab === "prompts" && (
            <PromptsCard project={project} prompts={shared.teamPrompts} onChange={(teamPrompts) => update({ teamPrompts })} />
          )}

          {activeTab === "instructions" && (
            <>
              <section className="card">
                <h2>{t("languageTitle")}</h2>
                <p className="hint">{t("languageHint")}</p>
                <div className="field">
                  <label htmlFor="content-language">{t("contentLanguage")}</label>
                  <select
                    id="content-language"
                    className="input"
                    value={shared.contentLanguage}
                    onChange={(event) => update({ contentLanguage: toLanguage(event.target.value) || "" })}
                  >
                    <option value="">{t("contentLanguageAuto")}</option>
                    {LANGUAGES.map((language) => (
                      <option key={language.code} value={language.code}>
                        {language.name}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="info-note">{t("codeLanguageNote")}</p>
              </section>

              <section className="card">
                <h2>{t("instructionsTitle")}</h2>
                <p className="hint">{t("instructionsHint")}</p>
                <div className="field">
                  <label htmlFor="brief">{t("briefLabel")}</label>
                  <textarea
                    id="brief"
                    className="textarea"
                    rows={5}
                    maxLength={BRIEF_LIMIT}
                    value={shared.brief}
                    onChange={(event) => update({ brief: event.target.value })}
                    placeholder={t("briefPlaceholder")}
                    aria-describedby="brief-hint"
                  />
                  <p className="hint" id="brief-hint">
                    {t("briefHint", { count: BRIEF_LIMIT - shared.brief.length })}
                  </p>
                </div>
                <div className="field">
                  <label htmlFor="guidance">{t("generalInstructions")}</label>
                  <textarea
                    id="guidance"
                    className="textarea"
                    rows={4}
                    value={shared.defaultSystemPrompt}
                    onChange={(event) => update({ defaultSystemPrompt: event.target.value })}
                    placeholder={t("generalPlaceholder")}
                  />
                </div>

                <h3 className="subheading">{t("perTypeTitle")}</h3>
                <p className="hint">{t("perTypeHint")}</p>
                {Object.entries(shared.workItemTypePrompts || {}).map(([type, value]) => (
                  <div className="type-prompt" key={type}>
                    <div className="type-prompt-head">
                      <span className="type-badge">{type}</span>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={t("removeTypeInstructions", { type })}
                        onClick={() => removeTypePrompt(type)}
                      >
                        <IconTrash size={16} />
                      </button>
                    </div>
                    <textarea
                      className="textarea"
                      rows={4}
                      aria-label={t("typeInstructions", { type })}
                      value={value}
                      onChange={(event) => update({ workItemTypePrompts: { ...shared.workItemTypePrompts, [type]: event.target.value } })}
                    />
                  </div>
                ))}
                <div className="type-prompt add">
                  {types.length ? (
                    <select
                      className="input"
                      value={newType}
                      onChange={(event) => setNewType(event.target.value)}
                      aria-label={t("workItemType")}
                    >
                      <option value="">{t("chooseType")}</option>
                      {availableTypes.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="input"
                      value={newType}
                      onChange={(event) => setNewType(event.target.value)}
                      placeholder={t("typePlaceholder")}
                      aria-label={t("workItemType")}
                    />
                  )}
                  <textarea
                    className="textarea"
                    rows={3}
                    value={newPrompt}
                    onChange={(event) => setNewPrompt(event.target.value)}
                    placeholder={t("typePromptPlaceholder")}
                    aria-label={t("instructions")}
                  />
                  <div>
                    <button type="button" className="btn" onClick={addTypePrompt} disabled={!newType.trim() || !newPrompt.trim()}>
                      {t("addInstructions")}
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === "preferences" && preferencesCard}

          {activeTab === "project" && (
            <section className="card">
              <h2>{t("projectConfig")}</h2>
              <p className="hint">{t("readOnlyHint")}</p>
              <dl className="summary">
                <dt>{t("connectionsShort")}</dt>
                <dd>
                  {settings.shared.connections.length
                    ? settings.shared.connections.map((connection) => (
                        <div className="summary-connection" key={connection.id}>
                          <strong>{connection.name}</strong>
                          <small>
                            {t(PROVIDER_LABELS[connection.provider])} · {connection.sharedKey ? t("sharedByProject") : t("eachOwnKey")}
                          </small>
                          <div>
                            {connection.models.map((model) => (
                              <span className="type-badge" key={model.id}>
                                {model.label || model.id} · {t(model.tier === "fast" ? "tierFast" : "tierSmart")}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))
                    : t("notSet")}
                </dd>
                <dt>{t("defaultModel")}</dt>
                <dd>{choiceLabel(settings.shared.defaultModel, savedOptions)}</dd>
                <dt>{t("modelChoice")}</dt>
                <dd>{settings.shared.allowModelChoice ? t("allowedShort") : t("fixedShort")}</dd>
                <dt>{t("contentLanguage")}</dt>
                <dd>{contentLanguageLabel(settings.shared.contentLanguage)}</dd>
                <dt>{t("typeInstructionsShort")}</dt>
                <dd>
                  {configuredTypes.length
                    ? configuredTypes.map((type) => (
                        <span className="type-badge" key={type}>
                          {type}
                        </span>
                      ))
                    : t("none")}
                </dd>
              </dl>
              <p className="info-note">{t("codeLanguageNote")}</p>
            </section>
          )}

          {activeTab === "memory" && <MemoryCard project={project} />}
          {activeTab === "alerts" && (
            <React.Suspense fallback={<p className="hint">{t("loading")}</p>}>
              <AlertsTab project={project} />
            </React.Suspense>
          )}
          {activeTab === "check" && <CheckSetupCard project={project} settings={settings} options={savedOptions} />}
        </div>

        {saveable && (
          <div className="settings-footer">
            {shownStatus && (
              <span className={`status ${shownStatus.kind === "saved" ? "ok" : shownStatus.kind}`} role="status">
                {shownStatus.text}
              </span>
            )}
            {!shownStatus && activeDirty && <span className="status info">{t("unsavedChanges")}</span>}
            <span className="spacer" />
            {(activeTab === "models" || activeTab === "preferences") && (
              <button type="button" className="btn" onClick={() => void test()} disabled={busy}>
                {t("testModels")}
              </button>
            )}
            {activeDirty && (
              <button type="button" className="btn btn-ghost" onClick={discard} disabled={busy}>
                {t("discardChanges")}
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy || !activeDirty}>
              {activeTab === "preferences" ? t("saveMine") : t("save")}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
