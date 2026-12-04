import * as React from "react";
import { parseToolArgs, toolLabel } from "../assistant/agent";
import { PINNABLE_TOOLS } from "../features/boards/boards";
import { CardActionsContext } from "./cards";
import { CARD_TOOLS } from "./cardTools";
import { ResultCard } from "./lazyCard";
import { PinTargetContext } from "./pinContext";
import { friendlyText } from "./friendlyError";
import { AnswerMeta, ApiMessage, ChatImage, ChatDocument } from "../assistant/chatClient";
import { splitChoices } from "../assistant/choices";
import { copyText } from "../lib/clipboard";
import { documentTitle } from "../features/intake/documents";
import { Conversation } from "../assistant/conversations";
import { followUps } from "../assistant/explore";
import {
  IconBookmark,
  IconCheck,
  IconClose,
  IconCopy,
  IconExternal,
  IconImage,
  IconInfo,
  IconRetry,
  IconSpark,
  IconThumbDown,
  IconThumbUp,
} from "./icons";
import { rateAnswer, ratingOf, Vote } from "../features/teamMemory/feedback";
import { memoryEntry, memoryPagePath, pagesRead } from "../features/teamMemory/teamMemory";
import { Markdown } from "./markdown";
import { MessageKey, t } from "../i18n";
import { safeHref } from "../lib/safeUrl";

const AUTO_REASONS: Record<NonNullable<AnswerMeta["auto"]>, MessageKey> = {
  simple: "autoSimple",
  complex: "autoComplex",
  followUp: "autoFollowUp",
};

export type ToolMessage = Extract<ApiMessage, { role: "tool" }>;
type AssistantMessage = Extract<ApiMessage, { role: "assistant" }>;
type Turn =
  | { kind: "user"; key: string; text: string; images?: ChatImage[]; documents?: ChatDocument[]; author?: { id: string; name: string } }
  | { kind: "assistant"; key: string; messages: ApiMessage[] };

/** Screenshots of the latest user message that are still in memory. */
export function latestImages(conversation?: Conversation): ChatImage[] {
  const messages = conversation?.messages || [];
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (message.role === "user") return (message.images || []).filter((image) => image.data);
  }
  return [];
}

/** The documents attached to a message, as chips. */
export function DocumentStrip({ documents }: { documents: ChatDocument[] }): React.JSX.Element {
  return (
    <div className="user-documents">
      {documents.map((document, index) => (
        <span className={`user-document ${document.flags?.length ? "warning" : ""}`} key={index} title={documentTitle(document)}>
          {document.flags?.length ? <span aria-hidden="true">⚠ </span> : null}
          {document.name}
        </span>
      ))}
    </div>
  );
}

export function ImageStrip({ images }: { images: ChatImage[] }): React.JSX.Element {
  return (
    <div className="user-images">
      {images.map((image, index) =>
        image.data ? (
          <img key={index} src={`data:${image.mime};base64,${image.data}`} alt={image.name} />
        ) : (
          <span key={index} className="user-image-name">
            <IconImage size={12} /> {image.name}
          </span>
        ),
      )}
    </div>
  );
}

export function toTurns(messages: ApiMessage[]): Turn[] {
  const turns: Turn[] = [];
  messages.forEach((message, index) => {
    if (message.role === "user") {
      turns.push({
        kind: "user",
        key: `u${index}`,
        text: message.content,
        images: message.images,
        documents: message.documents,
        author: message.author,
      });
      return;
    }
    if (message.role === "system") return;
    const last = turns[turns.length - 1];
    if (last && last.kind === "assistant") last.messages.push(message);
    else turns.push({ kind: "assistant", key: `a${index}`, messages: [message] });
  });
  return turns;
}

export function parseResult(content: string): { error?: string; declined?: boolean; url?: string } {
  try {
    const parsed = JSON.parse(content) as { error?: unknown; declined?: unknown; url?: unknown };
    return {
      error: typeof parsed.error === "string" ? parsed.error : undefined,
      declined: parsed.declined === true,
      url: typeof parsed.url === "string" ? parsed.url : undefined,
    };
  } catch {
    return {};
  }
}

function CopyButton({ text }: { text: string }): React.JSX.Element {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      className="icon-button small"
      title={copied ? t("copied") : t("copy")}
      aria-label={t("copyResponse")}
      onClick={() =>
        void copyText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        })
      }
    >
      {copied ? <IconCheck size={15} /> : <IconCopy size={15} />}
    </button>
  );
}

/** Undo for approved changes, by tool call; provided by the chat page. */
export interface UndoActions {
  state(toolCallId: string): "ready" | "busy" | "undone" | undefined;
  /** What the undo did, shown on the step once it's done. */
  summary(toolCallId: string): string | undefined;
  undo(toolCallId: string): void;
}
export const UndoContext = React.createContext<UndoActions | undefined>(undefined);

