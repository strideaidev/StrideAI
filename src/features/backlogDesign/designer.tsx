// The Backlog designer: a full-screen panel over the chat where the person reviews the designed backlog before anything
// is created. The tree on the left (or on top, in a narrow panel), the selected item's editor on the right, and a
// delivery-order view by sprint. Every change is saved in this browser at once; Create proposes one approval.
import * as React from "react";
import { createPortal } from "react-dom";
import { CardActionsContext, typeColor } from "../../chat/cards";
import { IconAlert, IconBack, IconCheck, IconClose, IconEdit, IconExternal, IconRetry, IconSearch, IconSpark } from "../../chat/icons";
import { t } from "../../i18n";
import { tb, UiKey, useBacklogTexts } from "./texts";
import { errorText } from "../../lib/errors";
import { AppEnvContext } from "../../platform/appEnv";
import { findPeople, listTeamMembers, Person, workItemUrl } from "../../platform/ado";
import { DEFAULT_SCALE } from "../estimate/estimate";
import { needsAttention } from "./checks";
import { buildEntries, entryCounts, MAX_CREATE } from "./createPlan";
import { loadDraft, saveDraft, setSkipped } from "./draftStore";
import { completeness } from "./fieldPlan";
import { keywordsFor, parseScenarios, scenariosText } from "./gherkin";
import { parentRoles } from "./levels";
import { descendants, DesignItem, Draft, FieldSpec, FieldValue, Flag, Role, treeOrder } from "./model";
import { rewriteItem } from "./rewrite";
import { deliveryOrder } from "./sequence";
import { CREATE_BACKLOG } from "./toolsBacklogDesign";

type View = "all" | "attention" | "order";

const EDITABLE_KINDS = new Set(["pick", "number", "text", "html", "boolean", "date", "tags", "identity"]);
const ROLE_KEYS: Record<Role, UiKey> = {
  epic: "backlogRoleEpic",
  feature: "backlogRoleFeature",
  story: "backlogRoleStory",
  task: "backlogRoleTask",
  bug: "backlogRoleBug",
  testCase: "backlogRoleTestCase",
};
const FLAG_KEYS: Record<Flag["kind"], UiKey> = {
  unverified: "backlogFlagUnverified",
  copied: "backlogFlagCopied",
  lowFit: "backlogFlagLowFit",
  tooBig: "backlogFlagTooBig",
  noCriteria: "backlogFlagNoCriteria",
  needsPerson: "backlogFlagNeedsPerson",
  needsChoice: "backlogFlagNeedsChoice",
  aiGuess: "backlogFlagAiGuess",
  duplicate: "backlogFlagDuplicate",
  wrongLevel: "backlogFlagWrongLevel",
  rules: "backlogFlagRules",
};
const SOURCE_KEYS: Record<FieldValue["source"], UiKey> = {
  document: "backlogSourceDocument",
  remembered: "backlogSourceRemembered",
  ai: "backlogSourceAi",
  guess: "backlogSourceGuess",
  estimate: "backlogSourceEstimate",
  default: "backlogSourceDefault",
  team: "backlogSourceTeam",
  sprint: "backlogSourceSprint",
  you: "backlogSourceYou",
};

export const roleLabel = (role: Role) => tb(ROLE_KEYS[role]);

/** The designer, opened from the design card. Renders into the page body so it covers the whole panel. */
export function BacklogDesigner({ draftId, onClose }: { draftId: string; onClose(): void }): React.JSX.Element {
  useBacklogTexts();
  const env = React.useContext(AppEnvContext);
  const [draft, setDraft] = React.useState<Draft | null>();
  const [problem, setProblem] = React.useState("");
  React.useEffect(() => {
    if (!env) return;
    let live = true;
    loadDraft(env.project.id, draftId)
      .then((loaded) => live && setDraft(loaded || null))
      .catch((error) => live && setProblem(errorText(error)));
    return () => {
      live = false;
    };
  }, [env, draftId]);
  const body =
    draft === undefined && !problem ? (
      <div className="bd-overlay bd-center" role="dialog" aria-modal="true" aria-label={tb("backlogDesignerTitle")}>
        <p className="hint">{tb("backlogLoading")}</p>
      </div>
    ) : !draft ? (
      <div className="bd-overlay bd-center" role="dialog" aria-modal="true" aria-label={tb("backlogDesignerTitle")}>
        <p>{problem || t("backlogDraftMissing")}</p>
        <button type="button" className="btn" onClick={onClose}>
          {t("close")}
        </button>
      </div>
    ) : (
      <Designer initial={draft} onClose={onClose} />
    );
  return createPortal(body, document.body);
}

