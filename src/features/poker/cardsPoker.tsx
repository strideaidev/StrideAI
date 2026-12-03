import * as React from "react";
import { ErrorNote } from "../../chat/errorNote";
import { listTeamMembers } from "../../platform/ado";
import { findTeam } from "../../assistant/toolkit";
import { AppEnvContext } from "../../platform/appEnv";
import { CardActionsContext, CardModule, LinksContext } from "../../chat/cards";
import { getLanguage, MessageKey, t } from "../../i18n";
import { DECKS, inviteSessions, PokerSession, SealedVote, summarizeVotes } from "./poker";
import { IconClose } from "../../chat/icons";
import {
  castVote,
  changeSession,
  closeSession,
  deleteVotes,
  dismissedInvites,
  dismissInvite,
  loadPoker,
  POKER_CHANGED,
  revealVotes,
} from "./pokerStore";

export const pokerCards: CardModule = {
  tools: ["start_planning_poker"],
  render: (_name, data) => (typeof data.sessionId === "string" ? <PokerCard sessionId={data.sessionId} /> : null),
};

const READINESS: Record<string, MessageKey> = {
  noDescription: "issueNoDescription",
  noAcceptanceCriteria: "issueNoAcceptanceCriteria",
  tooBig: "issueTooBig",
  vagueTitle: "issueVagueTitle",
};
const POLL_MS = 4000;

