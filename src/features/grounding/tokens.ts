// Search terms for every language StrideAI speaks, with no model and nothing to download.
//
// Letters of any script count (the old tokenizer kept only a-z, so Russian, Chinese, Japanese and Korean pages had no
// terms at all). Chinese, Japanese and Korean have no spaces between words, so their text becomes overlapping pairs of
// characters, the usual way to search those languages without a dictionary. Words in other scripts are folded (case,
// accents, ß, ł, Turkish dotless i) and also indexed by a light stem, so "deployments", "deployed" and "deploying"
// meet at "deploy" and "dağıtımları" meets "dağıtım". The stemmer is the same for every language on purpose: a query
// in one language and a page in another still produce the same stem for a shared word such as a product name.
// The word itself is kept next to its stem, so an exact match still ranks above a stem-only match.

/** Scripts written without spaces between words: indexed as character pairs. */
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]/u;
const SEGMENT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]+|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]+/gu;

/** Letters that don't lose their marks to Unicode decomposition. */
const FOLD: Record<string, string> = { ı: "i", ß: "ss", ł: "l", ø: "o", æ: "ae", œ: "oe", đ: "d", ð: "d", þ: "th" };

/** Common words of the 13 languages, written as they are after folding. Short on purpose: only words that never help. */
const STOP = new Set(
  [
    // English
    "the a an and or of to in on for with by is are was were be been it its this that these those as at from into about than then so if not no we our you your they their i me my he she his her do does did done can could should would will may might must have has had which who whom what when where why how all any each more most other some such only own same too very s t just also",
    // German
    "der die das den dem des ein eine einer eines einem einen und oder nicht ist sind war wird werden wurde mit von zu im in auf fur fuer als auch es sie er wir ihr ich dass bei nach aus wie",
    // French
    "le la les un une des du de et ou est sont pas ne que qui dans pour par sur avec au aux ce cette ces il elle nous vous ils se sa son ses leur",
    // Spanish, Portuguese, Italian
    "el los las del al y o es son no que en por con para su sus se lo un una unos unas como mas pero o os as do da dos das em um uma e nao com para il lo gli i di che per non sono una nel della delle degli",
    // Turkish
    "ve veya ile bir bu su o da de mi mu icin gibi daha cok en ama ne olan olarak her",
    // Polish, Czech
    "i w z na do sie nie jest to ze jak od po za oraz lub czy a v se je na ze s k o jako nebo ale by",
    // Russian
    "и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только ее мне было вот от меня еще нет о из ему или это",
  ]
    .join(" ")
    .split(" "),
);

/**
 * Endings that one light pass strips, longest first, written after folding. A word keeps at least four letters, so
 * short words stay whole. English, German, the Romance languages, Turkish, Polish, Czech and Russian.
 */
const SUFFIXES = [
  // Turkish chains first: they are the longest.
  "lerinden",
  "larindan",
  "lerinde",
  "larinda",
  "lerini",
  "larini",
  "lerin",
  "larin",
  "leri",
  "lari",
  "ler",
  "lar",
  "inden",
  "indan",
  "unden",
  "undan",
  "inde",
  "inda",
  "unde",
  "unda",
  "den",
  "dan",
  "ten",
  "tan",
  "nin",
  "nun",
  // Romance
  "aciones",
  "acion",
  "azioni",
  "azione",
  "coes",
  "cao",
  "ations",
  "ation",
  "ements",
  "ement",
  "mente",
  "ments",
  "ment",
  // German
  "ungen",
  "heiten",
  "keiten",
  "heit",
  "keit",
  "ung",
  "lich",
  "isch",
  // English
  "ings",
  "ing",
  "ies",
  "ied",
  "ers",
  "ed",
  "er",
  "es",
  "ly",
  // Slavic (Latin script)
  "ach",
  "ami",
  "ego",
  "emu",
  "ych",
  "ich",
  "owi",
  "ow",
  "om",
  "em",
  "ie",
  "ia",
  "ou",
  "um",
  // Single letters last
  "s",
  "a",
  "e",
  "i",
  "o",
  "u",
  "y",
  // Russian
  "ями",
  "ами",
  "ого",
  "его",
  "ому",
  "ему",
  "ыми",
  "ими",
  "ых",
  "их",
  "ой",
  "ей",
  "ий",
  "ый",
  "ая",
  "яя",
  "ое",
  "ее",
  "ую",
  "юю",
  "ов",
  "ев",
  "ам",
  "ям",
  "ах",
  "ях",
  "ом",
  "ем",
  "ия",
  "ие",
  "ию",
  "ии",
  "а",
  "я",
  "о",
  "е",
  "у",
  "ю",
  "ы",
  "и",
  "ь",
].sort((a, b) => b.length - a.length);

const MIN_STEM = 4;

/** The word without one common ending, or the word itself when what would be left is too short. */
export function stem(word: string): string {
  const length = [...word].length;
  for (const suffix of SUFFIXES) {
    if (word.endsWith(suffix) && length - [...suffix].length >= MIN_STEM) return word.slice(0, word.length - suffix.length);
  }
  return word;
}

/** Lower case, accents off for alphabetic scripts, and the letters decomposition can't fold. */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/([\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}])\p{M}+/gu, "$1")
    .normalize("NFC")
    .replace(/[ıßłøæœđðþ]/g, (letter) => FOLD[letter]);
}

/** Overlapping character pairs of a run of Chinese, Japanese or Korean; one character alone stays a term. */
function pairs(run: string): string[] {
  const characters = [...run];
  if (characters.length === 1) return characters;
  const out: string[] = [];
  for (let index = 0; index < characters.length - 1; index++) out.push(characters[index] + characters[index + 1]);
  return out;
}

/** The search terms of a text: words and their stems, or character pairs for Chinese, Japanese and Korean. */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const word of fold(text).split(/[^\p{L}\p{N}]+/u)) {
    if (!word) continue;
    for (const segment of word.match(SEGMENT) || []) {
      if (CJK.test(segment)) {
        out.push(...pairs(segment));
        continue;
      }
      if ([...segment].length < 2 || STOP.has(segment)) continue;
      out.push(segment);
      if (/^\p{N}+$/u.test(segment)) continue;
      const root = stem(segment);
      if (root !== segment) out.push(root);
    }
  }
  return out;
}
