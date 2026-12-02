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
