import { execFileSync } from "child_process";
import { appendVersion, documentText, isVersion, loadVersions, versionsOf } from "../../src/features/documents/documentStore";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { executeTool } from "../../src/assistant/agent";
import { wikiPagePath as cleanWikiPath } from "../../src/platform/ado";
import {
  documentBlocks,
  documentMarkdown,
  documentSheets,
  DocumentData,
  parseInline,
  sectionBlocks,
  textBlocks,
} from "../../src/features/documents/documents";
import { buildDocx, buildXlsx, fillTemplate, readTemplate, sheetNames } from "../../src/features/documents/office";
import { crc32, text, unzip, utf8, zip } from "../../src/lib/zip";

(globalThis as any).window = globalThis;
(globalThis as any).DOMParser = class {
  parseFromString(value: string) {
    return { body: { textContent: value.replace(/<[^>]+>/g, "") } };
  }
};
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
};

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "strideai-docs-"));
const OFFICE = path.join(__dirname, "../office");
// Word and Excel files are opened with python-docx and openpyxl; without them only the JavaScript checks run.
const PY = process.env.STRIDEAI_PYTHON || "python3";
const OFFICE_TOOLS = (() => {
  try {
    execFileSync(PY, ["-c", "import docx, openpyxl"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const inspect = (...paths: string[]) =>
  JSON.parse(execFileSync(PY, [path.join(OFFICE, "check_office.py"), ...paths], { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 }));
// A 2x1 red PNG.
const PNG = Uint8Array.from(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEUlEQVR4nGP4z8DAwMDAAAAD/wH+n/KfAAAAAElFTkSuQmCC", "base64"),
);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  // ZIP
  check("crc32", crc32(utf8("The quick brown fox jumps over the lazy dog")) === 0x414fa339);
  const roundTrip = await unzip(
    zip(
      new Map([
        ["a.txt", utf8("hello")],
        ["dir/b.xml", utf8("<x>ü</x>")],
      ]),
    ),
  );
  check("zip round trip", text(roundTrip.get("a.txt")!) === "hello" && text(roundTrip.get("dir/b.xml")!) === "<x>ü</x>");
  let threw = false;
  try {
    await unzip(utf8("not a zip at all, sorry"));
  } catch {
    threw = true;
  }
  check("not a zip is refused", threw);

  // Text
  check(
    "bold and links",
    JSON.stringify(parseInline("Ship **v2** by [Friday](https://x.y) with `code`")) ===
      JSON.stringify([{ text: "Ship " }, { text: "v2", bold: true }, { text: " by Friday (https://x.y) with code" }]),
  );
  const blocks = textBlocks("First line\ncontinues here.\n\n- one\n- **two**\n## Detail\n1. numbered");
  check(
    "paragraphs, bullets, sub-headings",
    blocks.map((block) => block.type).join(",") === "paragraph,bullet,bullet,heading,bullet",
    blocks.map((block) => block.type),
  );

  const doc: DocumentData = {
    title: "Sprint 9 review | Web",
    subtitle: "Web Team",
    template: "sprintReview",
    project: "Shop",
    author: "Ayşe",
    date: "2026-11-08",
    sections: [
      {
        heading: "Summary",
        text: "We finished **11 of 24** items.\n- Saved cards shipped\n- <script>alert(1)</script> was typed by someone",
        kpis: [
          { label: "Done", value: "46% (11 / 24)" },
          { label: "Story Points", value: "21 / 47" },
        ],
      },
      {
        heading: "Completed",
        table: {
          columns: ["ID", "Title", "State"],
          rows: [
            [1101, "Store card token", "Closed"],
            [1102, '=HYPERLINK("http://evil")', "Closed"],
          ],
          total: 140,
        },
      },
      { heading: "Burnup", chart: { tool: "get_burnup", args: { rootId: 1 }, title: "Burnup", data: {} } },
      { heading: "Risks", text: "- Payment provider API v2 is late" },
      { heading: "Broken", error: "TF401019: no access" },
    ],
  };
  const all = documentBlocks(doc, "November 8, 2026");
  const markdown = documentMarkdown(all, new Map([[2, "/.attachments/strideai-x-3.png"]]));
  check("wiki: title and headings are escaped", markdown.startsWith("# Sprint 9 review \\| Web") && markdown.includes("## Summary"));
  check(
    "wiki: bold kept, HTML escaped",
    markdown.includes("We finished **11 of 24** items.") && markdown.includes("\\<script\\>") && !markdown.includes("<script>"),
  );
  check(
    "wiki: tables and charts",
    markdown.includes("| 1101 | Store card token | Closed |") && markdown.includes("![Burnup](/.attachments/strideai-x-3.png)"),
  );
  check("wiki: a list ends before the next block", /- Saved cards shipped\n- .*\n\n\| \| \|/.test(markdown), markdown.slice(0, 400));
  check("wiki: source errors are shown", markdown.includes("> TF401019: no access"));
  check(
    "wiki path cleaning",
    cleanWikiPath("/StrideAI/Documents/Q4: status? #1 ") === "/StrideAI/Documents/Q4 status 1" && cleanWikiPath(" / ") === "",
  );

  // Word in the StrideAI style
  const images = new Map([[2, { png: PNG, width: 640, height: 320 }]]);
  fs.writeFileSync(`${OUT}/plain.docx`, buildDocx(all, images, doc.title));
  // Excel
  const sheets = documentSheets(doc);
  check("excel: summary and one sheet per table", sheets.map((sheet) => sheet.name).join(",") === "Summary,Completed");
  fs.writeFileSync(
    `${OUT}/tables.xlsx`,
    buildXlsx([...sheets, { name: "Completed", rows: [["a"]] }, { name: "x[1]:y*?/\\".repeat(5), rows: [[1, "two"]] }]),
  );
  check(
    "sheet names are valid and unique",
    JSON.stringify(sheetNames(["Completed", "completed", "a/b", "", "x".repeat(40)])) ===
      JSON.stringify(["Completed", "completed (2)", "a b", "Sheet 4", "x".repeat(31)]),
  );

  // A customer's template, and every file opened with independent parsers
  if (!OFFICE_TOOLS) console.log("skip Word and Excel parser checks: install python-docx and openpyxl for python3, or set STRIDEAI_PYTHON");
  else {
    execFileSync(PY, [path.join(OFFICE, "make_template.py"), `${OUT}/template.docx`]);
    const template = new Uint8Array(fs.readFileSync(`${OUT}/template.docx`));
    const placeholders = (await readTemplate(template)).placeholders;
    check(
      "template: placeholders are found, even split across runs",
      ["title", "project", "author", "date", "kpi:Done", "section:Summary", "#if section:Risks", "/if", "content"].every((item) =>
        placeholders.includes(item),
      ),
      placeholders,
    );
    const sections = doc.sections.map((section, index) => ({ heading: section.heading || "", blocks: sectionBlocks(section, index) }));
    const kpis = new Map([
      ["done", "46% (11 / 24)"],
      ["story points", "21 / 47"],
    ]);
    const filled = await fillTemplate(
      template,
      sections,
      { title: doc.title, subtitle: "Web Team", date: "November 8, 2026", project: "Shop & Co", author: "Ayşe" },
      kpis,
      images,
    );
    fs.writeFileSync(`${OUT}/filled.docx`, filled);

    const report = inspect(`${OUT}/plain.docx`, `${OUT}/filled.docx`, `${OUT}/tables.xlsx`);
    const plain = report[`${OUT}/plain.docx`];
    check("word: valid archive and XML", plain.badCrc === null && plain.badXml.length === 0, plain.badXml);
    check(
      "word: opens with headings, text, and bullets",
      plain.paragraphs[0] === doc.title &&
        plain.paragraphs.includes("Summary") &&
        plain.paragraphs.some((line: string) => line.includes("Saved cards shipped")),
      plain.paragraphs.slice(0, 8),
    );
    check(
      "word: tables with key figures and rows",
      plain.tables.length === 2 && plain.tables[0][0][0] === "Done" && plain.tables[1][2][1] === '=HYPERLINK("http://evil")',
      plain.tables,
    );
    check("word: chart image embedded", plain.images === 1 && plain.embedsResolve && plain.parts.includes("word/media/chart2.png"));
    check(
      "word: script stays text",
      plain.paragraphs.some((line: string) => line.includes("<script>alert(1)</script>")) && !plain.documentXml.includes("<script>"),
    );

    const fill = report[`${OUT}/filled.docx`];
    check("template: valid archive and XML", fill.badCrc === null && fill.badXml.length === 0, fill.badXml);
    check(
      "template: title split across runs is filled and keeps its style",
      fill.documentXml.includes(
        '<w:pStyle w:val="Titel"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Sprint 9 review | Web</w:t>',
      ),
    );
    check(
      "template: fields and key figures",
      fill.paragraphs.includes("Prepared for Shop & Co by Ayşe on November 8, 2026. Done: 46% (11 / 24). Unknown: ."),
    );
    check(
      "template: placeholder next to the logo is filled and the logo stays",
      fill.documentXml.includes('r:embed="rIdLogo"') && fill.paragraphs[0] === doc.title,
    );
    check(
      "template: placeholder in a table is filled; a condition there stays text",
      fill.tables[0][0][0].includes("Report date: November 8, 2026") && fill.tables[0][0][0].includes("{{#if section:Missing}}"),
      fill.tables[0],
    );
    check(
      "template: section placed where asked",
      fill.paragraphs.indexOf("Summary") > 0 && fill.paragraphs.indexOf("Summary") < fill.paragraphs.indexOf("Risks follow:"),
      fill.paragraphs,
    );
    check(
      "template: kept condition shows its lines",
      fill.paragraphs.includes("Risks follow:") && fill.paragraphs.some((line: string) => line.endsWith("Payment provider API v2 is late")),
    );
    check(
      "template: false condition removes its lines",
      !fill.paragraphs.includes("This line must disappear.") && !fill.paragraphs.some((line: string) => line.includes("{{")),
      fill.paragraphs.filter((line: string) => line.includes("{{") || line.includes("disappear")),
    );
    check(
      "template: the rest goes to {{content}} without repeating placed sections",
      fill.paragraphs.filter((line: string) => line === "Summary").length === 1 &&
        fill.paragraphs.includes("Completed") &&
        fill.paragraphs.indexOf("Completed") < fill.paragraphs.indexOf("Closing words stay."),
    );
    check(
      "template: section break and closing text kept",
      (fill.documentXml.match(/<w:sectPr>/g) || []).length === 2 && fill.paragraphs.includes("Closing words stay."),
    );
    check(
      "template: uses the template's own heading style",
      fill.documentXml.includes('<w:pStyle w:val="berschrift1"/>') && fill.documentXml.includes('<w:tblStyle w:val="Tabellenraster"/>'),
    );
    check(
      "template: chart added with its relationship and type",
      fill.images === 2 && fill.embedsResolve && fill.parts.includes("word/media/strideai-chart2.png"),
    );
    check(
      "template: header fields filled",
      Object.values(fill.headers).some((xml) => (xml as string).includes("Contoso · Shop &amp; Co · Sprint 9 review | Web")),
      fill.headers,
    );

    const book = report[`${OUT}/tables.xlsx`];
    check("excel: valid archive and XML", book.badCrc === null && book.badXml.length === 0, book.badXml);
    check(
      "excel: sheets open with values",
      JSON.stringify(Object.keys(book.sheets)) ===
        JSON.stringify(sheetNames(["Summary", "Completed", "Completed", "x[1]:y*?/\\".repeat(5)])) &&
        book.sheets.Completed[2][1] === '=HYPERLINK("http://evil")',
      Object.keys(book.sheets),
    );
    check("excel: opens without warnings", !String(book.warnings || "").length);
    check(
      "excel: formulas stay text and numbers stay numbers",
      book.types.Completed[2][1] === "s" && book.types.Completed[1][0] === "n" && book.sheets.Summary[4][2] === "46% (11 / 24)",
      book.types.Completed,
    );
  }

  // The tool against a fake Azure DevOps
  const fields = [
    ["System.Id", "ID", "integer"],
    ["System.Title", "Title", "string"],
    ["System.WorkItemType", "Work Item Type", "string"],
    ["System.State", "State", "string"],
    ["System.AssignedTo", "Assigned To", "identity"],
    ["Microsoft.VSTS.Scheduling.StoryPoints", "Story Points", "double"],
  ].map(([referenceName, name, type]) => ({ referenceName, name, type }));
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
    if (url.includes("/_apis/wit/fields")) return json({ value: fields });
    if (url.includes("/_apis/wit/wiql")) {
      const query = JSON.parse(String(init.body)).query as string;
      if (query.includes("WorkItemLinks"))
        return json({
          workItemRelations: [
            { rel: null, source: null, target: { id: 1 } },
            { rel: "Microsoft.VSTS.Common.TestedBy-Forward", source: { id: 1 }, target: { id: 9 } },
          ],
        });
      return json({ workItems: [{ id: 1 }, { id: 2 }] });
    }
    const batch = /\/_apis\/wit\/workitems\?ids=([\d,]+)/.exec(decodeURIComponent(url));
    if (batch) {
      const requested = new URL(url).searchParams.get("fields")?.split(",") || [];
      check(
        "tool: only existing fields are requested",
        requested.every((name) => fields.some((field) => field.referenceName === name)),
        requested,
      );
      return json({
        value: batch[1]
          .split(",")
          .map(Number)
          .map((id) => ({
            id,
            rev: 1,
            url: "",
            fields: {
              "System.Id": id,
              "System.Title": `Item ${id}`,
              "System.WorkItemType": id === 9 ? "Test Case" : "User Story",
              "System.State": "Active",
              "System.AssignedTo": { displayName: "Can Demir" },
              "Microsoft.VSTS.Scheduling.StoryPoints": id * 3,
            },
          })),
      });
    }
    return json({ value: [] });
  };
  const ctx: any = {
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" },
    instructions: { general: "", perType: {} },
    userName: "Ayşe",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: {},
  };
  const result = JSON.parse(
    await executeTool(ctx, "create_document", {
      title: "Status",
      template: "status",
      wordTemplate: "Contoso",
      sections: [
        { heading: "Summary", text: "All good." },
        {
          heading: "Stories",
          source: { kind: "query", wiql: "SELECT [System.Id] FROM WorkItems", columns: ["Story Points", "Nope.Field"] },
        },
        { heading: "Tests", source: { kind: "query", wiql: "SELECT [System.Id] FROM WorkItemLinks WHERE x MODE (MustContain)" } },
        { heading: "Bad chart", source: { kind: "chart", tool: "update_work_items", args: {} } },
        { heading: "Bad source", source: { kind: "email" } },
      ],
    }),
  );
  if (result.error) console.log("tool error:", result.error);
  const section = (heading: string) => result.sections.find((item: any) => item.heading === heading);
  const again = JSON.parse(
    await executeTool(ctx, "create_document", {
      title: " status ",
      template: "status",
      sections: [{ heading: "Summary", text: "Mostly good." }],
    }),
  );
  check(
    "versions: each document is recorded; the same title (case and spaces aside) becomes the next version",
    result.version === 1 && result.earlier === 0 && again.version === 2 && again.earlier === 1 && typeof again.next === "string",
    { first: result.version, second: again.version, earlier: again.earlier },
  );
  const library = await loadVersions("p1");
  const sameTitle = versionsOf(library, "Status");
  check(
    "versions: the library lists both, newest first, with plain text for comparing",
    sameTitle.length === 2 &&
      sameTitle[0].version === 2 &&
      documentText(sameTitle[0].data).includes("Mostly good.") &&
      documentText(sameTitle[1].data).includes("All good."),
  );
  check(
    "versions: entries a member planted with the wrong shape are left out of the library",
    isVersion(sameTitle[0]) &&
      !isVersion({ ...sameTitle[0], title: { toString: 1 } }) &&
      !isVersion({ ...sameTitle[0], version: "2" }) &&
      !isVersion({ ...sameTitle[0], data: { title: "x", sections: "nope" } }) &&
      !isVersion(null),
  );
  const trimmed = appendVersion(
    Array.from({ length: 12 }, (_, index) => ({
      id: `v${index}`,
      title: "Weekly",
      template: "status",
      author: "a",
      savedAt: new Date(2026, 0, index + 1).toISOString(),
      version: index + 1,
      data: { title: "Weekly", template: "status", project: "p", author: "a", date: "2026-01-01", sections: [] },
    })),
    { title: "Weekly", template: "status", project: "p", author: "a", date: "2026-01-13", sections: [] },
  );
  check(
    "versions: at most ten per title are kept and the newest gets the next number",
    trimmed.length === 10 && trimmed[trimmed.length - 1].version === 13 && trimmed[0].version === 4,
    trimmed.map((entry) => entry.version),
  );
  check(
    "tool: document fields",
    result.title === "Status" &&
      result.template === "status" &&
      result.wordTemplate === "Contoso" &&
      result.project === "Shop" &&
      result.author === "Ayşe" &&
      /^\d{4}-\d{2}-\d{2}$/.test(result.date),
  );
  check(
    "tool: query table with an extra field by name",
    JSON.stringify(section("Stories").table.columns) === JSON.stringify(["ID", "Type", "Title", "State", "Assigned to", "Story Points"]) &&
      JSON.stringify(section("Stories").table.rows[1]) === JSON.stringify([2, "User Story", "Item 2", "Active", "Can Demir", 6]),
    section("Stories").table,
  );
  check(
    "tool: links query lists each link",
    section("Tests").table.rows.length === 1 &&
      section("Tests").table.rows[0][2] === 9 &&
      section("Tests").table.rows[0][4] === "Test Case",
    section("Tests").table,
  );
  check("tool: write tools can't be charts", /chart can be one of/.test(section("Bad chart").error));
  check(
    "tool: unknown sources fail only their section",
    /not a data source/.test(section("Bad source").error) && section("Summary").text === "All good.",
  );
  const empty = JSON.parse(await executeTool(ctx, "create_document", { title: "", sections: [] }));
  check("tool: needs a title", typeof empty.error === "string");
  const many = JSON.parse(
    await executeTool(ctx, "create_document", { title: "Big", sections: Array.from({ length: 21 }, () => ({ text: "x" })) }),
  );
  check("tool: section limit", typeof many.error === "string");

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
