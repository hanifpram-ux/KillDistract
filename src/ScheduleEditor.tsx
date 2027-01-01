import { useState } from "react";
import { formatTime, parseTime } from "./describe";
import { Icon } from "./icons";
import type { TimeWindow } from "./useBlocking";
import { dayNames, t, type TextKey } from "./i18n";

const DAY_MINUTES = 24 * 60;
export const DEFAULT_WINDOW: TimeWindow = {
  days: [true, true, true, true, true, false, false],
  start: 9 * 60,
  end: 17 * 60,
};

const EVERY_DAY = Array<boolean>(7).fill(true);
const PRESETS: { label: TextKey; window: TimeWindow }[] = [
  { label: "workHours", window: DEFAULT_WINDOW },
  { label: "evening", window: { days: EVERY_DAY, start: 18 * 60, end: 22 * 60 } },
  { label: "night", window: { days: EVERY_DAY, start: 22 * 60, end: 6 * 60 } },
];

function TimeField(props: { label: string; value: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    const parsed = draft === null ? null : parseTime(draft);
    if (parsed !== null && parsed !== props.value) props.onChange(parsed);
    setDraft(null);
  };

  return (
    <input
      aria-label={props.label}
      value={draft ?? formatTime(props.value)}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={(event) => event.target.select()}
      onBlur={commit}
      onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      maxLength={5}
      className="h-8 w-16 rounded-[9px] border border-line bg-black text-center tabular-nums select-text focus:border-white/60"
    />
  );
}

/** The day as a line, lit where blocking applies. */
function DayLine({ start, end }: TimeWindow) {
  const at = (minutes: number) => `${(minutes / DAY_MINUTES) * 100}%`;
  const spans = start < end ? [[start, end]] : [[start, DAY_MINUTES], [0, end]];
  return (
    <div aria-hidden="true">
      <div className="relative h-1 rounded-full bg-white/12">
        {spans.map(([from, to]) => (
          <span
            key={from}
            className="absolute inset-y-0 rounded-full bg-ink shadow-[0_0_10px_1px_#f3e9dc80]"
            style={{ insetInlineStart: at(from), width: at(to - from) }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-xs font-normal text-faint tabular-nums">
        {[0, 6, 12, 18, 24].map((hour) => (
          <span key={hour}>{hour}</span>
        ))}
      </div>
    </div>
  );
}

interface Props {
  windows: TimeWindow[];
  onChange: (windows: TimeWindow[]) => void;
}

export function ScheduleEditor({ windows, onChange }: Props) {
  const update = (index: number, change: Partial<TimeWindow>) =>
    onChange(windows.map((w, i) => (i === index ? { ...w, ...change } : w)));

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map(({ label, window }) => (
          <button
            key={label}
            onClick={() => onChange([window])}
            className="h-8 rounded-full border border-line px-3.5 text-sm text-soft transition-colors hover:border-white/40 hover:text-ink"
          >
            {t(label)}
          </button>
        ))}
      </div>
      {windows.map((window, index) => (
        <div key={index} className="flex flex-col gap-3.5 rounded-xl border border-line p-3.5">
          <div className="flex gap-1.5">
            {dayNames().compact.map((day, d) => (
              <button
                key={d}
                aria-label={dayNames().short[d]}
                aria-pressed={window.days[d]}
                onClick={() => update(index, { days: window.days.map((on, i) => (i === d ? !on : on)) })}
                className={`grid size-8 place-items-center rounded-full border text-xs transition-colors ${
                  window.days[d] ? "border-ink bg-ink text-black" : "border-line text-soft hover:border-white/50"
                }`}
              >
                {day}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-sm text-soft">
            <TimeField label={t("from")} value={window.start} onChange={(start) => update(index, { start })} />
            {t("to")}
            <TimeField label={t("to")} value={window.end} onChange={(end) => update(index, { end })} />
            {window.end <= window.start && <span className="font-normal text-faint">{t("nextDay")}</span>}
            {windows.length > 1 && (
              <button
                aria-label={t("removeTimes")}
                onClick={() => onChange(windows.filter((_, i) => i !== index))}
                className="ms-auto grid size-8 place-items-center rounded-full text-faint hover:bg-white/8 hover:text-ink"
              >
                <Icon name="close" size={14} />
              </button>
            )}
          </div>
          <DayLine {...window} />
        </div>
      ))}
      <button
        onClick={() => onChange([...windows, DEFAULT_WINDOW])}
        className="flex items-center gap-2 self-start rounded-full px-2 py-1 text-sm text-soft hover:text-ink"
      >
        <Icon name="plus" size={14} />
        {t("addTimes")}
      </button>
    </div>
  );
}
