import { useEffect } from "react";
import { describeWhat } from "./describe";
import { Horizon } from "./Horizon";
import { Icon, type IconName } from "./icons";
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
      <p className="text-soft">{t(pomodoro ? timer.phase : "stopwatch")}</p>
      <p
        dir="ltr"
        role="timer"
        aria-label={clockText(timer)}
        className="relative my-[0.04em] text-[clamp(104px,21vh,230px)] leading-none font-thin"
      >
        <span className="block whitespace-nowrap">{cells(main)}</span>
        <span className="absolute bottom-[0.55em] left-full text-[0.22em] font-light whitespace-nowrap text-soft">
          {cells(seconds)}
        </span>
      </p>
      <div className="flex h-5 items-center gap-4 text-sm text-soft tabular-nums">
        {(ends || timer.status === "paused") && <span>{ends ? t("until", { time: ends }) : t("paused")}</span>}
        {pomodoro && (
          <span
            role="img"
            aria-label={t("sessionsProgress", { done: timer.cycleDone, total: timer.cycleLength })}
            className="flex gap-1"
          >
            {Array.from({ length: timer.cycleLength }, (_, i) => (
              <span key={i} className={`h-[3px] w-5 rounded-full ${i < timer.cycleDone ? "bg-ink" : "bg-white/20"}`} />
            ))}
          </span>
        )}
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
      <p className="pb-3 text-center text-sm font-normal text-soft">
        {t("nothingBlocked")}{" "}
        <button onClick={onChoose} className="font-medium text-ink underline decoration-white/40 underline-offset-4 hover:decoration-white">
          {t("chooseWhat")}
        </button>
      </p>
    );
  }
  const shown = blocks.length > MAX_SHOWN ? blocks.slice(0, MAX_SHOWN - 1) : blocks;
  const cell = "flex h-[52px] w-full items-center gap-3 rounded-xl px-2.5 text-start";
  return (
    <section>
      <h2 className="px-2.5 text-sm text-soft">{title}</h2>
      <ul className="mt-2 grid grid-cols-3 gap-x-2">
        {shown.map((rule) => (
          <li key={rule.id} className="min-w-0">
            <button
              onClick={() => onOpenRule?.(rule)}
              disabled={!onOpenRule}
              className={`${cell} transition-colors enabled:hover:bg-white/6`}
            >
              <ServiceDisc rule={rule} active={activeIds.includes(rule.id)} size={34} />
              <span className="min-w-0">
                <span className="block truncate text-sm">{serviceOf(rule).name}</span>
                <span className="block truncate text-[13px] font-normal text-soft">{describeWhat(rule)}</span>
              </span>
            </button>
          </li>
        ))}
        {shown.length < blocks.length && (
          <li className={`${cell} text-sm text-soft`}>
            +{blocks.length - shown.length} {t("more")}
          </li>
        )}
      </ul>
    </section>
  );
}

function Action(props: { icon: IconName; label: string; disabled: boolean; primary?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={props.onClick}
      disabled={props.disabled}
      className={`flex h-11 items-center gap-2.5 rounded-xl px-5 transition disabled:opacity-35 ${
        props.primary
          ? "min-w-[148px] justify-center bg-ink font-semibold text-black enabled:hover:bg-white enabled:active:scale-[0.98]"
          : "text-soft enabled:hover:bg-white/7 enabled:hover:text-ink"
      }`}
    >
      <Icon name={props.icon} size={16} />
      {props.label}
    </button>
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

  return (
    <div className="flex h-full min-h-[640px] flex-col overflow-hidden">
      <div role="group" aria-label={t("timerMode")} className="flex h-[72px] shrink-0 items-center gap-6 px-8">
        {MODES.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setMode(id)}
            disabled={!idle}
            aria-pressed={timer.mode === id}
            title={idle ? undefined : t("resetFirst")}
            className={`text-[23px] font-light transition-colors ${
              timer.mode === id ? "text-ink" : "text-faint enabled:hover:text-soft disabled:text-white/25"
            }`}
          >
            {t(label)}
          </button>
        ))}
      </div>

      <div className="my-auto flex flex-col items-center">
        <div className="w-full max-w-[140vh]">
          <Horizon progress={dialProgress(timer)} />
        </div>
        <div className="relative -mt-[min(21%,29vh)]">
          <Clock timer={timer} />
        </div>
        <div className="mt-[3.2vh] flex items-center gap-1.5">
          <Action icon="reset" label={t("reset")} disabled={idle || locked} onClick={reset} />
          <Action
            primary
            icon={running ? "pause" : "play"}
            label={t(running ? "pause" : "start")}
            disabled={locked}
            onClick={toggle}
          />
          <Action icon="skip" label={t("skip")} disabled={!pomodoro || locked} onClick={skip} />
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1100px] shrink-0 px-5.5 pt-3 pb-5">
        <Blocks
          blocks={shown}
          activeIds={activeIds}
          title={t(locked ? "blockedStrict" : running ? "blockedNow" : "blockedWhileFocus")}
          onOpenRule={onOpenRule}
          onChoose={onChoose}
        />
      </div>
    </div>
  );
}
