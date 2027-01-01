import { invoke } from "@tauri-apps/api/core";
import { Horizon } from "./Horizon";
import { Icon } from "./icons";
import { setLanguage, t } from "./i18n";
import { useBlocking } from "./useBlocking";
import { clockText, dialProgress, useTimer } from "./useTimer";

/** The small window that floats above the others. */
export function Widget() {
  const { timer, toggle } = useTimer();
  const { language, settings, status, saveSettings } = useBlocking();
  setLanguage(language);
  if (!timer || !settings) return null;

  const running = timer.status === "running";
  const small = "grid size-8 place-items-center rounded-lg text-soft transition-colors hover:bg-white/10 hover:text-ink";

  return (
    <div
      data-tauri-drag-region
      className="relative h-screen overflow-hidden rounded-[18px] border border-white/14 bg-[#0a0a0a] [&_*]:pointer-events-none [&_button]:pointer-events-auto"
    >
      <div className="absolute inset-x-3 top-4">
        <Horizon progress={dialProgress(timer)} />
      </div>
      <p
        dir="ltr"
        role="timer"
        className={`absolute inset-x-0 top-[46px] text-center leading-none font-thin tabular-nums ${
          clockText(timer).length > 5 ? "text-[40px]" : "text-[52px]"
        }`}
      >
        {clockText(timer)}
      </p>
      <div className="absolute inset-x-2.5 bottom-2 flex items-center gap-1">
        <button
          onClick={toggle}
          disabled={status.focusLocked}
          aria-label={t(running ? "pause" : "start")}
          title={t(running ? "pause" : "start")}
          className="grid size-8 place-items-center rounded-lg bg-ink text-black enabled:hover:bg-white disabled:opacity-35"
        >
          <Icon name={running ? "pause" : "play"} size={14} />
        </button>
        <p className="min-w-0 flex-1 truncate px-2 text-[13px] text-soft">
          {status.activeIds.length > 0
            ? t("blockedCount", { n: status.activeIds.length })
            : t(timer.mode === "pomodoro" ? timer.phase : "stopwatch")}
        </p>
        <button onClick={() => invoke("show_main")} aria-label={t("openApp")} title={t("openApp")} className={small}>
          <Icon name="expand" size={14} />
        </button>
        <button
          onClick={() => saveSettings({ ...settings, widget: "off" })}
          aria-label={t("hideWidget")}
          title={t("hideWidget")}
          className={small}
        >
          <Icon name="close" size={14} />
        </button>
      </div>
    </div>
  );
}
