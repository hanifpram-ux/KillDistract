import { useEffect, useState } from "react";
import { PageTitle } from "./controls";
import { describeWhat, describeWhen } from "./describe";
import { ServiceDisc } from "./ServiceDisc";
import { coverage, serviceOf, type Rule, type useBlocking } from "./useBlocking";
import { dayNames, listNames, t } from "./i18n";

const DAY = 24 * 60;
const WEEK = 7 * DAY;

/** Blocked spans in minutes since Monday 00:00; one past Sunday wraps to Monday. */
function weekSpans(rule: Rule): [number, number][] {
  return rule.windows.flatMap((w) =>
    w.days.flatMap((on, day): [number, number][] => {
      if (!on) return [];
      const start = day * DAY + w.start;
      const end = start + ((w.end - w.start + DAY) % DAY || DAY);
      return end <= WEEK ? [[start, end]] : [[start, WEEK], [0, end - WEEK]];
    }),
  );
}

function minuteOfWeek(): number {
  const now = new Date();
  return ((now.getDay() + 6) % 7) * DAY + now.getHours() * 60 + now.getMinutes();
}

const at = (minutes: number) => `${(minutes / WEEK) * 100}%`;

interface Props {
  blocking: ReturnType<typeof useBlocking>;
  onOpen: (rule: Rule) => void;
}

export function ScheduleScreen({ blocking, onOpen }: Props) {
  const [now, setNow] = useState(minuteOfWeek);
  useEffect(() => {
    const interval = setInterval(() => setNow(minuteOfWeek()), 30_000);
    return () => clearInterval(interval);
  }, []);

  const rules = (blocking.rules ?? []).filter((rule) => coverage(rule) > 0);
  const scheduled = rules.filter((rule) => rule.when === "schedule");
  const names = (when: Rule["when"]) =>
    listNames(rules.filter((rule) => rule.when === when).map((rule) => serviceOf(rule).name), 6);
  const always = names("always");
  const focus = names("focus");

  return (
    <div className="max-w-[960px] px-9 pt-10 pb-10">
      <PageTitle title={t("yourWeek")}>{t("weekHint")}</PageTitle>

      {scheduled.length > 0 ? (
        <div className="mt-9">
          <div className="ms-[188px] grid grid-cols-7 pb-2 text-[13px] text-faint">
            {dayNames().short.map((day, i) => (
              <span key={day} className={Math.floor(now / DAY) === i ? "text-ink" : ""}>
                {day}
              </span>
            ))}
          </div>
          <ul>
            {scheduled.map((rule) => (
              <li key={rule.id}>
                <button
                  onClick={() => onOpen(rule)}
                  aria-label={`${serviceOf(rule).name}: ${t("summary", { what: describeWhat(rule), when: describeWhen(rule) })}`}
                  className="flex h-[58px] w-full items-center rounded-xl text-start transition-colors hover:bg-white/4"
                >
                  <span className="flex w-[188px] shrink-0 items-center gap-3.5 pe-4 ps-2">
                    <ServiceDisc rule={rule} active={blocking.status.activeIds.includes(rule.id)} size={32} />
                    <span className="truncate">{serviceOf(rule).name}</span>
                  </span>
                  <span className="relative h-full flex-1">
                    {dayNames().short.map((day, i) => (
                      <span key={day} className="absolute inset-y-0 w-px bg-white/9" style={{ insetInlineStart: at(i * DAY) }} />
                    ))}
                    <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/10" />
                    {weekSpans(rule).map(([start, end], i) => (
                      <span
                        key={i}
                        className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-ink shadow-[0_0_11px_1px_#f3e9dc99]"
                        style={{ insetInlineStart: at(start), width: at(end - start) }}
                      />
                    ))}
                    <span className="absolute inset-y-0 w-px bg-white/70" style={{ insetInlineStart: at(now) }} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-9 font-normal text-soft">
          {t("noSchedule")}
        </p>
      )}

      <dl className="mt-9 grid grid-cols-[auto_1fr] gap-x-8 gap-y-2.5 border-t border-white/8 pt-6">
        <dt className="text-soft">{t("allTheTime")}</dt>
        <dd className="font-normal">{always || t("nothing")}</dd>
        <dt className="text-soft">{t("whileYouFocus")}</dt>
        <dd className="font-normal">{focus || t("nothing")}</dd>
      </dl>
    </div>
  );
}
