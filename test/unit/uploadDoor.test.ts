// The upload door: people who asked "where do I upload my SharePoint file or meeting?" find Backlog from a document
// without typing, the catalogue's search knows their words, and nothing here claims a connection that doesn't exist.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { capabilities } from "../../src/assistant/explore";
import { ChatSidebar } from "../../src/chat/chatSidebar";
import { hasCloudLink } from "../../src/chat/composer";
import { UploadCard } from "../../src/features/backlogDesign/uploadCard";
import { allBacklogTexts } from "../../src/features/backlogDesign/texts";
import { DOCUMENT_TYPES, readChatDocuments } from "../../src/features/intake/documents";
import { LANGUAGES, loadLanguage, setLanguage, t } from "../../src/i18n";
import { hubUrl, parseDeepLink } from "../../src/platform/deepLink";

(globalThis as any).document = { documentElement: { lang: "en" } };
(globalThis as any).window = globalThis;
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

// ---- The catalogue ----
const entry = capabilities().find((item) => item.id === "backlogDoc");
const finds = (word: string) =>
  !!entry && [entry.title, entry.detail, entry.prompt, entry.words || ""].join(" ").toLowerCase().includes(word);
check(
  "catalogue: Backlog from a document is there, starts from a file, and is found by the words people use",
  !!entry &&
    entry.upload === true &&
    ["upload", "document", "meeting", "transcript", "sharepoint", "onedrive", "teams", "word", "pdf", "requirements"].every(finds),
  entry,
);
check("catalogue: no other capability starts from a file", capabilities().filter((item) => item.upload).length === 1);

// ---- The card ----
const card = renderToStaticMarkup(React.createElement(UploadCard, { onFiles: () => undefined }));
check(
  "card: title, a file picker limited to the readable types, and the limits",
  card.includes("Backlog from a document") &&
    card.includes("Choose a file") &&
    card.includes(`accept="${DOCUMENT_TYPES.join(",")}"`) &&
    card.includes("up to 3 files, 10 MB each") &&
    card.includes("Nothing is created until you approve"),
  card,
);
check(
  "card: the help is one click away and closed at first; no parent line without a parent",
  card.includes("My file is in SharePoint, OneDrive or Teams") &&
    card.includes('aria-expanded="false"') &&
    !card.includes("Getting your file here") &&
    !card.includes("go under"),
);
const under = renderToStaticMarkup(React.createElement(UploadCard, { underId: 4312, disabled: true, onFiles: () => undefined }));
check(
  "card: under an Epic or Feature it says where the items go; disabled while something runs",
  under.includes("The new items go under #4312.") && /<button[^>]*btn-primary[^>]*disabled/.test(under),
  under,
);
const refused = renderToStaticMarkup(
  React.createElement(UploadCard, { note: t("backlogDocParentOnly", { id: 194 }), onFiles: () => undefined }),
);
check(
  "card: an item that cannot be the parent is said on the card itself, and the upload still works from the top",
  /role="alert"[^>]*>#194 is not an Epic or Feature/.test(refused) && !refused.includes("go under #") && refused.includes("Choose a file"),
  refused,
);

// ---- The link warning ----
check(
  "link warning: SharePoint, OneDrive and Teams links are recognised",
  [
    "see https://contoso.sharepoint.com/sites/web/Shared%20Documents/spec.docx",
    "https://contoso-my.sharepoint.com/:w:/g/personal/x",
    "https://1drv.ms/w/s!abc",
    "https://onedrive.live.com/?id=1",
    "https://teams.microsoft.com/l/meetup-join/19%3ameeting",
  ].every(hasCloudLink),
);
check(
  "link warning: other links and plain words are left alone",
  ![
    "https://dev.azure.com/contoso/Web/_workitems/edit/12",
    "https://learn.microsoft.com/sharepoint",
    "our file is in sharepoint",
    "https://example.com/?next=sharepoint.com",
  ].some(hasCloudLink),
);

// ---- The sidebar row ----
const sidebar = (onBacklogDoc?: () => void) =>
  renderToStaticMarkup(
    React.createElement(ChatSidebar, {
      conversations: [],
      userName: "Ada Lovelace",
      settingsOpen: false,
      onNew: () => undefined,
      onBacklogDoc,
      onOpen: () => undefined,
      onRemove: () => undefined,
      onOpenSettings: () => undefined,
    }),
  );
check(
  "sidebar: the row shows under New chat when the feature is on, and is left out otherwise",
  sidebar(() => undefined).indexOf("New chat") < sidebar(() => undefined).indexOf("Backlog from a document") &&
    sidebar(() => undefined).includes("Backlog from a document") &&
    !sidebar().includes("Backlog from a document"),
);

// ---- The right-click link ----
check(
  "deep link: the link a backlog's right-click builds is read back as the same item",
  (() => {
    try {
      const url = new URL(hubUrl("https://dev.azure.com/contoso", "Fabrikam Web", { upload: 77 }));
      return parseDeepLink(Object.fromEntries(url.searchParams))?.upload === 77;
    } catch {
      // Without the SDK's extension context the address can't be built here; the parser is checked on its own.
      return parseDeepLink({ ids: "77", action: "backlogDoc" })?.upload === 77;
    }
  })(),
);

void (async () => {
  // ---- Reading picked files ----
  const file = (name: string, text: string) => new File([text], name, { type: "text/plain" });
  const read = await readChatDocuments([file("notes.txt", "Checkout must accept gift cards."), file("empty.md", "   ")]);
  check(
    "reader: files become chat documents and one without text is left out and counted",
    read.documents.length === 1 &&
      read.documents[0].name === "notes.txt" &&
      read.documents[0].text.includes("gift cards") &&
      read.empty === 1,
    read,
  );

  // ---- Honest wording in every language: no claim of a connection, and the same brand names everywhere ----
  const designer = await allBacklogTexts();
  for (const { code: language } of LANGUAGES) {
    await loadLanguage(language);
    setLanguage(language);
    const hint = t("composerLinkHint");
    const help = designer[language];
    check(
      `${language}: the upload texts name SharePoint, OneDrive and Teams and the file types`,
      ["SharePoint", "OneDrive", "Teams"].every((name) => hint.includes(name) && help.uploadHelpLink.includes(name)) &&
        help.uploadHelpTeams.includes(".vtt") &&
        help.uploadHelpTeams.includes(".docx") &&
        help.uploadHelpSharePoint.includes("Microsoft 365") &&
        help.uploadTypes.includes(".docx") &&
        t("attachFiles").includes(".docx") &&
        t("capBacklogDocWords").toLowerCase().includes("sharepoint") &&
        t("capBacklogDocWords").toLowerCase().includes("upload"),
      { hint, link: help.uploadHelpLink },
    );
  }
  setLanguage("en");

  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.stdout.write("", () => process.exit(failures ? 1 : 0));
})();