interface ToolStepsProps {
  message: AssistantMessage;
  results: Map<string, string>;
  pendingIds: Set<string>;
  activeToolId?: string;
  live: boolean;
}

function ToolSteps({ message, results, pendingIds, activeToolId, live }: ToolStepsProps): React.JSX.Element {
  const undo = React.useContext(UndoContext);
  return (
    <div className="tool-steps">
      {(message.tool_calls || []).map((call) => {
        const label = toolLabel(call.function.name, parseToolArgs(call.function.arguments));
        const result = results.get(call.id);
        const parsed = result ? parseResult(result) : {};
        let state: "done" | "error" | "declined" | "pending" | "running" | "skipped" = "skipped";
        if (result) state = parsed.error ? "error" : parsed.declined ? "declined" : "done";
        else if (pendingIds.has(call.id)) state = "pending";
        else if (activeToolId === call.id || live) state = "running";
        return (
          <div className={`tool-step ${state}`} key={call.id} title={parsed.error ? friendlyText(new Error(parsed.error)) : undefined}>
            {state === "running" ? (
              <span className="spinner" />
            ) : state === "done" ? (
              <IconCheck size={14} />
            ) : state === "error" || state === "declined" ? (
              <IconClose size={14} />
            ) : (
              <span className="dot" />
            )}
            <span className="label">{label}</span>
            {state === "pending" && <span className="tag">{t("waitingForApproval")}</span>}
            {state === "declined" && <span className="tag">{t("declined")}</span>}
            {state === "skipped" && <span className="tag">{t("notRun")}</span>}
            {state === "done" && undo?.state(call.id) === "undone" && (
              <span className="tag undone" title={undo.summary(call.id)}>
                {t("undoneLabel")}
              </span>
            )}
            {state === "done" && (undo?.state(call.id) === "ready" || undo?.state(call.id) === "busy") && (
              <button
                type="button"
                className="link-button undo-button"
                title={t("undoHint")}
                disabled={undo.state(call.id) === "busy" || live}
                onClick={() => undo.undo(call.id)}
              >
                {t("undoAction")}
              </button>
            )}
            {safeHref(parsed.url) && state === "done" && (
              <a href={safeHref(parsed.url)} target="_blank" rel="noopener noreferrer" aria-label={t("openInAzureDevOps")}>
                <IconExternal size={13} />
              </a>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface AssistantTurnProps {
  messages: ApiMessage[];
  results: Map<string, string>;
  pendingIds: Set<string>;
  activeToolId?: string;
  live: boolean;
  streaming: string;
  /** The latest answer, which offers next steps and can be regenerated. */
  last: boolean;
  /** False while another chat is answering, the usage limit is reached, or a shared chat has ended. */
  canAsk: boolean;
  onRegenerate?: () => void;
  /** The question this answer replies to, for saving it to team memory. */
  question?: string;
  /** The project and person, for team memory and feedback; absent where those don't apply. */
  memory?: MemoryTarget;
}

/**
 * Who saves and rates an answer. answerId names the answer within its conversation; the first wiki page call of the
 * answer is added to it, so an answer regenerated in the same place is a new answer with its own rating.
 */
export interface MemoryTarget {
  projectId: string;
  userName: string;
  answerId?: string;
}

/** Thumbs up or down on an answer, and saving it to team memory through the usual approval card. */
function MemoryActions({
  calls,
  answer,
  question,
  memory,
}: {
  calls: { id: string; name: string; result?: string }[];
  answer: string;
  question?: string;
  memory: MemoryTarget;
}): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const pages = pagesRead(calls);
  const firstRead = calls.find((call) => call.name === "read_wiki_page")?.id;
  // Only an answer that read wiki pages can be rated: the rating moves those pages, so without them it would do nothing.
  const answerId = memory.answerId && firstRead && pages.length ? `${memory.answerId}:${firstRead}` : undefined;
  return (
    <>
      {answerId && (
        // Keyed by answer: the same turn position in another conversation is another answer with its own rating.
        <Thumbs
          key={`${memory.projectId}|${answerId}`}
          projectId={memory.projectId}
          answerId={answerId}
          pages={pages.map((page) => page.path)}
        />
      )}
      {question && actions?.propose && (
        <button
          type="button"
          className="icon-button small"
          title={t("memorySave")}
          aria-label={t("memorySave")}
          onClick={() =>
            actions.propose?.("save_wiki_page", {
              path: memoryPagePath(question),
              content: memoryEntry({ question, answer, sources: pages, savedBy: memory.userName }),
              mode: "append",
            })
          }
        >
          <IconBookmark size={15} />
        </button>
      )}
    </>
  );
}

/**
 * One rating per answer, kept in this browser: pressing the other thumb changes it, pressing the same thumb again
 * takes it back. The line under the answer says what the press did, only right after a press.
 */
export function Thumbs({ projectId, answerId, pages }: { projectId: string; answerId: string; pages: string[] }): React.JSX.Element {
  const [vote, setVote] = React.useState<Vote | 0>(() => ratingOf(projectId, answerId));
  const [said, setSaid] = React.useState<MessageKey>();
  const press = (value: Vote) => {
    const next = vote === value ? 0 : value;
    if (!rateAnswer(projectId, answerId, pages, next)) {
      setSaid("feedbackStorageBlocked");
      return;
    }
    setVote(next);
    setSaid(next === 1 ? "feedbackNotedUp" : next === -1 ? "feedbackNotedDown" : "feedbackRemoved");
  };
  return (
    <>
      <button
        type="button"
        className={`icon-button small ${vote === 1 ? "active" : ""}`}
        title={t(vote === 1 ? "feedbackUndo" : "feedbackUp")}
        aria-label={t("feedbackUp")}
        aria-pressed={vote === 1}
        onClick={() => press(1)}
      >
        <IconThumbUp size={15} />
      </button>
      <button
        type="button"
        className={`icon-button small ${vote === -1 ? "active" : ""}`}
        title={t(vote === -1 ? "feedbackUndo" : "feedbackDown")}
        aria-label={t("feedbackDown")}
        aria-pressed={vote === -1}
        onClick={() => press(-1)}
      >
        <IconThumbDown size={15} />
      </button>
      {said && (
        <span className="hint" role="status">
          {t(said)}
        </span>
      )}
    </>
  );
}

/** Where the answer came from: model, destination, skills, steps, sources, and cost. Nothing here leaves the browser. */
export function WhyPanel({
  meta,
  messages,
  onClose,
}: {
  meta: AnswerMeta;
  messages: AssistantMessage[];
  onClose: () => void;
}): React.JSX.Element {
  const trace = meta.trace;
  const steps = messages.flatMap((message) =>
    (message.tool_calls || []).map((call) => toolLabel(call.function.name, parseToolArgs(call.function.arguments))),
  );
  const model = [
    meta.model,
    meta.served && meta.served !== meta.model ? `(${t("servedBy", { model: meta.served })})` : "",
    meta.auto ? `· ${t(AUTO_REASONS[meta.auto])}` : "",
    meta.fallbackFrom ? `· ${t("fallbackNote", { model: meta.fallbackFrom })}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="why-panel" role="region" aria-label={t("whyButton")}>
      <div className="why-head">
        <strong>{t("whyButton")}</strong>
        <span className="spacer" />
        <button type="button" className="icon-button small" aria-label={t("close")} title={t("close")} onClick={onClose}>
          <IconClose size={14} />
        </button>
      </div>
      <dl className="why-rows">
        <dt>{t("whyModel")}</dt>
        <dd>{model}</dd>
        {meta.teammate && (
          <>
            <dt>{t("whyTeammate")}</dt>
            <dd>{meta.teammate}</dd>
          </>
        )}
        {trace && (
          <>
            <dt>{t("whySentTo")}</dt>
            <dd>{trace.host === "local" ? t("whyLocal") : trace.host || "—"}</dd>
            <dt>{t("whySkills")}</dt>
            <dd>{trace.skills.length ? trace.skills.join(", ") : "—"}</dd>
          </>
        )}
        <dt>{t("whySteps")}</dt>
        <dd>
          {steps.length ? (
            <ol>
              {steps.map((step, index) => (
                <li key={index}>{step}</li>
              ))}
            </ol>
          ) : (
            t("whyNoSteps")
          )}
        </dd>
      </dl>
      {trace ? (
        <ul className="why-notes">
          {trace.sources ? <li>{t("whySources", { count: trace.sources })}</li> : null}
          {trace.knowledge && <li>{t("whyKnowledge")}</li>}
          {trace.attachments ? <li>{t("whyAttachments", { count: trace.attachments })}</li> : null}
          {trace.effort === "low" && <li>{t("whyEffortLow")}</li>}
          <li>
            {trace.tokens
              ? t("whyCost", {
                  rounds: trace.rounds,
                  input: trace.tokens.input,
                  output: trace.tokens.output,
                  seconds: (trace.ms / 1000).toFixed(1),
                })
              : t("whyCostNoTokens", { rounds: trace.rounds, seconds: (trace.ms / 1000).toFixed(1) })}
          </li>
          <li>{t("whyData")}</li>
        </ul>
      ) : (
        <p className="hint">{t("whyNoTrace")}</p>
      )}
    </div>
  );
}

export function AssistantTurn({
  messages,
  results,
  pendingIds,
  activeToolId,
  live,
  streaming,
  last,
  canAsk,
  onRegenerate,
  question,
  memory,
}: AssistantTurnProps): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const [why, setWhy] = React.useState(false);
  const assistantMessages = messages.filter((message): message is AssistantMessage => message.role === "assistant");
  const parts = assistantMessages.map((message) => splitChoices(message.content || ""));
  const fullText = parts
    .map((part) => part.text)
    .filter(Boolean)
    .join("\n\n");
  const meta = [...assistantMessages].reverse().find((message) => message.meta)?.meta;
  const showTyping = live && !streaming && !activeToolId;
  // The answer's own options come first; otherwise the latest card suggests what people usually ask next.
  const choices = [...parts].reverse().find((part) => part.text || part.choices.length)?.choices || [];
  const cardTools = assistantMessages.flatMap((message) =>
    (message.tool_calls || [])
      .filter((call) => CARD_TOOLS.has(call.function.name) && results.has(call.id) && !parseResult(results.get(call.id) || "").error)
      .map((call) => call.function.name),
  );
  const followTool = [...cardTools].reverse().find((name) => followUps(name).length);
  const next = choices.length ? choices : followTool ? followUps(followTool) : [];
  const calls = assistantMessages.flatMap((message) =>
    (message.tool_calls || []).map((call) => ({ id: call.id, name: call.function.name, result: results.get(call.id) })),
  );
  const waiting = assistantMessages.some((message) => (message.tool_calls || []).some((call) => pendingIds.has(call.id)));
  let cardCount = 0;
  return (
    <div className="turn turn-assistant">
      <div className="avatar" aria-hidden="true">
        <IconSpark size={15} />
      </div>
      <div className="assistant-body">
        {assistantMessages.map((message, index) => (
          <React.Fragment key={index}>
            {parts[index].text && <Markdown text={parts[index].text} />}
            {message.tool_calls?.length ? (
              <ToolSteps message={message} results={results} pendingIds={pendingIds} activeToolId={activeToolId} live={live} />
            ) : null}
            {message.tool_calls?.map((call) => {
              const content = results.get(call.id);
              if (!content || !CARD_TOOLS.has(call.function.name)) return null;
              // Later cards in a long turn start collapsed so the answer stays easy to scan.
              const card = <ResultCard key={call.id} name={call.function.name} content={content} collapsed={cardCount++ >= 2} />;
              // Charts can be pinned to a board, which runs the same read-only call again.
              return PINNABLE_TOOLS.includes(call.function.name) ? (
                <PinTargetContext.Provider key={call.id} value={{ tool: call.function.name, args: call.function.arguments }}>
                  {card}
                </PinTargetContext.Provider>
              ) : (
                card
              );
            })}
          </React.Fragment>
        ))}
        {live && streaming && <Markdown text={splitChoices(streaming, true).text} />}
        {showTyping && (
          <div className="typing" aria-label={t("thinking")}>
            <span />
            <span />
            <span />
          </div>
        )}
        {last && !live && !waiting && actions && next.length > 0 && (
          <div className="next-steps" role="group" aria-label={t("nextStepsLabel")}>
            {next.map((option) => (
              <button type="button" key={option} className="next-step" disabled={!canAsk} onClick={() => actions.ask(option)}>
                {option}
              </button>
            ))}
          </div>
        )}
        {!live && fullText && (
          <div className="message-actions">
            <CopyButton text={fullText} />
            {memory && <MemoryActions calls={calls} answer={fullText} question={question} memory={memory} />}
            {last && onRegenerate && (
              <button
                type="button"
                className="icon-button small"
                title={t("regenerate")}
                aria-label={t("regenerate")}
                onClick={onRegenerate}
              >
                <IconRetry size={15} />
              </button>
            )}
            {meta && (
              <button
                type="button"
                className={`icon-button small ${why ? "active" : ""}`}
                title={t("whyButton")}
                aria-label={t("whyButton")}
                aria-expanded={why}
                onClick={() => setWhy(!why)}
              >
                <IconInfo size={15} />
              </button>
            )}
            {meta && (
              <span
                className="model-used"
                title={[
                  t(meta.auto ? AUTO_REASONS[meta.auto] : "chosenModel"),
                  meta.fallbackFrom ? t("fallbackNote", { model: meta.fallbackFrom }) : "",
                  meta.served ? t("servedBy", { model: meta.served }) : "",
                ]
                  .filter(Boolean)
                  .join(". ")}
              >
                {meta.teammate ? `${t("teammateAnswer", { name: meta.teammate })} · ` : ""}
                {meta.model}
                {meta.auto ? ` · ${t("modelAuto")}` : ""}
                {meta.fallbackFrom ? " ↻" : ""}
              </span>
            )}
          </div>
        )}
        {why && meta && !live && <WhyPanel meta={meta} messages={assistantMessages} onClose={() => setWhy(false)} />}
      </div>
    </div>
  );
}