function useSaver(draft: Draft): { flush(): Promise<void>; failed: boolean } {
  const [failed, setFailed] = React.useState(false);
  const latest = React.useRef(draft);
  const timer = React.useRef<number | undefined>(undefined);
  const flush = React.useCallback(async () => {
    window.clearTimeout(timer.current);
    try {
      await saveDraft(latest.current);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  React.useEffect(() => {
    if (latest.current === draft) return;
    latest.current = draft;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 400);
  }, [draft, flush]);
  React.useEffect(() => () => void flush(), [flush]);
  return { flush, failed };
}

function Designer({ initial, onClose }: { initial: Draft; onClose(): void }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const [draft, setDraft] = React.useState(initial);
  const [view, setView] = React.useState<View>(() =>
    initial.items.some((item) => item.include && needsAttention(item)) ? "attention" : "all",
  );
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState<string | undefined>(
    () => (initial.items.find((item) => item.include && needsAttention(item)) || initial.items[0])?.ref,
  );
  const [editing, setEditing] = React.useState(false);
  const [applySprints, setApplySprints] = React.useState(false);
  const saver = useSaver(draft);
  const dialog = React.useRef<HTMLDivElement>(null);

  const update = React.useCallback((ref: string, patch: Partial<DesignItem>) => {
    setDraft((current) => ({ ...current, items: current.items.map((item) => (item.ref === ref ? { ...item, ...patch } : item)) }));
  }, []);
  const setInclude = (ref: string, include: boolean) =>
    setDraft((current) => {
      // A parent's choice carries to everything under it; a child switched on switches its parents on.
      const affected = descendants(current.items, ref);
      affected.add(ref);
      const byRef = new Map(current.items.map((item) => [item.ref, item]));
      if (include) {
        let cursor = byRef.get(ref);
        while (cursor) {
          affected.add(cursor.ref);
          const up = cursor.role === "testCase" ? cursor.testsRef : cursor.parentRef;
          cursor = up ? byRef.get(up) : undefined;
        }
      }
      return { ...current, items: current.items.map((item) => (affected.has(item.ref) && !item.createdId ? { ...item, include } : item)) };
    });

  const ordered = React.useMemo(() => treeOrder(draft.items), [draft.items]);
  const needle = query.trim().toLowerCase();
  const visible = ordered.filter(
    ({ item }) =>
      (view !== "attention" || needsAttention(item)) &&
      (!needle || `${item.ref} ${item.title} ${item.type}`.toLowerCase().includes(needle)),
  );
  const current = draft.items.find((item) => item.ref === selected);
  const entries = React.useMemo(() => buildEntries(draft, { applySprints }), [draft, applySprints]);
  const counts = entryCounts(entries);
  const attention = draft.items.filter((item) => item.include && !item.createdId && needsAttention(item)).length;
  const included = draft.items.filter((item) => item.include && !item.createdId).length;
  const tooMany = included > MAX_CREATE;

  const close = () => {
    void saver.flush().finally(onClose);
  };
  const create = async () => {
    if (!actions?.propose || !entries.length) return;
    await saver.flush();
    actions.propose(CREATE_BACKLOG, { draftId: draft.id, title: draft.source.name, counts, applySprints });
    onClose();
  };
  React.useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>(".bd-head-title")?.focus();
    return () => previous?.focus?.();
  }, []);

  const onTreeKey = (event: React.KeyboardEvent) => {
    const index = visible.findIndex(({ item }) => item.ref === selected);
    const move = (to: number) => {
      const next = visible[Math.max(0, Math.min(visible.length - 1, to))];
      if (!next) return;
      setSelected(next.item.ref);
      event.preventDefault();
      window.requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>(`[data-ref="${CSS.escape(next.item.ref)}"]`)?.focus());
    };
    if (event.key === "ArrowDown") move(index + 1);
    else if (event.key === "ArrowUp") move(index - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(visible.length - 1);
    else if (event.key === " " && current && !current.createdId) {
      event.preventDefault();
      setInclude(current.ref, !current.include);
    } else if (event.key === "Enter" && current) {
      event.preventDefault();
      setEditing(true);
    }
  };

  return (
    <div
      ref={dialog}
      className="bd-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bd-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          if (editing) setEditing(false);
          else close();
        }
      }}
    >
      <header className="bd-head">
        <div className="bd-head-main">
          <h2 id="bd-title" className="bd-head-title" tabIndex={-1}>
            {tb("backlogDesignerTitle")}
          </h2>
          <span className="bd-head-source" title={draft.source.name}>
            {draft.source.name}
            {draft.team ? ` · ${draft.team.name}` : ""}
          </span>
        </div>
        <span className={`bd-save ${saver.failed ? "failed" : ""}`} aria-live="polite">
          {saver.failed ? tb("backlogSaveFailed") : tb("backlogSaved")}
        </span>
        <button type="button" className="icon-button" aria-label={t("close")} title={t("close")} onClick={close}>
          <IconClose size={16} />
        </button>
      </header>

      <div className="bd-toolbar">
        <div className="bd-tabs" role="tablist" aria-label={tb("backlogViews")}>
          {(
            [
              ["all", tb("backlogViewAll", { count: draft.items.length })],
              ["attention", tb("backlogViewAttention", { count: attention })],
              ["order", tb("backlogViewOrder")],
            ] as [View, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              className={`bd-tab ${view === key ? "on" : ""}`}
              onClick={() => setView(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {view !== "order" && (
          <label className="bd-search">
            <IconSearch size={14} />
            <input
              type="search"
              value={query}
              placeholder={tb("backlogSearch")}
              aria-label={tb("backlogSearch")}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        )}
      </div>

      <DraftNotes draft={draft} />

      <div className={`bd-body ${editing ? "editing" : ""}`}>
        <div className="bd-list">
          {view === "order" ? (
            <SequenceView draft={draft} selected={selected} onSelect={(ref) => (setSelected(ref), setEditing(true))} />
          ) : visible.length ? (
            <div className="bd-tree" role="tree" aria-label={tb("backlogTree")} onKeyDown={onTreeKey}>
              {visible.map(({ item, depth }) => (
                <TreeRow
                  key={item.ref}
                  item={item}
                  depth={view === "all" && !needle ? depth : 0}
                  selected={item.ref === selected}
                  onSelect={() => {
                    setSelected(item.ref);
                    // In a narrow panel the list and the editor take turns, so a click opens the item.
                    if (window.matchMedia?.("(max-width: 760px)").matches) setEditing(true);
                  }}
                  onOpen={() => (setSelected(item.ref), setEditing(true))}
                  onInclude={(include) => setInclude(item.ref, include)}
                />
              ))}
            </div>
          ) : (
            <p className="hint bd-empty">{view === "attention" ? tb("backlogNothingToCheck") : tb("backlogNoMatch")}</p>
          )}
        </div>
        <section className="bd-editor" aria-label={tb("backlogEditor")}>
          {current ? (
            <>
              <button type="button" className="btn btn-ghost small bd-back" onClick={() => setEditing(false)}>
                <IconBack size={14} />
                {tb("backlogBackToList")}
              </button>
              <ItemEditor
                key={current.ref}
                draft={draft}
                item={current}
                keywordsCode={draft.keywords}
                onChange={(patch) => update(current.ref, patch)}
                onDraft={setDraft}
              />
            </>
          ) : (
            <p className="hint bd-empty">{tb("backlogPickItem")}</p>
          )}
        </section>
      </div>

      <footer className="bd-foot">
        {draft.sprints && draft.sprints.length > 0 && (
          <label className="bd-check">
            <input type="checkbox" checked={applySprints} onChange={(event) => setApplySprints(event.target.checked)} />
            {tb("backlogApplySprints")}
          </label>
        )}
        <span className="bd-foot-count">
          {counts.updated
            ? tb("backlogNewAndUpdates", { count: counts.created, updated: counts.updated })
            : tb("backlogNewOnly", { count: counts.created })}
          {attention > 0 && (
            <button type="button" className="link-button bd-foot-attention" onClick={() => setView("attention")}>
              <IconAlert size={13} />
              {tb("backlogToCheck", { count: attention })}
            </button>
          )}
        </span>
        <span className="spacer" />
        {tooMany && <span className="hint">{tb("backlogTooMany", { max: MAX_CREATE })}</span>}
        <button
          type="button"
          className="btn btn-primary"
          disabled={!entries.length || !actions?.propose || tooMany}
          onClick={() => void create()}
        >
          <IconCheck size={14} />
          {tb("backlogCreateButton", { count: entries.length })}
        </button>
      </footer>
    </div>
  );
}

function DraftNotes({ draft }: { draft: Draft }): React.JSX.Element | null {
  const notes: string[] = [];
  if (draft.notes.includes("noFeatureLevel")) notes.push(tb("backlogNoteNoFeature"));
  if (draft.notes.includes("cut")) notes.push(tb("backlogNoteCut"));
  const suspicious = draft.notes.find((note) => note.startsWith("suspicious:"));
  if (suspicious) notes.push(tb("backlogNoteSuspicious", { count: suspicious.split(":")[1] }));
  if (draft.items.some((item) => item.reimport === "unchanged")) notes.push(tb("backlogNoteReimport"));
  if (!notes.length && !draft.openQuestions.length) return null;
  return (
    <div className="bd-notes">
      {notes.map((note) => (
        <p key={note} className="bd-note" role="note">
          <IconAlert size={13} /> {note}
        </p>
      ))}
      {draft.openQuestions.length > 0 && (
        <details className="bd-questions">
          <summary>{tb("backlogOpenQuestions", { count: draft.openQuestions.length })}</summary>
          <ul>
            {draft.openQuestions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function TypeTag({ item }: { item: DesignItem }): React.JSX.Element {
  return (
    <span className="bd-type" style={{ "--type-color": typeColor(item.type) } as React.CSSProperties} title={item.type}>
      {item.type}
    </span>
  );
}

function TreeRow({
  item,
  depth,
  selected,
  onSelect,
  onOpen,
  onInclude,
}: {
  item: DesignItem;
  depth: number;
  selected: boolean;
  onSelect(): void;
  onOpen(): void;
  onInclude(include: boolean): void;
}): React.JSX.Element {
  const env = React.useContext(AppEnvContext);
  const flagged = needsAttention(item);
  return (
    <div
      role="treeitem"
      aria-level={depth + 1}
      aria-selected={selected}
      aria-checked={item.createdId ? undefined : item.include}
      tabIndex={selected ? 0 : -1}
      data-ref={item.ref}
      className={`bd-row ${selected ? "on" : ""} ${item.include || item.createdId ? "" : "off"}`}
      style={{ "--depth": depth } as React.CSSProperties}
      onClick={onSelect}
      onDoubleClick={onOpen}
    >
      {item.createdId ? (
        <a
          className="bd-created"
          href={env ? workItemUrl(env.project, item.createdId) : undefined}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => event.stopPropagation()}
        >
          #{item.createdId}
        </a>
      ) : (
        <input
          type="checkbox"
          tabIndex={-1}
          checked={item.include}
          aria-label={tb("backlogInclude", { title: item.title })}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => onInclude(event.target.checked)}
        />
      )}
      <TypeTag item={item} />
      <span className="bd-row-title">{item.title}</span>
      {item.reimport && (
        <span className={`bd-pill ${item.reimport}`}>
          {item.reimport === "changed" ? tb("backlogUpdatesItem", { id: item.existingId ?? "" }) : tb("backlogUnchanged")}
        </span>
      )}
      {item.points !== undefined && (item.role === "story" || item.role === "bug") && (
        <span className="bd-points" title={tb("backlogPoints")}>
          {item.points}
        </span>
      )}
      {flagged && (
        <span className="bd-flag" title={item.flags.map((flag) => tb(FLAG_KEYS[flag.kind])).join("\n")} aria-label={tb("backlogNeedsLook")}>
          <IconAlert size={13} />
        </span>
      )}
      <button
        type="button"
        tabIndex={-1}
        className="icon-button small bd-row-open"
        aria-label={tb("backlogEdit", { title: item.title })}
        onClick={(event) => (event.stopPropagation(), onOpen())}
      >
        <IconEdit size={13} />
      </button>
    </div>
  );
}

function SequenceView({ draft, selected, onSelect }: { draft: Draft; selected?: string; onSelect(ref: string): void }): React.JSX.Element {
  const stories = deliveryOrder(
    draft.items.filter((item) => (item.role === "story" || item.role === "bug") && (item.include || item.createdId)),
  );
  const sprints = draft.sprints || [];
  const groups = [
    ...sprints.map((sprint) => ({
      key: sprint.path,
      name: sprint.name,
      dates: [sprint.start, sprint.finish]
        .filter(Boolean)
        .map((date) => String(date).slice(0, 10))
        .join(" – "),
      stories: stories.filter((story) => story.sprint === sprint.path),
    })),
    {
      key: "",
      name: tb("backlogNotPlanned"),
      dates: "",
      stories: stories.filter((story) => !story.sprint || !sprints.some((sprint) => sprint.path === story.sprint)),
    },
  ].filter((group) => group.stories.length || group.key);
  const byRef = new Map(draft.items.map((item) => [item.ref, item]));
  return (
    <div className="bd-sequence">
      <p className="hint">{draft.velocity ? tb("backlogVelocity", { points: Math.round(draft.velocity) }) : tb("backlogNoVelocity")}</p>
      {groups.map((group) => {
        const points = group.stories.reduce((sum, story) => sum + (story.points || 0), 0);
        const over = !!draft.velocity && !!group.key && points > draft.velocity;
        return (
          <section key={group.key || "none"} className="bd-sprint">
            <header>
              <strong>{group.name}</strong>
              {group.dates && <span className="hint">{group.dates}</span>}
              <span className="spacer" />
              <span className={`bd-sprint-points ${over ? "over" : ""}`}>
                {draft.velocity && group.key
                  ? tb("backlogSprintLoad", { points, velocity: Math.round(draft.velocity) })
                  : tb("backlogSprintPoints", { points })}
              </span>
            </header>
            {group.stories.length ? (
              <ol>
                {group.stories.map((story) => (
                  <li key={story.ref}>
                    <button
                      type="button"
                      className={`bd-seq-item ${selected === story.ref ? "on" : ""}`}
                      onClick={() => onSelect(story.ref)}
                    >
                      <TypeTag item={story} />
                      <span className="bd-row-title">{story.title}</span>
                      {story.points !== undefined && <span className="bd-points">{story.points}</span>}
                    </button>
                    {story.dependsOn.length > 0 && (
                      <span className="hint bd-after">
                        {tb("backlogAfter", {
                          items: story.dependsOn
                            .map((ref) => byRef.get(ref)?.title)
                            .filter(Boolean)
                            .join(", "),
                        })}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="hint">{tb("backlogSprintEmpty")}</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

// ---- The item editor ----

function ItemEditor({
  draft,
  item,
  keywordsCode,
  onChange,
  onDraft,
}: {
  draft: Draft;
  item: DesignItem;
  keywordsCode: string;
  onChange(patch: Partial<DesignItem>): void;
  onDraft(next: (current: Draft) => Draft): void;
}): React.JSX.Element {
  const env = React.useContext(AppEnvContext);
  const actions = React.useContext(CardActionsContext);
  const keywords = keywordsFor(keywordsCode);
  const locked = !!item.createdId;
  const id = (name: string) => `bd-${item.ref}-${name}`;
  const [criteria, setCriteria] = React.useState(() => scenariosText(item.scenarios, keywords));
  const [instruction, setInstruction] = React.useState("");
  const [rewriting, setRewriting] = React.useState(false);
  const [rewriteProblem, setRewriteProblem] = React.useState("");
  const byRef = new Map(draft.items.map((entry) => [entry.ref, entry]));
  const parentChoices = parentRoles(item.role, draft.roles, draft.bugsBehavior);
  const parents = draft.items.filter(
    (entry) => entry.ref !== item.ref && parentChoices.includes(entry.role) && !descendants(draft.items, item.ref).has(entry.ref),
  );
  const testable = draft.items.filter((entry) => entry.role === "story" || entry.role === "bug");
  const isStory = item.role === "story" || item.role === "bug";
  const stories = draft.items.filter((entry) => entry.ref !== item.ref && (entry.role === "story" || entry.role === "bug"));
  const specs = draft.fieldsByType[item.type] || [];
  const skipped = draft.skipped[item.type] || [];
  const shown = specs.filter((spec) => EDITABLE_KINDS.has(spec.kind) && !skipped.includes(spec.ref));
  const hiddenSpecs = specs.filter((spec) => skipped.includes(spec.ref));
  const filled = completeness(item, specs, skipped);
  const scale = [...new Set([...DEFAULT_SCALE, 0, 20, ...(item.points !== undefined ? [item.points] : [])])].sort((a, b) => a - b);

  const setField = (ref: string, value: FieldValue["value"] | undefined) => {
    const fields = { ...item.fields };
    if (value === undefined || value === "") delete fields[ref];
    else fields[ref] = { value, source: "you" };
    // A person's choice answers the flag about that field.
    onChange({
      fields,
      flags: item.flags.filter((flag) => flag.detail !== ref || !["needsPerson", "needsChoice", "aiGuess"].includes(flag.kind)),
    });
  };
  const toggleSkip = async (spec: FieldSpec, skip: boolean) => {
    if (!env) return;
    const next = await setSkipped(env.project.id, item.type, spec.ref, skip).catch(() => undefined);
    if (next) onDraft((current) => ({ ...current, skipped: next }));
  };
  const rewrite = async () => {
    if (!actions?.complete || !instruction.trim()) return;
    setRewriting(true);
    setRewriteProblem("");
    try {
      const result = await rewriteItem(actions.complete, item, instruction.trim(), draft.language);
      onChange({
        title: result.title,
        description: result.description,
        scenarios: isStory ? result.scenarios : item.scenarios,
        checklist: result.checklist,
        ...(item.role === "bug" && result.reproSteps ? { reproSteps: result.reproSteps } : {}),
        flags: item.flags.filter((flag) => flag.kind !== "copied" && flag.kind !== "noCriteria"),
      });
      setCriteria(scenariosText(isStory ? result.scenarios : item.scenarios, keywords));
      setInstruction("");
    } catch (error) {
      setRewriteProblem(errorText(error));
    } finally {
      setRewriting(false);
    }
  };

  return (
    <div className="bd-item">
      <div className="bd-item-head">
        <TypeTag item={item} />
        <span className="hint">
          {roleLabel(item.role)} · {item.ref}
          {item.section ? ` · ${item.section}` : ""}
        </span>
        <span className="spacer" />
        {!locked && (
          <label className="bd-check">
            <input type="checkbox" checked={item.include} onChange={(event) => onChange({ include: event.target.checked })} />
            {tb("backlogIncludeShort")}
          </label>
        )}
      </div>
      {locked && env && (
        <p className="bd-done">
          <IconCheck size={13} /> {tb("backlogAlreadyCreated", { id: item.createdId ?? "" })}{" "}
          <a href={workItemUrl(env.project, item.createdId!)} target="_blank" rel="noopener noreferrer">
            <IconExternal size={12} />
          </a>
        </p>
      )}
      {item.flags.length > 0 && (
        <ul className="bd-flags">
          {item.flags.map((flag, index) => (
            <li key={index} className={flag.kind === "rules" || flag.kind === "unverified" ? "bad" : ""}>
              <IconAlert size={13} />
              <span>
                {tb(FLAG_KEYS[flag.kind], { detail: fieldName(specs, flag.detail) })}
                {flag.kind === "rules" && flag.detail ? `: ${flag.detail}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      <fieldset disabled={locked} className="bd-fieldset">
        <div className="field">
          <label htmlFor={id("title")}>{tb("backlogFieldTitle")}</label>
          <input
            id={id("title")}
            className="input"
            value={item.title}
            maxLength={255}
            onChange={(event) => onChange({ title: event.target.value })}
          />
        </div>
        {item.role === "testCase" ? (
          <div className="field">
            <label htmlFor={id("tests")}>{tb("backlogTests")}</label>
            <select
              id={id("tests")}
              className="input"
              value={item.testsRef || ""}
              onChange={(event) => onChange({ testsRef: event.target.value || undefined })}
            >
              <option value="">{tb("backlogNothing")}</option>
              {testable.map((entry) => (
                <option key={entry.ref} value={entry.ref}>
                  {entry.type}: {entry.title}
                </option>
              ))}
            </select>
          </div>
        ) : parentChoices.length > 0 ? (
          <div className="field">
            <label htmlFor={id("parent")}>{tb("backlogParent")}</label>
            <select
              id={id("parent")}
              className="input"
              value={item.parentRef || ""}
              onChange={(event) =>
                onChange({ parentRef: event.target.value || undefined, flags: item.flags.filter((flag) => flag.kind !== "wrongLevel") })
              }
            >
              <option value="">
                {item.existingParentId ? tb("backlogExistingParent", { id: item.existingParentId }) : tb("backlogTopLevel")}
              </option>
              {parents.map((entry) => (
                <option key={entry.ref} value={entry.ref}>
                  {entry.type}: {entry.title}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className="field">
          <label htmlFor={id("description")}>{tb("backlogFieldDescription")}</label>
          <textarea
            id={id("description")}
            className="input"
            rows={6}
            value={item.description}
            onChange={(event) => onChange({ description: event.target.value })}
          />
        </div>
        {isStory && (
          <div className="field">
            <label htmlFor={id("criteria")}>{tb("backlogFieldCriteria")}</label>
            <textarea
              id={id("criteria")}
              className="input bd-gherkin"
              rows={Math.min(16, Math.max(5, criteria.split("\n").length + 1))}
              value={criteria}
              spellCheck
              aria-describedby={id("criteria-hint")}
              onChange={(event) => setCriteria(event.target.value)}
              onBlur={() => {
                const scenarios = parseScenarios(criteria);
                onChange({ scenarios, flags: scenarios.length ? item.flags.filter((flag) => flag.kind !== "noCriteria") : item.flags });
              }}
            />
            <span id={id("criteria-hint")} className="hint">
              {tb("backlogCriteriaHint", { scenario: keywords.scenario, given: keywords.given, when: keywords.when, then: keywords.then })}
            </span>
          </div>
        )}
        {item.role !== "task" && item.role !== "testCase" && (
          <div className="field">
            <label htmlFor={id("checklist")}>{tb("backlogFieldChecklist")}</label>
            <textarea
              id={id("checklist")}
              className="input"
              rows={Math.min(8, Math.max(2, item.checklist.length + 1))}
              value={item.checklist.join("\n")}
              placeholder={tb("backlogChecklistHint")}
              onChange={(event) =>
                onChange({
                  checklist: event.target.value
                    .split("\n")
                    .map((line) => line.replace(/^\s*[-*]\s*/, ""))
                    .filter((line, index, all) => line.trim() || index === all.length - 1),
                })
              }
            />
          </div>
        )}
        {item.role === "bug" && (
          <div className="field">
            <label htmlFor={id("repro")}>{tb("backlogFieldRepro")}</label>
            <textarea
              id={id("repro")}
              className="input"
              rows={4}
              value={item.reproSteps || ""}
              onChange={(event) => onChange({ reproSteps: event.target.value })}
            />
          </div>
        )}
        {item.role === "testCase" && <StepsEditor item={item} onChange={onChange} />}

        <div className="bd-grid">
          {isStory && (
            <div className="field">
              <label htmlFor={id("points")}>{tb("backlogPoints")}</label>
              <select
                id={id("points")}
                className="input"
                value={item.points ?? ""}
                onChange={(event) => onChange({ points: event.target.value === "" ? undefined : Number(event.target.value) })}
              >
                <option value="">{tb("backlogNotSized")}</option>
                {scale.map((points) => (
                  <option key={points} value={points}>
                    {points}
                  </option>
                ))}
              </select>
            </div>
          )}
          {item.role === "task" && (
            <div className="field">
              <label htmlFor={id("hours")}>{tb("backlogHours")}</label>
              <input
                id={id("hours")}
                className="input"
                type="number"
                min={0}
                max={200}
                step={0.5}
                value={item.hours ?? ""}
                onChange={(event) => onChange({ hours: event.target.value === "" ? undefined : Math.max(0, Number(event.target.value)) })}
              />
            </div>
          )}
          {isStory && draft.sprints && draft.sprints.length > 0 && (
            <div className="field">
              <label htmlFor={id("sprint")}>{tb("backlogSprint")}</label>
              <select
                id={id("sprint")}
                className="input"
                value={item.sprint || ""}
                onChange={(event) => onChange({ sprint: event.target.value || undefined })}
              >
                <option value="">{tb("backlogNotPlanned")}</option>
                {draft.sprints.map((sprint) => (
                  <option key={sprint.path} value={sprint.path}>
                    {sprint.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {isStory && stories.length > 0 && (
          <div className="field">
            <span className="field-label" id={id("after")}>
              {tb("backlogDependsOn")}
            </span>
            <div className="bd-chips" role="group" aria-labelledby={id("after")}>
              {item.dependsOn.map((ref) => (
                <span key={ref} className="chip on">
                  {byRef.get(ref)?.title || ref}
                  <button
                    type="button"
                    className="bd-chip-x"
                    aria-label={tb("backlogRemoveDependency", { title: byRef.get(ref)?.title || ref })}
                    onClick={() => onChange({ dependsOn: item.dependsOn.filter((other) => other !== ref) })}
                  >
                    <IconClose size={11} />
                  </button>
                </span>
              ))}
              <select
                className="input bd-add"
                value=""
                aria-label={tb("backlogAddDependency")}
                onChange={(event) => event.target.value && onChange({ dependsOn: [...item.dependsOn, event.target.value] })}
              >
                <option value="">{tb("backlogAddDependency")}</option>
                {stories
                  .filter((entry) => !item.dependsOn.includes(entry.ref) && !entry.dependsOn.includes(item.ref))
                  .map((entry) => (
                    <option key={entry.ref} value={entry.ref}>
                      {entry.title}
                    </option>
                  ))}
              </select>
            </div>
          </div>
        )}

        {shown.length > 0 && (
          <section className="bd-fields" aria-labelledby={id("fields")}>
            <h3 id={id("fields")}>
              {tb("backlogFieldsOf", { type: item.type })}
              <span className="hint">{tb("backlogFieldsFilled", { filled: filled.filled, total: filled.total })}</span>
            </h3>
            {shown.map((spec) => (
              <FieldRow
                key={spec.ref}
                spec={spec}
                value={item.fields[spec.ref]}
                team={draft.team}
                inputId={id(`f-${spec.ref}`)}
                onChange={(value) => setField(spec.ref, value)}
                onSkip={() => void toggleSkip(spec, true)}
              />
            ))}
            {hiddenSpecs.length > 0 && (
              <details className="bd-skipped">
                <summary>{tb("backlogSkippedFields", { count: hiddenSpecs.length })}</summary>
                {hiddenSpecs.map((spec) => (
                  <div key={spec.ref} className="bd-skipped-row">
                    <span>{spec.name}</span>
                    <button type="button" className="link-button" onClick={() => void toggleSkip(spec, false)}>
                      {tb("backlogFillAgain")}
                    </button>
                  </div>
                ))}
              </details>
            )}
          </section>
        )}
      </fieldset>

      {item.evidence && (
        <blockquote className="bd-evidence">
          <strong>{tb("backlogFromDocument")}</strong> “{item.evidence}”
          <span className="bd-fit">{tb("backlogFit", { fit: item.fit })}</span>
        </blockquote>
      )}

      {!locked && actions?.complete && (
        <div className="bd-rewrite">
          <label htmlFor={id("rewrite")}>
            <IconSpark size={13} /> {tb("backlogRewriteLabel")}
          </label>
          <div className="bd-rewrite-row">
            <input
              id={id("rewrite")}
              className="input"
              value={instruction}
              placeholder={tb("backlogRewritePlaceholder")}
              disabled={rewriting}
              onChange={(event) => setInstruction(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void rewrite();
                }
              }}
            />
            <button type="button" className="btn" disabled={rewriting || !instruction.trim()} onClick={() => void rewrite()}>
              {rewriting ? <IconRetry size={14} /> : <IconSpark size={14} />}
              {rewriting ? tb("backlogRewriting") : tb("backlogRewrite")}
            </button>
          </div>
          {rewriteProblem && <p className="error-block">{rewriteProblem}</p>}
        </div>
      )}
    </div>
  );
}

const fieldName = (specs: FieldSpec[], ref?: string) => (ref ? specs.find((spec) => spec.ref === ref)?.name || ref : "");

function StepsEditor({ item, onChange }: { item: DesignItem; onChange(patch: Partial<DesignItem>): void }): React.JSX.Element {
  const steps = item.steps || [];
  const set = (index: number, patch: Partial<{ action: string; expected: string }>) =>
    onChange({ steps: steps.map((step, at) => (at === index ? { ...step, ...patch } : step)) });
  return (
    <div className="field">
      <span className="field-label">{tb("backlogSteps")}</span>
      <table className="bd-steps">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">{tb("backlogStepAction")}</th>
            <th scope="col">{tb("backlogStepExpected")}</th>
            <th scope="col">
              <span className="sr-only">{tb("backlogRemoveStep")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {steps.map((step, index) => (
            <tr key={index}>
              <td>{index + 1}</td>
              <td>
                <textarea
                  className="input"
                  rows={2}
                  aria-label={tb("backlogStepActionN", { n: index + 1 })}
                  value={step.action}
                  onChange={(event) => set(index, { action: event.target.value })}
                />
              </td>
              <td>
                <textarea
                  className="input"
                  rows={2}
                  aria-label={tb("backlogStepExpectedN", { n: index + 1 })}
                  value={step.expected}
                  onChange={(event) => set(index, { expected: event.target.value })}
                />
              </td>
              <td>
                <button
                  type="button"
                  className="icon-button small"
                  aria-label={tb("backlogRemoveStep")}
                  onClick={() => onChange({ steps: steps.filter((_, at) => at !== index) })}
                >
                  <IconClose size={12} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="btn btn-ghost small" onClick={() => onChange({ steps: [...steps, { action: "", expected: "" }] })}>
        {tb("backlogAddStep")}
      </button>
    </div>
  );
}

let membersCache: { team: string; people: { name: string; value: string }[] } | undefined;

function usePeople(team: Draft["team"]): { name: string; value: string }[] {
  const env = React.useContext(AppEnvContext);
  const [people, setPeople] = React.useState(() => (membersCache && membersCache.team === team?.id ? membersCache.people : []));
  React.useEffect(() => {
    if (!env || !team || (membersCache && membersCache.team === team.id)) return;
    let live = true;
    listTeamMembers(env.project, team)
      .then((members) => {
        const list = members
          .map((member) => ({
            name: member.identity?.displayName || "",
            value: member.identity?.uniqueName || member.identity?.displayName || "",
          }))
          .filter((member) => member.name && member.value)
          .sort((a, b) => a.name.localeCompare(b.name));
        membersCache = { team: team.id, people: list };
        if (live) setPeople(list);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [env, team]);
  return people;
}

const FIND_SOMEONE = "\u0000find";

/** Finds someone outside the team by name or email, across the organization. */
function PersonFinder({ onPick }: { onPick(person: Person): void }): React.JSX.Element {
  const env = React.useContext(AppEnvContext);
  const [text, setText] = React.useState("");
  const [state, setState] = React.useState<{ busy?: boolean; found?: Person[]; error?: string }>({});
  const search = () => {
    if (!env || text.trim().length < 2) return;
    setState({ busy: true });
    findPeople(env.project, text)
      .then((found) => setState({ found }))
      .catch((error) => setState({ error: errorText(error) }));
  };
  return (
    <div className="bd-find-person">
      <input
        className="input"
        type="text"
        value={text}
        autoFocus
        placeholder={tb("backlogFindSomeoneHint")}
        aria-label={tb("backlogFindSomeoneHint")}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            search();
          }
        }}
      />
      <button type="button" className="btn btn-ghost small" onClick={search} disabled={state.busy || text.trim().length < 2}>
        <IconSearch /> {tb("backlogFindSomeoneSearch")}
      </button>
      {state.error && <p className="hint">{state.error}</p>}
      {state.found && !state.found.length && <p className="hint">{tb("backlogFindSomeoneNone")}</p>}
      {!!state.found?.length && (
        <ul className="bd-find-results">
          {state.found.map((person) => (
            <li key={`${person.name}|${person.email || ""}`}>
              <button type="button" className="link-button" onClick={() => onPick(person)}>
                {person.name}
                {person.email ? ` (${person.email})` : ""}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FieldRow({
  spec,
  value,
  team,
  inputId,
  onChange,
  onSkip,
}: {
  spec: FieldSpec;
  value?: FieldValue;
  team: Draft["team"];
  inputId: string;
  onChange(value: FieldValue["value"] | undefined): void;
  onSkip(): void;
}): React.JSX.Element {
  const people = usePeople(spec.kind === "identity" ? team : undefined);
  const [finding, setFinding] = React.useState(false);
  const raw = value?.value;
  const shownDefault = raw === undefined && spec.defaultValue !== undefined ? String(spec.defaultValue) : "";
  let input: React.JSX.Element;
  if (spec.kind === "pick" && spec.allowed?.length) {
    input = (
      <select
        id={inputId}
        className="input"
        value={raw === undefined ? "" : String(raw)}
        onChange={(event) => onChange(event.target.value || undefined)}
      >
        <option value="">{shownDefault ? tb("backlogDefaultValue", { value: shownDefault }) : tb("backlogEmpty")}</option>
        {spec.allowed.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  } else if (spec.kind === "boolean") {
    input = (
      <select
        id={inputId}
        className="input"
        value={raw === undefined ? "" : String(raw)}
        onChange={(event) => onChange(event.target.value === "" ? undefined : event.target.value === "true")}
      >
        <option value="">{tb("backlogEmpty")}</option>
        <option value="true">{t("yes")}</option>
        <option value="false">{t("no")}</option>
      </select>
    );
  } else if (spec.kind === "identity") {
    input = (
      <>
        <select
          id={inputId}
          className="input"
          value={finding ? FIND_SOMEONE : raw === undefined ? "" : String(raw)}
          onChange={(event) => {
            if (event.target.value === FIND_SOMEONE) return setFinding(true);
            setFinding(false);
            onChange(event.target.value || undefined);
          }}
        >
          <option value="">{tb("backlogNobodyYet")}</option>
          {raw !== undefined && !people.some((person) => person.value === raw) && <option value={String(raw)}>{String(raw)}</option>}
          {people.map((person) => (
            <option key={person.value} value={person.value}>
              {person.name}
            </option>
          ))}
          <option value={FIND_SOMEONE}>{tb("backlogFindSomeone")}</option>
        </select>
        {finding && (
          <PersonFinder
            onPick={(person) => {
              setFinding(false);
              onChange(person.email || person.name);
            }}
          />
        )}
      </>
    );
  } else if (spec.kind === "html" || (spec.kind === "text" && String(raw ?? "").length > 80)) {
    input = (
      <textarea
        id={inputId}
        className="input"
        rows={3}
        value={raw === undefined ? "" : String(raw)}
        placeholder={shownDefault}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  } else {
    input = (
      <input
        id={inputId}
        className="input"
        type={spec.kind === "number" ? "number" : spec.kind === "date" ? "date" : "text"}
        value={raw === undefined ? "" : spec.kind === "date" ? String(raw).slice(0, 10) : String(raw)}
        placeholder={shownDefault}
        onChange={(event) =>
          onChange(spec.kind === "number" ? (event.target.value === "" ? undefined : Number(event.target.value)) : event.target.value)
        }
      />
    );
  }
  return (
    <div className={`bd-field ${value?.source === "guess" ? "guess" : ""}`}>
      <label htmlFor={inputId} title={spec.help || spec.ref}>
        {spec.name}
        {spec.required && (
          <span className="bd-required" aria-label={tb("backlogRequired")}>
            {" "}
            *
          </span>
        )}
      </label>
      {input}
      <span className="bd-field-meta">
        {value && <span className={`bd-source ${value.source}`}>{tb(SOURCE_KEYS[value.source])}</span>}
        {!spec.required && (
          <button type="button" className="link-button" onClick={onSkip} title={tb("backlogSkipHelp")}>
            {tb("backlogSkip")}
          </button>
        )}
      </span>
    </div>
  );
}

/** The designer without the portal and loading, for tests. */
export const DesignerView = Designer;
