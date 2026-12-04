import * as React from "react";
import { Favourite, isFavourite, loadFavourites, loadRecents, toggleFavourite } from "./favourites";
import { IconStar } from "./icons";
import {
  Capability,
  capabilities,
  EXPLORE_GROUPS,
  ExploreGroup,
  ExploreKind,
  KIND_LABELS,
  quickStarts,
  ROLE_LABELS,
  SuggestedCard,
  teamPromptCard,
} from "../assistant/explore";
import { getLanguage, t } from "../i18n";
import { IconBoard, IconChart, IconComment, IconDownload, IconEdit, IconPin, IconSearch, IconUpload, IconUsers } from "./icons";
import { Role, ROLES, TeamPrompt } from "../settings/settingsStore";

export { teamPromptCard } from "../assistant/explore";
export type { SuggestedCard } from "../assistant/explore";

/** Team prompts by category, pinned ones first in each; prompts without a category come last. */
export function promptCategories(prompts: TeamPrompt[]): { category: string; prompts: TeamPrompt[] }[] {
  const groups = new Map<string, TeamPrompt[]>();
  for (const prompt of prompts) {
    const category = prompt.category || "";
    groups.set(category, [...(groups.get(category) || []), prompt]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (!a ? 1 : !b ? -1 : a.localeCompare(b, getLanguage())))
    .map(([category, list]) => ({ category, prompts: [...list].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)) }));
}

interface ExplorerProps {
  /** Team prompts and suggestions for this page, shown first. */
  suggested: SuggestedCard[];
  /** Every team prompt, for the Team prompts tab and search. */
  teamPrompts?: TeamPrompt[];
  /** The person's role; its quick starts replace the general suggestions. Without onRole, roles are not offered. */
  role?: Role | "";
  onRole?: (role: Role | "") => void;
  onPick: (prompt: string, edit: boolean) => void;
  /** Opens the file picker for a capability that starts from a file; without it those capabilities are left out. */
  onUpload?: () => void;
  /** Inside the message box panel instead of the empty chat. */
  compact?: boolean;
  /** Enables personal favourites and recent prompts, kept in this browser per project. */
  projectId?: string;
}

const KIND_ICONS: Record<ExploreKind, (props: { size?: number }) => React.JSX.Element> = {
  chart: IconChart,
  board: IconBoard,
  document: IconDownload,
  session: IconUsers,
  change: IconEdit,
  answer: IconComment,
};

const FavouritesContext = React.createContext<{ list: Favourite[]; toggle: (entry: Favourite) => void } | undefined>(undefined);

/** A star that adds the prompt to this person's favourites, or removes it. */
function Star({ entry }: { entry: Favourite }): React.JSX.Element | null {
  const favourites = React.useContext(FavouritesContext);
  if (!favourites) return null;
  const on = isFavourite(favourites.list, entry.prompt);
  return (
    <button
      type="button"
      className={`icon-button small explore-star ${on ? "on" : ""}`}
      aria-pressed={on}
      aria-label={t(on ? "favouriteRemove" : "favouriteAdd")}
      title={t(on ? "favouriteRemove" : "favouriteAdd")}
      onClick={(event) => {
        event.stopPropagation();
        favourites.toggle(entry);
      }}
    >
      <IconStar size={14} filled={on} />
    </button>
  );
}

function ExploreItem({
  capability,
  onPick,
  onUpload,
}: {
  capability: Capability;
  onPick: ExplorerProps["onPick"];
  onUpload?: () => void;
}): React.JSX.Element {
  const Icon = capability.upload ? IconUpload : KIND_ICONS[capability.kind];
  return (
    <div className="explore-item-wrap">
      <button
        type="button"
        className="explore-item"
        onClick={() => (capability.upload ? onUpload?.() : onPick(capability.prompt, capability.edit))}
        title={capability.upload ? capability.detail : capability.prompt}
      >
        <span className={`explore-icon kind-${capability.kind}`} aria-hidden="true">
          <Icon size={16} />
        </span>
        <span className="explore-text">
          <strong>{capability.title}</strong>
          <span>{capability.detail}</span>
        </span>
        <em className={`explore-kind kind-${capability.kind}`}>{t(KIND_LABELS[capability.kind])}</em>
      </button>
      {!capability.upload && (
        <Star entry={{ title: capability.title, prompt: capability.prompt, ...(capability.edit ? { edit: true } : {}) }} />
      )}
    </div>
  );
}

