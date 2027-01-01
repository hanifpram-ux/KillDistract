import { dayNames, label, listNames, t } from "./i18n";
import { serviceOf, type Rule, type TimeWindow } from "./useBlocking";

export function formatTime(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}

/** Accepts 9, 930, 9.30 and 09:30. */
export function parseTime(text: string): number | null {
  const match = /^(\d{1,2})[:.]?(\d{2})?$/.exec(text.trim());
  if (!match) return null;
  const [hours, minutes] = [Number(match[1]), Number(match[2] ?? 0)];
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

function formatDays(days: boolean[]): string {
  const names = dayNames().short;
  const on = days.flatMap((d, i) => (d ? [i] : []));
  if (on.length === 7) return t("everyDay");
  if (on.length === 0) return t("noDays");
  const [first, last] = [on[0], on[on.length - 1]];
  return last - first === on.length - 1 && on.length > 2
    ? t("dayRange", { from: names[first], to: names[last] })
    : listNames(on.map((i) => names[i]), 7);
}

// Isolated left to right so Arabic text cannot swap the two times, and joined
// so they stay on one line.
const formatWindow = (w: TimeWindow) =>
  `${formatDays(w.days)} \u2066${formatTime(w.start)}\u2060–\u2060${formatTime(w.end)}\u2069`;

export function describeWhat(rule: Rule): string {
  const { features } = serviceOf(rule);
  if (rule.everything) return t(features.length ? "everything" : "blocked");
  const names = (blocked: boolean) =>
    features.filter((f) => rule.features.includes(f.id) === blocked).map((f) => label(f.label));
  const [blocked, open] = [names(true), names(false)];
  if (blocked.length === 0) return t("notBlocked");
  return open.length > 0 && blocked.length > open.length
    ? t("allBut", { list: listNames(open) })
    : listNames(blocked);
}

export function describeWhen(rule: Rule): string {
  if (rule.when === "always") return t("whenAlways");
  if (rule.when === "focus") return t("whenFocus");
  return rule.windows.length ? listNames(rule.windows.map(formatWindow), 4) : t("noTimes");
}
