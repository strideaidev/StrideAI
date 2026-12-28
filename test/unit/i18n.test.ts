import { LANGUAGES, loadLanguage, MessageKey, t, toLanguage } from "../../src/i18n";
import { de } from "../../src/locales/de";
import { en } from "../../src/locales/en";
import { es } from "../../src/locales/es";
import { fr } from "../../src/locales/fr";
import { tr } from "../../src/locales/tr";
import { cs } from "../../src/locales/cs";
import { it } from "../../src/locales/it";
import { ja } from "../../src/locales/ja";
import { ko } from "../../src/locales/ko";
import { pl } from "../../src/locales/pl";
import { pt } from "../../src/locales/pt";
import { ru } from "../../src/locales/ru";
import { zh } from "../../src/locales/zh";
import { BACKLOG_DESIGN_MESSAGES } from "../../src/features/backlogDesign/messages";
import backlogDesignerZh from "../../src/features/backlogDesign/ui/zh";
import { CAPACITY_MESSAGES } from "../../src/features/capacity/messages";
import { COVERAGE_MESSAGES } from "../../src/features/coverage/messages";
import { DELIVERY_TRACK_MESSAGES } from "../../src/features/deliveryTrack/messages";
import { CATCH_TEXT_TRANSLATIONS } from "../../src/features/deliveryTrack/text.translations";
import { LICENCE_TEXT_TRANSLATIONS } from "../../src/features/licences/text.translations";
import { MATURITY_MESSAGES } from "../../src/features/maturity/messages";
import { MATURITY_TEXT_TRANSLATIONS } from "../../src/features/maturity/text.translations";
import { ALL_PK_TEXTS } from "../../src/features/productKnowledge/texts";
import { QUALITY_MESSAGES } from "../../src/features/quality/messagesData";
import { SUMS_MENU_LABEL } from "../../src/features/quickSums/menuLabel";
import { SUMS_TEXT_TRANSLATIONS } from "../../src/features/quickSums/text.translations";
import { REAL_TIME_MESSAGES } from "../../src/features/realTime/messages";
import { TIME_TEXT_TRANSLATIONS } from "../../src/features/realTime/text.translations";
import { SPRINT_GOAL_MESSAGES } from "../../src/features/sprintGoals/messages";
import { GOAL_TEXT_TRANSLATIONS } from "../../src/features/sprintGoals/text.translations";
import { CHECKLIST_MESSAGES } from "../../src/features/checklists/messages";
import { CHECKLIST_TEXT_TRANSLATIONS } from "../../src/features/checklists/text.translations";
import { RELATED_TEXT_TRANSLATIONS } from "../../src/features/related/text.translations";
import { TAGS_TEXT_TRANSLATIONS } from "../../src/features/tagCleanup/text.translations";
import { PRINT_TEXT_TRANSLATIONS } from "../../src/features/printCards/text.translations";
import { PRINT_MENU_LABEL } from "../../src/features/printCards/menuLabel";
import { TASK_TEMPLATE_MESSAGES } from "../../src/features/taskTemplates/messages";
import { TEMPLATE_TEXT_TRANSLATIONS } from "../../src/features/taskTemplates/text.translations";
import { TEAM_MEMORY_MESSAGES } from "../../src/features/teamMemory/messages";
import { TEST_REPORT_MESSAGES } from "../../src/features/testReport/messages";
import { REPORT_TEXT_TRANSLATIONS } from "../../src/features/testReport/text.translations";
import { TEST_RUN_MESSAGES } from "../../src/features/testRun/messages";

(globalThis as any).document = { documentElement: { lang: "en" } };

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

// t() falls back to English, so a missing translation would pass silently; compare the raw dictionaries instead.
const keys = Object.keys(en) as MessageKey[];
const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1])
    .sort()
    .join(",");
check("English has its keys", keys.length > 1000, keys.length);

const OWN: Record<string, Record<string, string>> = { cs, de, es, fr, it, ja, ko, pl, pt, ru, tr, zh };
for (const { code } of LANGUAGES.filter((language) => language.code !== "en")) {
  const own = OWN[code];
  const text = (key: MessageKey) => own[key];
  const missing = keys.filter((key) => typeof text(key) !== "string" || !text(key).trim());
  check(`${code}: every key is translated`, !missing.length, missing.slice(0, 20));
  const mismatched = keys.filter((key) => !missing.includes(key) && placeholders(text(key)) !== placeholders(t(key, undefined, "en")));
  check(`${code}: placeholders match English`, !mismatched.length, mismatched.slice(0, 20));
  const extra = Object.keys(own).filter((key) => !keys.includes(key as MessageKey));
  check(`${code}: no unknown keys`, !extra.length, extra);
}

check(
  "Azure DevOps cultures map to StrideAI languages",
  toLanguage("zh-HK") === "zh" &&
    toLanguage("pt-BR") === "pt" &&
    toLanguage("cs-CZ") === "cs" &&
    toLanguage("ja-JP") === "ja" &&
    toLanguage("nl-NL") === undefined,
);

// The zh locale is Traditional Chinese as written in Taiwan (zh-TW). Three checks find Simplified text:
// 1. Big5 is Taiwan's character set, so a character outside it is Simplified (发, 说) or a variant Taiwan does not
//    write (羣 for 群). Being in Big5 proves nothing by itself: many Simplified characters are old forms Big5 also holds.
// 2. SIMPLIFIED_SHARED lists those shared characters that product text only ever uses in their Simplified sense.
//    Shared characters Taiwan writes every day (准 in 核准, 台, 群, 里 in 里程碑, 干 in 干擾) are left out on purpose.
// 3. MAINLAND_WORDS lists words spelled with everyday shared characters, and Mainland terms Taiwan words differently.
const big5 = new Set<string>();
const big5Decoder = new TextDecoder("big5");
for (let lead = 0xa1; lead <= 0xf9; lead++)
  for (let trail = 0x40; trail <= 0xfe; trail++) {
    if (trail > 0x7e && trail < 0xa1) continue;
    big5.add(big5Decoder.decode(new Uint8Array([lead, trail])));
  }
