const MAX_CELLS = 4_000_000;

interface Line {
  sign: " " | "-" | "+";
  text: string;
  newLine?: number;
}

/**
 * Line diff of two texts with `context` unchanged lines around each change.
 * Lines are prefixed with the new-file line number so reviewers can reference them.
 * Returns undefined when the files are too large to diff in the browser.
 */
export function lineDiff(oldText: string, newText: string, context = 3, maxOutput = 800): string | undefined {
  const a = oldText ? oldText.split(/\r?\n/) : [];
  const b = newText ? newText.split(/\r?\n/) : [];
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let endA = a.length;
  let endB = b.length;
  while (endA > prefix && endB > prefix && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const x = a.slice(prefix, endA);
  const y = b.slice(prefix, endB);
  const n = x.length;
  const m = y.length;
  if ((n + 1) * (m + 1) > MAX_CELLS) return undefined;

  // Longest common subsequence table, filled from the end.
  const width = m + 1;
  const table = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] =
        x[i] === y[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }

  const lines: Line[] = [];
  for (let k = 0; k < prefix; k++) lines.push({ sign: " ", text: a[k], newLine: k + 1 });
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && x[i] === y[j]) {
      lines.push({ sign: " ", text: x[i], newLine: prefix + j + 1 });
      i++;
      j++;
    } else if (i < n && (j >= m || table[(i + 1) * width + j] >= table[i * width + j + 1])) {
      lines.push({ sign: "-", text: x[i] });
      i++;
    } else {
      lines.push({ sign: "+", text: y[j], newLine: prefix + j + 1 });
      j++;
    }
  }
  for (let k = 0; k < a.length - endA; k++) lines.push({ sign: " ", text: a[endA + k], newLine: endB + k + 1 });

  const keep = new Array<boolean>(lines.length).fill(false);
  lines.forEach((line, index) => {
    if (line.sign === " ") return;
    for (let k = Math.max(0, index - context); k <= Math.min(lines.length - 1, index + context); k++) keep[k] = true;
  });

  const out: string[] = [];
  let skipped = false;
  for (let index = 0; index < lines.length; index++) {
    if (!keep[index]) {
      skipped = true;
      continue;
    }
    if (skipped && out.length) out.push("     ...");
    skipped = false;
    const line = lines[index];
    out.push(`${line.sign}${String(line.newLine ?? "").padStart(5)} | ${line.text}`);
    if (out.length >= maxOutput) {
      out.push(`...[diff truncated after ${maxOutput} lines]`);
      break;
    }
  }
  return out.join("\n");
}
