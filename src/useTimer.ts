import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type Mode = "pomodoro" | "stopwatch";

/** Mirrors `Snapshot` in src-tauri/src/timer.rs. */
export interface TimerState {
  rev: number;
  mode: Mode;
  phase: "focus" | "shortBreak" | "longBreak";
  status: "idle" | "running" | "paused";
  elapsedMs: number;
  totalMs: number | null;
  cycleDone: number;
  cycleLength: number;
}

export function useTimer() {
  const [timer, setTimer] = useState<TimerState | null>(null);

  // Events and command replies can arrive out of order; the newest one wins.
  const accept = useCallback(
    (next: TimerState) => setTimer((current) => (current && next.rev <= current.rev ? current : next)),
    [],
  );

  const send = useCallback(
    async (command: string, args?: Record<string, unknown>) =>
      accept(await invoke<TimerState>(command, args)),
    [accept],
  );

  useEffect(() => {
    const unlisten = listen<TimerState>("timer", (event) => accept(event.payload));
    void send("get_timer");
    return () => void unlisten.then((stop) => stop());
  }, [accept, send]);

  return {
    timer,
    toggle: () => send("toggle_timer"),
    reset: () => send("reset_timer"),
    skip: () => send("skip_phase"),
    setMode: (mode: Mode) => send("set_mode", { mode }),
  };
}

/** How far round the dial the hand is: the phase, or the minute for a stopwatch. */
export function dialProgress({ elapsedMs, totalMs }: TimerState): number {
  return totalMs === null ? (elapsedMs % 60_000) / 60_000 : Math.min(elapsedMs / totalMs, 1);
}

function shownSeconds(timer: TimerState): number {
  return timer.totalMs === null
    ? Math.floor(timer.elapsedMs / 1000)
    : Math.ceil((timer.totalMs - timer.elapsedMs) / 1000);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The time split for display: "18" and "42", or "1:06" and "40" past an hour. */
export function clockParts(timer: TimerState): { main: string; seconds: string } {
  const total = shownSeconds(timer);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  return { main: hours > 0 ? `${hours}:${pad(minutes)}` : pad(minutes), seconds: pad(total % 60) };
}

export function clockText(timer: TimerState): string {
  const { main, seconds } = clockParts(timer);
  return `${main}:${seconds}`;
}

/** When the running phase will end, as wall-clock time. */
export function endTime(timer: TimerState): string | null {
  if (timer.status !== "running" || timer.totalMs === null) return null;
  const end = new Date(Date.now() + shownSeconds(timer) * 1000);
  return `${pad(end.getHours())}:${pad(end.getMinutes())}`;
}
