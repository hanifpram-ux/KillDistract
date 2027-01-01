import { useEffect } from "react";
import { describeWhat } from "./describe";
import { Dial } from "./Dial";
import { Icon } from "./icons";
import { ServiceDisc } from "./ServiceDisc";
import { serviceOf, type Rule } from "./useBlocking";
import { clockParts, clockText, dialProgress, endTime, type Mode, type TimerState, type useTimer } from "./useTimer";
import { t, type TextKey } from "./i18n";

const MODES: { id: Mode; label: TextKey }[] = [
  { id: "pomodoro", label: "pomodoro" },
  { id: "stopwatch", label: "stopwatch" },
];
const MAX_SHOWN = 6;

function Clock({ timer }: { timer: TimerState }) {
  const { main, seconds } = clockParts(timer);
  const pomodoro = timer.mode === "pomodoro";
  const ends = endTime(timer);
  const cells = (text: string) =>
    // Fixed-width cells: Inter's own tabular figures add a foot to the 1.
    [...text].map((char, i) => (
      <span key={i} className={`inline-block text-center ${char === ":" ? "w-[0.3em]" : "w-[0.62em]"}`}>
        {char}
      </span>
    ));

  return (
    <div className="flex flex-col items-center">
      <p className="text-sm text-soft">{t(pomodoro ? timer.phase : "stopwatch")}</p>
      <p dir="ltr" role="timer" aria-label={clockText(timer)} className="relative mt-[0.03em] leading-none">
        <span
          className="block font-thin whitespace-nowrap"
          style={{ fontSize: `calc(var(--disc) * ${main.length > 2 ? 0.25 : 0.4})` }}
        >
          {cells(main)}
        </span>
        <span
          className="absolute bottom-[0.55em] left-full font-light whitespace-nowrap text-soft"
          style={{ fontSize: "calc(var(--disc) * 0.085)" }}
        >
          {cells(seconds)}
        </span>
      </p>
      <p className="h-5 text-sm text-soft tabular-nums">
        {ends ? t("until", { time: ends }) : timer.status === "paused" && t("paused")}
      </p>
      <div
        role="img"
        aria-label={t("sessionsProgress", { done: timer.cycleDone, total: timer.cycleLength })}
        className={`mt-3.5 flex gap-[7px] ${pomodoro ? "" : "invisible"}`}
      >
        {Array.from({ length: timer.cycleLength }, (_, i) => (
          <span key={i} className={`size-[5px] rounded-full ${i < timer.cycleDone ? "bg-ink" : "bg-white/25"}`} />
        ))}
      </div>
    </div>
  );
}

interface BlocksProps {
  blocks: Rule[];
  activeIds: string[];
  title: string;
  onOpenRule?: (rule: Rule) => void;
  onChoose: () => void;
}

function Blocks({ blocks, activeIds, title, onOpenRule, onChoose }: BlocksProps) {
  if (blocks.length === 0) {
    return (
      <p className="text-sm font-normal text-soft">
        {t("nothingBlocked")}{" "}
        <button onClick={onChoose} className="font-medium text-ink underline decoration-white/40 underline-offset-4 hover:decoration-white">
          {t("chooseWhat")}
        </button>
      </p>
    );
  }
  const shown = blocks.length > MAX_SHOWN ? blocks.slice(0, MAX_SHOWN - 1) : blocks;
  return (
    <section className="flex flex-col items-center">
      <h2 className="text-sm text-soft">{title}</h2>
      <ul className="mt-3.5 flex justify-center gap-1">
        {shown.map((rule) => (
          <li key={rule.id}>
            <button
              onClick={() => onOpenRule?.(rule)}
              disabled={!onOpenRule}
              className="flex w-[104px] flex-col items-center rounded-xl px-1 py-1.5 text-center enabled:hover:bg-white/6"
            >
              <ServiceDisc rule={rule} active={activeIds.includes(rule.id)} size={38} />
              <span className="mt-2 w-full truncate text-[13px]">{serviceOf(rule).name}</span>
              <span className="w-full truncate text-xs font-normal text-soft">{describeWhat(rule)}</span>
            </button>
          </li>
        ))}
        {shown.length < blocks.length && (
          <li className="flex w-[72px] flex-col items-center pt-1.5">
            <span className="grid size-[38px] place-items-center rounded-full border border-line text-sm text-soft">
              +{blocks.length - shown.length}
            </span>
            <span className="mt-2 text-[13px] text-soft">{t("more")}</span>
          </li>
        )}
      </ul>
    </section>
  );
}

interface Props {
  control: ReturnType<typeof useTimer>;
  /** What is blocked now, or will be once focus starts. */
  blocks: Rule[];
  activeIds: string[];
  /** Strict mode keeps the session going until it ends. */
  locked: boolean;
  onOpenRule?: (rule: Rule) => void;
  onChoose: () => void;
}

export function TimerScreen({ control, blocks, activeIds, locked, onOpenRule, onChoose }: Props) {
  const { timer, toggle, reset, skip, setMode } = control;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A focused button already reacts to Space by itself.
      if (event.code !== "Space" || event.repeat || event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      void toggle();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  if (!timer) return null;

  const running = timer.status === "running";
  const idle = timer.status === "idle";
  const pomodoro = timer.mode === "pomodoro";
  const focusing = running && (!pomodoro || timer.phase === "focus");
  // During a break, only what is blocked regardless of focus still applies.
  const shown = focusing || !running ? blocks : blocks.filter((rule) => activeIds.includes(rule.id));
  const sideButton =
    "grid size-12 place-items-center rounded-full border border-line text-soft transition-colors enabled:hover:border-white/30 enabled:hover:text-ink disabled:opacity-35";

  return (
    <div className="stage relative isolate flex h-full min-h-[640px] flex-col items-center overflow-hidden">
      <div
        role="group"
        aria-label={t("timerMode")}
        className="absolute top-4 flex rounded-full border border-white/10 bg-black/60 p-[3px] text-sm"
      >
        {MODES.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setMode(id)}
            disabled={!idle}
            aria-pressed={timer.mode === id}
            title={idle ? undefined : t("resetFirst")}
            className={`h-7 rounded-full px-4 transition-colors ${
              timer.mode === id ? "bg-white/18 text-ink" : "text-soft enabled:hover:text-ink disabled:text-ink/40"
            }`}
          >
            {t(label)}
          </button>
        ))}
      </div>

      <Dial progress={dialProgress(timer)}>
        <Clock timer={timer} />
      </Dial>

      <div className="mt-[4.2vh] flex items-center gap-8">
        <button onClick={reset} disabled={idle || locked} aria-label={t("reset")} title={t("reset")} className={sideButton}>
          <Icon name="reset" size={19} />
        </button>
        <button
          onClick={toggle}
          disabled={locked}
          aria-label={t(running ? "pause" : "start")}
          title={t(running ? "pause" : "start")}
          className="grid size-[72px] place-items-center rounded-full bg-ink text-black transition enabled:hover:bg-white enabled:active:scale-95 disabled:opacity-35"
        >
          <Icon name={running ? "pause" : "play"} size={24} />
        </button>
        <button onClick={skip} disabled={!pomodoro || locked} aria-label={t("skip")} title={t("skip")} className={sideButton}>
          <Icon name="skip" size={19} />
        </button>
      </div>

      <div className="mt-[3.4vh] px-4">
        <Blocks
          blocks={shown}
          activeIds={activeIds}
          title={
            t(locked ? "blockedStrict" : running ? "blockedNow" : "blockedWhileFocus")
          }
          onOpenRule={onOpenRule}
          onChoose={onChoose}
        />
      </div>
    </div>
  );
}