/** The session and its votes, read again every few seconds while the card is on screen. */
function useSession(sessionId: string) {
  const env = React.useContext(AppEnvContext);
  const [state, setState] = React.useState<{ session?: PokerSession; votes: SealedVote[]; missing?: boolean }>({ votes: [] });
  const refresh = React.useCallback(async () => {
    if (!env) return;
    const { sessions, votes } = await loadPoker(env.project.id);
    const session = sessions.find((item) => item.id === sessionId);
    setState({ session, votes: votes.filter((vote) => vote.sessionId === sessionId), missing: !session });
  }, [env, sessionId]);
  React.useEffect(() => {
    let active = true;
    let timer = 0;
    const tick = async () => {
      await refresh().catch(() => undefined);
      if (active) timer = window.setTimeout(() => void tick(), document.hidden ? POLL_MS * 4 : POLL_MS);
    };
    void tick();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [refresh]);
  return { ...state, refresh };
}

function PokerCard({ sessionId }: { sessionId: string }): React.JSX.Element | null {
  const env = React.useContext(AppEnvContext);
  const links = React.useContext(LinksContext);
  const cardActions = React.useContext(CardActionsContext);
  const actions = env?.canAsk ? cardActions : undefined;
  const { session, votes, missing, refresh } = useSession(sessionId);
  const [choice, setChoice] = React.useState<{ round: string; value?: string; note: string }>({ round: "", note: "" });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [members, setMembers] = React.useState<{ id: string; name: string }[]>([]);

  React.useEffect(() => {
    if (!env || !session?.team) return;
    let active = true;
    void findTeam(env.project, session.team)
      .then((team) => listTeamMembers(env.project, team))
      .then((list) => {
        if (active)
          setMembers(
            list
              .filter((member) => member.identity?.id)
              .map((member) => ({ id: member.identity!.id!, name: member.identity!.displayName || "" })),
          );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [env, session?.team]);

  const item = session?.items[session.current];
  // A card and note picked in one round don't carry over to the next round or item.
  const roundKey = item ? `${session?.current}:${item.key}:${item.round}` : "";
  const current = choice.round === roundKey ? choice : { round: roundKey, note: "" };
  const { value: mine, note } = current;

  if (!env) return null;
  if (missing)
    return (
      <section className="card poker-card">
        <p className="hint">{t("pokerGone")}</p>
      </section>
    );
  if (!session || !item)
    return (
      <section className="card poker-card">
        <p className="hint">{t("loading")}</p>
      </section>
    );

  const facilitator = session.facilitator.id === env.userId;
  const deck = DECKS[session.deck] as readonly string[];
  const roundVotes = votes.filter((vote) => vote.itemKey === item.key && vote.round === item.round);
  const voted = new Set(roundVotes.map((vote) => vote.userId));
  const iVoted = voted.has(env.userId);
  const revealed = item.revealed?.round === item.round ? item.revealed : undefined;
  const summary = revealed ? summarizeVotes(revealed.votes, session.deck) : undefined;
  const waiting = members.filter((member) => !voted.has(member.id));
  const act = async (task: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await task();
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  const vote = (value: string) =>
    act(async () => {
      await castVote(
        env.project.id,
        session.id,
        { itemKey: item.key, round: item.round },
        { id: env.userId, name: env.userName },
        { value, note },
      );
      setChoice({ ...current, value });
    });
  const move = (index: number) =>
    act(() =>
      changeSession(env.project.id, session.id, (latest) => ({
        ...latest,
        current: Math.max(0, Math.min(latest.items.length - 1, index)),
      })),
    );
  const revote = () =>
    act(async () => {
      const old = roundVotes.map((entry) => entry.id);
      await changeSession(env.project.id, session.id, (latest) => ({
        ...latest,
        items: latest.items.map((entry, index) =>
          index === latest.current ? { ...entry, round: entry.round + 1, revealed: undefined, agreed: undefined } : entry,
        ),
      }));
      await deleteVotes(env.project.id, old);
    });
  const agree = (value: string) =>
    act(() =>
      changeSession(env.project.id, session.id, (latest) => ({
        ...latest,
        items: latest.items.map((entry, index) => (index === latest.current ? { ...entry, agreed: value } : entry)),
      })),
    );
  const voteList = (list: { name: string; value: string; note?: string }[]) =>
    list.map((entry) => `${entry.name}: ${entry.value}${entry.note ? ` (${entry.note})` : ""}`).join("; ");
  const workItem = item.workItemId ? `#${item.workItemId}` : "";
  const kindLabel = t(session.kind === "confidence" ? "pokerConfidence" : "pokerTitle");

  return (
    <section className="card poker-card" aria-label={`${kindLabel}: ${session.title}`}>
      <div className="poker-head">
        <div className="grow">
          <strong>
            {kindLabel} · {session.title}
          </strong>
          <span className="hint">
            {" "}
            · {t("pokerBy", { name: session.facilitator.name })}
            {session.closed ? ` · ${t("pokerClosed")}` : ""}
          </span>
        </div>
        {session.items.length > 1 && (
          <span className="hint">{t("pokerItemOf", { index: session.current + 1, total: session.items.length })}</span>
        )}
      </div>

      <div className="poker-item">
        <h3>
          {item.workItemId && (
            <a href={links?.workItemUrl(item.workItemId)} target="_blank" rel="noopener noreferrer">
              {workItem}
            </a>
          )}{" "}
          {item.title}
          {item.current && <span className="hint"> · {t("pokerCurrent", { value: item.current, field: session.fieldName || "" })}</span>}
        </h3>
        {item.readiness.length > 0 && (
          <div className="chips">
            {item.readiness.map((issue) => (
              <span key={issue} className="chip warn-chip">
                <i className="dot tone-resolved" aria-hidden="true" />
                {READINESS[issue] ? t(READINESS[issue]) : issue}
              </span>
            ))}
          </div>
        )}
        {item.references.length > 0 && (
          <p className="hint poker-references">
            {t("pokerReferences")}{" "}
            {item.references.map((reference, index) => (
              <React.Fragment key={reference.id}>
                {index ? ", " : ""}
                <a href={links?.workItemUrl(reference.id)} target="_blank" rel="noopener noreferrer">
                  #{reference.id}
                </a>{" "}
                {reference.title} (<b>{reference.value}</b>)
              </React.Fragment>
            ))}
          </p>
        )}
      </div>

      {!session.closed && !revealed && (
        <div className="poker-vote">
          <div className="poker-deck" role="group" aria-label={t("pokerYourVote")}>
            {deck.map((value) => (
              <button
                key={value}
                type="button"
                className={`poker-value ${mine === value ? "on" : ""}`}
                aria-pressed={mine === value}
                disabled={busy}
                onClick={() => void vote(value)}
              >
                {value}
              </button>
            ))}
          </div>
          <input
            className="input poker-note"
            value={note}
            maxLength={140}
            placeholder={t("pokerNote")}
            aria-label={t("pokerNote")}
            onChange={(event) => setChoice({ ...current, note: event.target.value })}
          />
          <p className="hint">{iVoted ? t("pokerVoted") : t("pokerSealed")}</p>
        </div>
      )}

      <div className="poker-voters">
        <span className="section-label">{t("pokerVotes", { count: revealed ? revealed.votes.length : roundVotes.length })}</span>
        {!revealed && (
          <div className="chips">
            {roundVotes.map((entry) => (
              <span key={entry.userId} className="chip on">
                ✓ {entry.name}
              </span>
            ))}
            {waiting.map((member) => (
              <span key={member.id} className="chip muted-chip">
                {member.name}
              </span>
            ))}
          </div>
        )}
        {revealed && summary && (
          <>
            <div className="poker-results">
              {revealed.votes.map((entry) => {
                const tone =
                  session.kind === "confidence"
                    ? summary.concerns.includes(entry)
                      ? "concern"
                      : ""
                    : summary.high.includes(entry)
                      ? "high"
                      : summary.low.includes(entry)
                        ? "low"
                        : "";
                return (
                  <div key={entry.userId} className={`poker-result ${tone}`}>
                    <strong>{entry.value}</strong>
                    <span>{entry.name}</span>
                    {entry.note && <small>{entry.note}</small>}
                  </div>
                );
              })}
            </div>
            <p className="poker-summary">
              {session.kind === "confidence"
                ? t("pokerConfidenceSummary", {
                    average:
                      summary.average !== undefined
                        ? new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: 1 }).format(summary.average)
                        : "–",
                  })
                : summary.consensus
                  ? t("pokerConsensus", { value: summary.min || "" })
                  : t("pokerSpread", { min: summary.min || "", max: summary.max || "" })}
              {summary.high.length > 0 &&
                summary.low.length > 0 &&
                session.kind !== "confidence" &&
                ` ${t("pokerHighLow", { high: voteList(summary.high), low: voteList(summary.low) })}`}
              {summary.concerns.length > 0 && ` ${t("pokerConcerns", { list: voteList(summary.concerns) })}`}
            </p>
            {actions && (!summary.consensus || summary.concerns.length > 0) && (
              <button
                type="button"
                className="btn btn-small poker-discuss"
                onClick={() =>
                  actions.ask(t("pokerDiscussPrompt", { item: `${workItem} ${item.title}`.trim(), votes: voteList(revealed.votes) }))
                }
              >
                {t("pokerDiscuss")}
              </button>
            )}
          </>
        )}
      </div>

      {revealed && session.kind === "poker" && (
        <div className="poker-agree">
          <span className="section-label">
            {item.agreed ? t("pokerAgreed", { value: item.agreed }) : facilitator ? t("pokerAgree") : t("pokerWaitingAgree")}
          </span>
          {facilitator && !session.closed && (
            <div className="poker-deck small">
              {deck
                .filter((value) => value !== "?")
                .map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`poker-value ${(item.agreed || summary?.suggestion) === value ? "on" : ""}`}
                    disabled={busy}
                    onClick={() => void agree(value)}
                  >
                    {value}
                  </button>
                ))}
            </div>
          )}
          {facilitator && item.agreed && item.workItemId && session.field && actions && (
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={() =>
                actions.ask(t("pokerSavePrompt", { id: item.workItemId!, field: session.fieldName || session.field!, value: item.agreed! }))
              }
            >
              {t("pokerSave", { value: item.agreed, id: item.workItemId })}
            </button>
          )}
        </div>
      )}

      {facilitator && !session.closed && (
        <div className="poker-controls">
          {!revealed && (
            <button
              type="button"
              className="btn btn-primary btn-small"
              disabled={busy || !roundVotes.length}
              onClick={() => void act(() => revealVotes(env.project.id, session.id))}
            >
              {t("pokerReveal")}
            </button>
          )}
          {revealed && (
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => void revote()}>
              {t("pokerRevote")}
            </button>
          )}
          {session.current > 0 && (
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => void move(session.current - 1)}>
              {t("pokerPrevious")}
            </button>
          )}
          {session.current < session.items.length - 1 && (
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => void move(session.current + 1)}>
              {t("pokerNext")}
            </button>
          )}
          <span className="spacer" />
          <button
            type="button"
            className="link-button"
            disabled={busy}
            onClick={() => void act(() => closeSession(env.project.id, session.id))}
          >
            {t("pokerClose")}
          </button>
        </div>
      )}
      {!facilitator && !session.closed && (
        <p className="hint">{t(revealed ? "pokerRevealedHint" : "pokerParticipantHint", { name: session.facilitator.name })}</p>
      )}
      {error && <ErrorNote error={error} />}
    </section>
  );
}

