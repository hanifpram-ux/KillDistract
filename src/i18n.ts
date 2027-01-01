import ar from "../shared/locales/ar.json";
import en from "../shared/locales/en.json";
import es from "../shared/locales/es.json";
import id from "../shared/locales/id.json";
import pt from "../shared/locales/pt.json";
import zh from "../shared/locales/zh.json";

const LOCALES: Record<string, typeof en> = { en, id, zh, ar, es, pt };

/** Each language in its own words, so anyone can find theirs. */
export const LANGUAGES = [
  ["en", "English"],
  ["id", "Bahasa Indonesia"],
  ["zh", "中文"],
  ["ar", "العربية"],
  ["es", "Español"],
  ["pt", "Português"],
] as const;

export type TextKey = keyof typeof en.ui;

let language = "en";
let texts = en;
let days: { short: string[]; compact: string[] } = { short: [], compact: [] };
let conjunction: Intl.ListFormat;

/** App calls this before anything renders, so `t` always has the right texts. */
export function setLanguage(next: string) {
  if (next === language && days.short.length) return;
  language = next in LOCALES ? next : "en";
  texts = LOCALES[language];
  conjunction = new Intl.ListFormat(language, { type: "conjunction" });

  const names = (weekday: "short" | "narrow") => {
    const format = new Intl.DateTimeFormat(language, { weekday, timeZone: "UTC" });
    // 4 January 2027 is a Monday.
    return Array.from({ length: 7 }, (_, i) =>
      format.format(Date.UTC(2027, 0, 4 + i)).replace(".", ""),
    );
  };
  const short = names("short");
  // Arabic has no short forms, and Chinese ones all start alike.
  days = { short, compact: language === "ar" || language === "zh" ? names("narrow") : short };
  document.documentElement.lang = language;
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
}

const fill = (text: string, values: Record<string, string | number> = {}) =>
  text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));

export const t = (key: TextKey, values?: Record<string, string | number>) => fill(texts.ui[key], values);

/** Catalog labels are in English and double as the key. */
export const label = (english: string) => (texts.labels as Record<string, string>)[english] ?? english;

/** Errors arrive as a key, with any technical details on the next line. */
export function errorText(error: string): string {
  const [key, detail] = error.split("\n", 2);
  const text = (texts.errors as Record<string, string>)[key];
  if (!text) return error;
  return detail ? `${text}: ${detail}` : text;
}

/** Monday first. `compact` fits a small button. */
export const dayNames = () => days;

/** "A, B and 2 more", the way the language joins a list. */
export function listNames(names: string[], max = 3): string {
  if (names.length <= max) return conjunction.format(names);
  const shown = names.slice(0, max - 1).join(language === "ar" ? "، " : language === "zh" ? "、" : ", ");
  return t("andMore", { list: shown, n: names.length - max + 1 });
}
