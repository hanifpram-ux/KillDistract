import { useCallback, useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AdsScreen } from "./AdsScreen";
import { BrowserSetup } from "./BrowserSetup";
import { Icon } from "./icons";
import { InsightsScreen } from "./InsightsScreen";
import { NotificationsScreen } from "./NotificationsScreen";
import { RulesScreen } from "./RulesScreen";
import { ScheduleScreen } from "./ScheduleScreen";
import { SettingsScreen } from "./SettingsScreen";
import { Sidebar, type Page } from "./Sidebar";
import { TimerScreen } from "./TimerScreen";
import { coverage, hasDesktopApp, isDesktopApp, useBlocking, type Rule } from "./useBlocking";
import { clockText, dialProgress, useTimer } from "./useTimer";
import { setLanguage, t } from "./i18n";

export default function App() {
  const control = useTimer();
  const blocking = useBlocking();
  setLanguage(blocking.language);
  const [page, setPage] = useState<Page | "browser">("websites");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [immersed, setImmersed] = useState(false);

  const changeImmersion = useCallback((on: boolean) => {
    setImmersed(on);
    void getCurrentWindow().setFullscreen(on);
  }, []);

  useEffect(() => {
    if (!immersed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") changeImmersion(false);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [immersed, changeImmersion]);

  const open = (next: Page | "browser") => {
    blocking.clearError();
    setPage(next);
  };

  const { timer } = control;
  const { status, settings } = blocking;
  const rules = blocking.rules ?? [];
  const active = rules.filter((rule) => status.activeIds.includes(rule.id));
  /** In force now, or as soon as a focus session starts. */
  const focusBlocks = rules.filter(
    (rule) => status.activeIds.includes(rule.id) || (rule.when === "focus" && coverage(rule) > 0),
  );
  const openRule = (rule: Rule) => {
    setSelectedId(rule.id);
    open(isDesktopApp(rule) ? "apps" : "websites");
  };

  return (
    <div className="flex h-screen">
      {!immersed && (
        <Sidebar
          page={page as Page}
          onOpen={open}
          progress={timer && timer.status !== "idle" ? dialProgress(timer) : undefined}
          notes={{
            focus: timer && timer.status !== "idle" && clockText(timer),
            websites: active.filter((rule) => !isDesktopApp(rule)).length || null,
            ads: settings?.adblock.lists.length || null,
            apps: active.filter((rule) => hasDesktopApp(rule) && rule.closeApp).length || null,
          }}
          strict={settings?.strict ?? false}
          browsers={status.browsers}
          onConnect={() => open("browser")}
        />
      )}
      <main className="relative min-w-0 flex-1 overflow-y-auto">
        {page === "focus" && (
          <>
            <TimerScreen
              control={control}
              blocks={focusBlocks}
              activeIds={status.activeIds}
              locked={status.focusLocked}
              onOpenRule={immersed ? undefined : openRule}
              onChoose={() => open("websites")}
            />
            <button
              onClick={() => changeImmersion(!immersed)}
              aria-label={t(immersed ? "exit" : "immersion")}
              title={t(immersed ? "exit" : "immersion")}
              className="absolute top-4.5 end-6 grid size-9 place-items-center rounded-xl text-soft transition-colors hover:bg-white/7 hover:text-ink"
            >
              <Icon name={immersed ? "collapse" : "expand"} size={16} />
            </button>
          </>
        )}
        {(page === "websites" || page === "apps") && (
          <RulesScreen
            key={page}
            kind={page}
            blocking={blocking}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onConnect={() => open("browser")}
          />
        )}
        {page === "ads" && <AdsScreen blocking={blocking} onConnect={() => open("browser")} />}
        {page === "notifications" && <NotificationsScreen blocking={blocking} />}
        {page === "schedule" && (
          <ScheduleScreen blocking={blocking} onOpen={openRule} />
        )}
        {page === "insights" && <InsightsScreen blocking={blocking} />}
        {page === "settings" && <SettingsScreen blocking={blocking} />}
        {page === "browser" && (
          <BrowserSetup connected={status.browsers} />
        )}
      </main>
    </div>
  );
}
