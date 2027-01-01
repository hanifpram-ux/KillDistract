import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PageTitle } from "./controls";
import { ServiceDisc } from "./ServiceDisc";
import { serviceOf, type useBlocking } from "./useBlocking";
import { dayNames, t } from "./i18n";

interface Day {
  date: string;
  focusMinutes: number;
  sessions: number;
  blocked: number;
}

interface Insights {
  days: Day[];
  top: [ruleId: string, count: number][];
}

const REFRESH_MS = 5000;

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (hours === 0) return t("minutes", { m });
  return m ? t("hoursMinutes", { h: hours, m }) : t("hours", { h: hours });
}

const weekday = (date: string) => dayNames().short[(new Date(`${date}T12:00`).getDay() + 6) % 7];

interface ChartProps {
  title: string;
  total: string;
  days: Day[];
  value: (day: Day) => number;
  describe: (day: Day) => string;
}

function WeekBars({ title, total, days, value, describe }: ChartProps) {
  const max = Math.max(...days.map(value), 1);
  const today = days.length - 1;
  return (
    <figure className="min-w-0">
      <figcaption>
        <span className="block text-soft">{title}</span>
        <span className="mt-1 block text-[30px] leading-tight font-light">{total}</span>
      </figcaption>
      <ul className="mt-5 flex border-b border-white/15">
        {days.map((day, i) => (
          <li
            key={day.date}
            tabIndex={0}
            aria-label={`${weekday(day.date)}: ${describe(day)}`}
            className="group relative flex h-[132px] flex-1 items-end justify-center"
          >
            <span
              className={`w-5 rounded-t-[4px] transition-colors group-hover:bg-white ${
                i === today ? "bg-ink shadow-[0_0_18px_2px_#f3e9dc59]" : "bg-[#8f8b86]"
              }`}
              style={{ height: value(day) ? `max(3px, ${(value(day) / max) * 100}%)` : 0 }}
            />
            <span className="pointer-events-none absolute -top-9 z-10 hidden rounded-lg border border-white/20 bg-[#111] px-2.5 py-1 text-[13px] whitespace-nowrap group-hover:block group-focus:block">
              {describe(day)}
            </span>
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="mt-2 flex text-center text-[13px] text-faint">
        {days.map((day, i) => (
          <span key={day.date} className={`flex-1 ${i === today ? "text-ink" : ""}`}>
            {i === today ? t("today") : weekday(day.date)}
          </span>
        ))}
      </div>
    </figure>
  );
}

export function InsightsScreen({ blocking }: { blocking: ReturnType<typeof useBlocking> }) {
  const [insights, setInsights] = useState<Insights | null>(null);

  useEffect(() => {
    const load = () => void invoke<Insights>("get_insights").then(setInsights);
    load();
    const interval = setInterval(load, REFRESH_MS);
    return () => clearInterval(interval);
  }, []);

  if (!insights || !blocking.rules) return null;
  const { days, top } = insights;
  const sum = (value: (day: Day) => number) => days.reduce((total, day) => total + value(day), 0);
  // Something removed from the list keeps its place in the totals, not here.
  const resisted = top.flatMap(([id, times]) => {
    const rule = blocking.rules!.find((r) => r.id === id);
    return rule ? [{ rule, times }] : [];
  });

  return (
    <div className="max-w-[860px] px-9 pt-10 pb-10">
      <PageTitle title={t("last7")} />
      <div className="mt-8 grid grid-cols-2 gap-12">
        <WeekBars
          title={t("timeInFocus")}
          total={formatMinutes(sum((d) => d.focusMinutes))}
          days={days}
          value={(d) => d.focusMinutes}
          describe={(d) => t("sessionsCount", { time: formatMinutes(d.focusMinutes), n: d.sessions })}
        />
        <WeekBars
          title={t("stopped")}
          total={String(sum((d) => d.blocked))}
          days={days}
          value={(d) => d.blocked}
          describe={(d) => t("stoppedCount", { n: d.blocked })}
        />
      </div>

      <h2 className="mt-12 mb-2 font-semibold">{t("pulls")}</h2>
      {resisted.length === 0 && (
        <p className="font-normal text-soft">{t("nothingYet")}</p>
      )}
      <ol>
        {resisted.slice(0, 5).map(({ rule, times }) => (
          <li key={rule.id} className="flex h-14 items-center gap-4 border-b border-white/8 last:border-0">
            <ServiceDisc rule={rule} active={blocking.status.activeIds.includes(rule.id)} size={32} />
            {serviceOf(rule).name}
            <span className="ms-auto font-normal text-soft tabular-nums">{times}×</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