/** Open sessions in the project, shown above the chat so teammates can join. */
export function PokerInvites(): React.JSX.Element | null {
  const env = React.useContext(AppEnvContext);
  const [loaded, setLoaded] = React.useState<{ sessions: PokerSession[]; at: number }>({ sessions: [], at: 0 });
  const [open, setOpen] = React.useState<string>();
  const [dismissed, setDismissed] = React.useState<string[]>(() => (env ? dismissedInvites(env.project.id) : []));
  React.useEffect(() => {
    if (!env) return undefined;
    let active = true;
    let timer = 0;
    let latest = 0;
    const tick = async () => {
      window.clearTimeout(timer);
      // A change can start a new read while an older one is still loading; only the newest one counts.
      const request = ++latest;
      const { sessions: list } = await loadPoker(env.project.id).catch(() => ({ sessions: [] as PokerSession[] }));
      if (!active || request !== latest) return;
      setLoaded({ sessions: list, at: Date.now() });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void tick(), 60_000);
    };
    const changed = () => void tick();
    void tick();
    window.addEventListener(POKER_CHANGED, changed);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener(POKER_CHANGED, changed);
    };
  }, [env]);
  const shown = inviteSessions(loaded.sessions, { now: loaded.at, dismissed, open });
  if (!env || !shown.length) return null;
  return (
    <div className="poker-invites">
      {shown.map((session) => (
        <div key={session.id} className="poker-invite">
          <div className="poker-invite-row">
            <span className="grow">
              {t(session.kind === "confidence" ? "pokerInviteConfidence" : "pokerInvite", {
                title: session.title,
                name: session.facilitator.name,
              })}
            </span>
            <button
              type="button"
              className="btn btn-small"
              aria-expanded={open === session.id}
              onClick={() => setOpen(open === session.id ? undefined : session.id)}
            >
              {open === session.id ? t("pokerHide") : t("pokerJoin")}
            </button>
            <button
              type="button"
              className="icon-button small"
              aria-label={t("close")}
              title={t("close")}
              onClick={() => {
                if (open === session.id) setOpen(undefined);
                setDismissed(dismissInvite(env.project.id, session.id, dismissed));
              }}
            >
              <IconClose size={14} />
            </button>
          </div>
          {open === session.id && <PokerCard sessionId={session.id} />}
        </div>
      ))}
    </div>
  );
}
