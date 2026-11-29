/** Options the assistant offers in a fenced ```choices block; the app shows them as buttons and hides the block. */

const FENCE = /\n?[ \t]*(`{3,}|~{3,})[ \t]*choices?[ \t]*\n([\s\S]*?)(?:\n[ \t]*\1[ \t]*(?=\n|$)|$)/gi;
const MAX_CHOICES = 5;
const MAX_LENGTH = 120;

/** While streaming, a fence that is still arriving (```cho) is hidden as well, so it never flashes as a code block. */
export function splitChoices(text: string, streaming = false): { text: string; choices: string[] } {
  let choices: string[] = [];
  let rest = text.replace(/\r\n?/g, "\n").replace(FENCE, (_match, _fence: string, body: string) => {
    choices = parseChoices(body);
    return "";
  });
  if (streaming) rest = withoutOpeningFence(rest);
  return { text: rest.replace(/\s+$/, ""), choices };
}

/** Drops a last line that may still become a choices fence, unless it closes an open code block. */
function withoutOpeningFence(text: string): string {
  const lines = text.split("\n");
  const fence = /^[ \t]*(`+|~+)([a-z]*)[ \t]*$/i.exec(lines[lines.length - 1]);
  if (!fence || !"choices".startsWith(fence[2].toLowerCase())) return text;
  const openFences = lines.slice(0, -1).filter((line) => /^[ \t]*(`{3,}|~{3,})/.test(line)).length;
  return openFences % 2 === 0 ? lines.slice(0, -1).join("\n") : text;
}

function parseChoices(body: string): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const line of body.split("\n")) {
    // Buttons show plain text, so list markers, quotes, links, and bold markers are dropped.
    const option = line
      .trim()
      .replace(/^([-*+•]|\d+[.)])\s+/, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/\*\*|__/g, "")
      .replace(/^["'`]+|["'`]+$/g, "")
      .trim();
    if (!option || option.length > MAX_LENGTH || seen.has(option.toLowerCase())) continue;
    seen.add(option.toLowerCase());
    list.push(option);
  }
  return list.slice(0, MAX_CHOICES);
}
