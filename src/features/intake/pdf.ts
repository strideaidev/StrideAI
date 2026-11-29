// Reads the text layer of a PDF with pdf.js, loaded only when someone attaches a PDF.
// pdf.js runs on the page's own thread (no worker URL to allow), never runs the PDF's scripts, and loads no fonts.

/** Text smaller than this, in points, is treated as hidden. */
const TINY_TEXT = 2;

export interface PdfTextItem {
  str: string;
  hasEOL?: boolean;
  height?: number;
}

/** Joins the text items of each page into lines; tiny text is dropped and counted. */
export function pdfItemsToText(pages: PdfTextItem[][]): { text: string; hidden: number } {
  let hidden = 0;
  const out: string[] = [];
  for (const items of pages) {
    let page = "";
    for (const item of items) {
      if (item.str.trim() && typeof item.height === "number" && item.height > 0 && item.height < TINY_TEXT) {
        hidden++;
        if (item.hasEOL) page += "\n";
        continue;
      }
      page += item.str;
      if (item.hasEOL) page += "\n";
    }
    const clean = page
      .split("\n")
      .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (clean) out.push(clean);
  }
  return { text: out.join("\n\n"), hidden };
}

export async function pdfToText(
  data: Uint8Array,
  maxPages: number,
): Promise<{ text: string; hidden: number; read: number; total: number }> {
  const [pdfjs, worker] = await Promise.all([
    import(/* webpackChunkName: "pdf" */ "pdfjs-dist"),
    import(/* webpackChunkName: "pdf-worker" */ "pdfjs-dist/build/pdf.worker.mjs"),
  ]);
  // With the worker's handler on globalThis, pdf.js parses here instead of creating a Worker from a URL.
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
  const task = pdfjs.getDocument({
    data,
    disableFontFace: true,
    verbosity: 0,
    useSystemFonts: false,
    enableXfa: false,
    isOffscreenCanvasSupported: false,
    stopAtErrors: false,
  });
  try {
    const document = await task.promise;
    const total = document.numPages;
    const read = Math.min(total, maxPages);
    const pages: PdfTextItem[][] = [];
    for (let number = 1; number <= read; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      pages.push(content.items.flatMap((item) => ("str" in item ? [{ str: item.str, hasEOL: item.hasEOL, height: item.height }] : [])));
      page.cleanup();
    }
    return { ...pdfItemsToText(pages), read, total };
  } finally {
    await task.destroy();
  }
}
