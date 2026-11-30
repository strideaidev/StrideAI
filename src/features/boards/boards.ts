import * as SDK from "azure-devops-extension-sdk";
import { extensionData, isMissingDocument } from "../../platform/extensionData";

/** Read-only tools drawn as SVG charts; documents can include them as images. */
export const CHART_TOOLS = ["get_timeline", "get_metric_tiles", "get_burnup", "get_cumulative_flow", "get_flow_metrics"];
/** Only read-only visual tools can be pinned, because boards and widgets run them again for everyone who opens them. */
export const PINNABLE_TOOLS = [
  ...CHART_TOOLS,
  "get_program_board",
  "get_team_plan",
  "get_wsjf",
  "get_pi_objectives",
  "get_risks",
  "get_pi_status",
  "get_security_overview",
  "get_capacity_overview",
];
export const MAX_BOARDS = 20;
export const MAX_PINS = 24;
const MAX_ARGS = 8000;

export interface Pin {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  title: string;
  pinnedBy: string;
  pinnedAt: string;
}

export interface Board {
  id: string;
  name: string;
  pins: Pin[];
  updatedAt?: string;
  __etag?: number;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** A pin as stored, or undefined when it isn't safe to run: unknown tools, oversized or malformed arguments. */
export function cleanPin(raw: unknown): Pin | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const pin = raw as Record<string, unknown>;
  const tool = text(pin.tool, 60);
  if (!PINNABLE_TOOLS.includes(tool)) return undefined;
  let args = pin.args;
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {
      return undefined;
    }
  }
  if (!args || typeof args !== "object" || Array.isArray(args) || JSON.stringify(args).length > MAX_ARGS) return undefined;
  const id = text(pin.id, 40);
  if (!/^[a-z0-9]+$/i.test(id)) return undefined;
  return {
    id,
    tool,
    args: args as Record<string, unknown>,
    title: text(pin.title, 120) || tool,
    pinnedBy: text(pin.pinnedBy, 120),
    pinnedAt: text(pin.pinnedAt, 30),
  };
}

export function cleanBoard(raw: unknown): Board | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const board = raw as Record<string, unknown>;
  const id = text(board.id, 40);
  const name = text(board.name, 60);
  if (!/^[a-z0-9]+$/i.test(id) || !name) return undefined;
  const pins = (Array.isArray(board.pins) ? board.pins : [])
    .map(cleanPin)
    .filter((pin): pin is Pin => !!pin)
    .slice(0, MAX_PINS);
  return {
    id,
    name,
    pins,
    updatedAt: text(board.updatedAt, 30) || undefined,
    __etag: typeof board.__etag === "number" ? board.__etag : undefined,
  };
}

/** The board with the pin added at the top; the same chart pinned twice is moved to the top instead. */
export function withPin(board: Board, pin: Pin): Board {
  const same = (other: Pin) => other.tool === pin.tool && JSON.stringify(other.args) === JSON.stringify(pin.args);
  const pins = [pin, ...board.pins.filter((other) => !same(other))];
  if (pins.length > MAX_PINS) throw new Error(`A board holds up to ${MAX_PINS} charts. Remove one from '${board.name}' first.`);
  return { ...board, pins, updatedAt: new Date().toISOString() };
}

export function withoutPin(board: Board, pinId: string): Board {
  return { ...board, pins: board.pins.filter((pin) => pin.id !== pinId), updatedAt: new Date().toISOString() };
}

const collection = (projectId: string) => `strideai-boards-${projectId}`;

/** The project's boards, sorted by name. Boards are shared with everyone in the project. */
export async function listBoards(projectId: string): Promise<Board[]> {
  const docs = (await (await extensionData()).getDocuments(collection(projectId), { scopeType: "Default" }).catch(() => [])) as unknown[];
  return docs
    .map(cleanBoard)
    .filter((board): board is Board => !!board)
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function save(projectId: string, board: Board): Promise<Board> {
  const data = await extensionData();
  const saved =
    board.__etag === undefined
      ? await data.createDocument(collection(projectId), board, { scopeType: "Default" })
      : await data.updateDocument(collection(projectId), board, { scopeType: "Default" });
  return cleanBoard(saved) || board;
}

/** Applies a change to the latest version of a board, trying again once if someone else saved it at the same time. */
async function change(projectId: string, boardId: string, apply: (board: Board) => Board): Promise<Board> {
  for (let attempt = 0; ; attempt++) {
    const board = (await listBoards(projectId)).find((item) => item.id === boardId);
    if (!board) throw new Error("This board no longer exists.");
    try {
      return await save(projectId, apply(board));
    } catch (error) {
      if (attempt >= 1) throw error;
    }
  }
}

/** Pins a chart to the board with this name, creating the board when it doesn't exist yet. */
export async function pinToBoard(projectId: string, boardName: string, pin: Pin): Promise<Board> {
  const name = boardName.trim().slice(0, 60);
  if (!name) throw new Error("Give the board a name.");
  const boards = await listBoards(projectId);
  const existing = boards.find((board) => board.name.toLowerCase() === name.toLowerCase());
  if (existing) return change(projectId, existing.id, (board) => withPin(board, pin));
  if (boards.length >= MAX_BOARDS) throw new Error(`A project can have up to ${MAX_BOARDS} boards.`);
  return save(projectId, withPin({ id: newId(), name, pins: [] }, pin));
}

export function removePin(projectId: string, boardId: string, pinId: string): Promise<Board> {
  return change(projectId, boardId, (board) => withoutPin(board, pinId));
}

export function renameBoard(projectId: string, boardId: string, name: string): Promise<Board> {
  const clean = name.trim().slice(0, 60);
  if (!clean) throw new Error("Give the board a name.");
  return change(projectId, boardId, (board) => ({ ...board, name: clean, updatedAt: new Date().toISOString() }));
}

export async function deleteBoard(projectId: string, boardId: string): Promise<void> {
  // Already deleted, for example by someone else, is what the person wanted.
  await (await extensionData()).deleteDocument(collection(projectId), boardId, { scopeType: "Default" }).catch((error: unknown) => {
    if (!isMissingDocument(error)) throw error;
  });
}

/** The Boards page of this extension in the project; contribution IDs start with the extension ID (strideai or strideai-free-dev). */
export function boardsUrl(collectionUri: string, projectName: string): string {
  const context = SDK.getExtensionContext() as { id: string; extensionId?: string };
  const extension = context.extensionId || context.id.split(".").pop() || "strideai";
  return `${collectionUri.replace(/\/?$/, "/")}${encodeURIComponent(projectName)}/_apps/hub/${context.id}.${extension}-boards-hub`;
}