/** Everything StrideAI can do, grouped, with what each one gives back; picking one asks it or starts the message. */
export function Explorer({
  suggested,
  teamPrompts = [],
  role = "",
  onRole,
  onPick,
  onUpload,
  compact,
  projectId,
}: ExplorerProps): React.JSX.Element {
  const hasSuggested = suggested.length > 0 || !!onRole;
  const [favourites, setFavourites] = React.useState<Favourite[]>(() => (projectId ? loadFavourites(projectId) : []));
  const recents = React.useMemo(() => (projectId ? loadRecents(projectId) : []), [projectId]);
  const favouriteActions = React.useMemo(
    () =>
      projectId
        ? { list: favourites, toggle: (entry: Favourite) => setFavourites(toggleFavourite(projectId, favourites, entry)) }
        : undefined,
    [projectId, favourites],
  );
  const hasMine = favourites.length > 0 || recents.length > 0;
  const [group, setGroup] = React.useState<ExploreGroup | "suggested" | "team" | "mine">(
    favourites.length ? "mine" : hasSuggested ? "suggested" : "charts",
  );
  const [search, setSearch] = React.useState("");
  const tabsRef = React.useRef<HTMLDivElement>(null);
  const [moreTabs, setMoreTabs] = React.useState(false);
  React.useEffect(() => {
    const row = tabsRef.current;
    if (!row || typeof ResizeObserver === "undefined") return undefined;
    const update = () => setMoreTabs(row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(row);
    row.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      row.removeEventListener("scroll", update);
    };
  }, []);
  // A capability that starts from a file needs the page's file picker.
  const all = capabilities().filter((item) => !item.upload || !!onUpload);
  const query = search.trim().toLocaleLowerCase(getLanguage());
  const matches = (text: string) => text.toLocaleLowerCase(getLanguage()).includes(query);
  const found = query
    ? all.filter((item) => matches(item.title) || matches(item.detail) || matches(item.prompt) || matches(item.words || ""))
    : [];
  const teamCards = teamPrompts.length ? teamPrompts.map(teamPromptCard) : suggested.filter((item) => item.team);
  const foundTeam = query ? teamCards.filter((item) => matches(item.title) || matches(item.prompt) || matches(item.badge || "")) : [];
  const tabs: { id: ExploreGroup | "suggested" | "team" | "mine"; label: string }[] = [
    ...(hasMine ? [{ id: "mine" as const, label: t("exploreMine") }] : []),
    ...(hasSuggested ? [{ id: "suggested" as const, label: t("exploreSuggested") }] : []),
    ...(teamPrompts.length ? [{ id: "team" as const, label: t("exploreTeam") }] : []),
    ...EXPLORE_GROUPS.map((entry) => ({ id: entry.id, label: t(entry.label) })),
  ];
  const suggestionButtons = (list: SuggestedCard[], badges = true) =>
    list.map((item) => (
      <div className="suggestion-wrap" key={item.key}>
        <button type="button" className={`suggestion ${item.team ? "team" : ""}`} onClick={() => onPick(item.prompt, false)}>
          <strong>
            {item.pinned && (
              <span className="suggestion-pin" role="img" aria-label={t("promptPinned")}>
                <IconPin size={12} />
              </span>
            )}
            {item.title}
            {badges && item.team && <em className="suggestion-badge">{item.badge || t("teamPromptBadge")}</em>}
          </strong>
          <span>{item.detail}</span>
        </button>
        <Star entry={{ title: item.title, prompt: item.prompt }} />
      </div>
    ));
  const mineButtons = (list: Favourite[]) =>
    list.map((item) => (
      <div className="suggestion-wrap" key={item.prompt}>
        <button type="button" className="suggestion" onClick={() => onPick(item.prompt, !!item.edit)} title={item.prompt}>
          <strong>{item.title || item.prompt.slice(0, 60)}</strong>
          <span>{item.prompt.length > 90 ? `${item.prompt.slice(0, 88)}…` : item.prompt}</span>
        </button>
        <Star entry={item} />
      </div>
    ));
  const pinned = suggested.filter((item) => item.pinned);
  return (
    <FavouritesContext.Provider value={favouriteActions}>
      <div className={`explorer ${compact ? "compact" : ""}`}>
        <label className="explore-search">
          <IconSearch size={16} />
          <input
            type="search"
            value={search}
            placeholder={t("exploreSearch")}
            aria-label={t("exploreSearch")}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className={`explore-tabs ${moreTabs ? "more" : ""}`} ref={tabsRef} role="tablist" aria-label={t("exploreTitle")}>
          {tabs.map((tab) => (
            <button
              type="button"
              role="tab"
              key={tab.id}
              aria-selected={!query && group === tab.id}
              className={`explore-tab ${!query && group === tab.id ? "on" : ""}`}
              onClick={() => {
                setGroup(tab.id);
                setSearch("");
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {query ? (
          <div className="explore-grid">
            {foundTeam.length > 0 && <div className="suggestions explore-team">{suggestionButtons(foundTeam)}</div>}
            {found.map((item) => (
              <ExploreItem key={item.id} capability={item} onPick={onPick} onUpload={onUpload} />
            ))}
            {!found.length && !foundTeam.length && <p className="explore-empty">{t("exploreNoMatch")}</p>}
          </div>
        ) : group === "mine" ? (
          <div className="explore-library" role="tabpanel">
            {favourites.length > 0 && (
              <div className="explore-category">
                <h3>{t("exploreFavourites")}</h3>
                <div className="suggestions">{mineButtons(favourites)}</div>
              </div>
            )}
            {recents.length > 0 && (
              <div className="explore-category">
                <h3>{t("exploreRecent")}</h3>
                <div className="suggestions">{mineButtons(recents)}</div>
              </div>
            )}
            {!favourites.length && <p className="explore-empty">{t("exploreFavouritesHint")}</p>}
          </div>
        ) : group === "suggested" ? (
          <>
            {onRole && (
              <div className="role-row" role="group" aria-label={t("roleLabel")}>
                <span>{t("roleLabel")}</span>
                {ROLES.map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={`role-chip ${role === item ? "on" : ""}`}
                    aria-pressed={role === item}
                    onClick={() => onRole(role === item ? "" : item)}
                  >
                    {t(ROLE_LABELS[item])}
                  </button>
                ))}
              </div>
            )}
            {role ? (
              <>
                {pinned.length > 0 && <div className="suggestions">{suggestionButtons(pinned)}</div>}
                <div className="explore-grid role-starts">
                  {quickStarts(role).map((item) => (
                    <ExploreItem key={item.id} capability={item} onPick={onPick} onUpload={onUpload} />
                  ))}
                </div>
              </>
            ) : (
              <div className="suggestions">{suggestionButtons(suggested)}</div>
            )}
          </>
        ) : group === "team" ? (
          <div className="explore-library" role="tabpanel">
            {promptCategories(teamPrompts).map((entry, index, list) => (
              <div className="explore-category" key={entry.category || "-"}>
                {(list.length > 1 || entry.category) && <h3>{entry.category || t("promptNoCategory")}</h3>}
                <div className="suggestions">{suggestionButtons(entry.prompts.map(teamPromptCard), false)}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="explore-grid" role="tabpanel">
            {all
              .filter((item) => item.group === group)
              .map((item) => (
                <ExploreItem key={item.id} capability={item} onPick={onPick} onUpload={onUpload} />
              ))}
          </div>
        )}
      </div>
    </FavouritesContext.Provider>
  );
}