const SIMPLIFIED_SHARED = new Set("万与么于价优体儿几厂后听坏复圣宁并庄异怀惊愿扰据机极构柜气洁确离种网胜荐虫触赶适");
const MAINLAND_WORDS = ["每周", "本周", "上周", "下周", "哪里", "里面", "刷新", "管道"];
// Names saved outside the extension keep the spelling they first shipped with, or saved pages would be left behind.
const STORED_NAMES = new Set([zh.notesWikiFolder]);
const isSimplified = (text: string): boolean =>
  [...text].some((char) => SIMPLIFIED_SHARED.has(char) || (char >= "\u4e00" && char <= "\u9fff" && !big5.has(char))) ||
  MAINLAND_WORDS.some((word) => text.includes(word));
const texts = (value: unknown): string[] =>
  typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(texts) : [];
const ZH_TABLES: Record<string, unknown> = {
  locale: zh,
  backlogDesign: BACKLOG_DESIGN_MESSAGES.zh,
  backlogDesigner: backlogDesignerZh,
  capacity: CAPACITY_MESSAGES.zh,
  coverage: COVERAGE_MESSAGES.zh,
  deliveryTrack: DELIVERY_TRACK_MESSAGES.zh,
  catchUp: CATCH_TEXT_TRANSLATIONS.zh,
  licences: LICENCE_TEXT_TRANSLATIONS.zh,
  maturity: MATURITY_MESSAGES.zh,
  maturityCard: MATURITY_TEXT_TRANSLATIONS.zh,
  productKnowledge: ALL_PK_TEXTS.zh,
  quality: QUALITY_MESSAGES.zh,
  quickSums: [SUMS_TEXT_TRANSLATIONS.zh, SUMS_MENU_LABEL.zh],
  realTime: REAL_TIME_MESSAGES.zh,
  realTimeCard: TIME_TEXT_TRANSLATIONS.zh,
  sprintGoals: [SPRINT_GOAL_MESSAGES.zh, GOAL_TEXT_TRANSLATIONS.zh],
  taskTemplates: [TASK_TEMPLATE_MESSAGES.zh, TEMPLATE_TEXT_TRANSLATIONS.zh],
  checklists: [CHECKLIST_MESSAGES.zh, CHECKLIST_TEXT_TRANSLATIONS.zh],
  related: RELATED_TEXT_TRANSLATIONS.zh,
  tagCleanup: TAGS_TEXT_TRANSLATIONS.zh,
  printCards: [PRINT_TEXT_TRANSLATIONS.zh, PRINT_MENU_LABEL.zh],
  teamMemory: TEAM_MEMORY_MESSAGES.zh,
  testReport: TEST_REPORT_MESSAGES.zh,
  testReportCard: REPORT_TEXT_TRANSLATIONS.zh,
  testRun: TEST_RUN_MESSAGES.zh,
};
check("Big5 characters are known", big5.has("資") && big5.has("庫") && !big5.has("资") && !big5.has("库"), big5.size);
check(
  "the listed shared characters are all in Big5",
  [...SIMPLIFIED_SHARED].every((char) => big5.has(char)),
);
for (const text of ["发布说明", "字体", "复制", "之后", "用于", "合并", "价格", "机器", "每周", "哪里", "羣組"])
  check(`"${text}" is caught as not Traditional Chinese`, isSimplified(text));
for (const text of ["版本資訊", "字體", "複製", "之後", "用於", "合併", "核准", "平台", "群組", "里程碑", "干擾", "每週", "Bug #42"])
  check(`"${text}" passes as Traditional Chinese`, !isSimplified(text));
check("zh release notes keep their wiki folder, where teams already have pages", zh.notesWikiFolder === "发布说明");
for (const [name, table] of Object.entries(ZH_TABLES)) {
  const simplified = texts(table).filter((text) => isSimplified(text) && !STORED_NAMES.has(text));
  check(`zh ${name}: Traditional Chinese only`, texts(table).length > 0 && !simplified.length, simplified.slice(0, 5));
}
check("variables are filled in", t("toolReadItem", { id: 42 }, "de").includes("42"));
// The remembered notes heading in Settings > Memory once shared its key with the release notes card and showed "{sprint}".
check("the memory notes heading fills in its count", t("memoryNotesTitle", { count: 3 }, "en") === "Remembered notes (3)");

void (async () => {
  check("German shows in English until it is loaded", t("newChat", undefined, "de") === t("newChat", undefined, "en"));
  check("Turkish shows in English until it is loaded", t("newChat", undefined, "tr") === en.newChat);
  await Promise.all([loadLanguage("de"), loadLanguage("fr"), loadLanguage("es"), loadLanguage("tr"), loadLanguage("en")]);
  check(
    "loaded languages show their own strings",
    t("newChat", undefined, "de") === de.newChat &&
      t("newChat", undefined, "fr") === fr.newChat &&
      t("newChat", undefined, "es") === es.newChat &&
      t("newChat", undefined, "tr") === tr.newChat,
  );
  check("loaded strings fill in variables", t("toolReadItem", { id: 42 }, "de") === de.toolReadItem.replace("{id}", "42"));

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
