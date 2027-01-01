import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Alert, Choice, PageTitle, Row, Stepper, Switch } from "./controls";
import type { Settings, useBlocking } from "./useBlocking";
import { errorText, LANGUAGES, t } from "./i18n";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-9 break-inside-avoid">
      <h2 className="mb-1 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const quiet = "h-8 rounded-full border border-line px-4 text-sm text-soft hover:border-white/40 hover:text-ink";

function StrictRow({ settings, onChange }: { settings: Settings; onChange: (strict: boolean) => void }) {
  const [now, setNow] = useState(Date.now);
  const ends = settings.strictEndsAt;
  useEffect(() => {
    if (!ends) return;
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [ends]);

  const left = ends ? Math.max(Math.ceil((ends - now) / 1000), 0) : 0;
  const countdown = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <Row
      label={t("strict")}
      hint={t("strictHint")}
    >
      {ends ? (
        <div className="flex items-center gap-4">
          <span className="text-sm tabular-nums">{t("offIn", { time: countdown })}</span>
          <button onClick={() => onChange(true)} className={quiet}>
            {t("keepOn")}
          </button>
        </div>
      ) : (
        <Switch label={t("strict")} checked={settings.strict} onChange={onChange} />
      )}
    </Row>
  );
}

export function SettingsScreen({ blocking }: { blocking: ReturnType<typeof useBlocking> }) {
  const { settings, error } = blocking;
  const [atLogin, setAtLogin] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void invoke<boolean>("opens_at_login").then(setAtLogin);
  }, []);

  if (!settings) return null;
  const change = (next: Partial<Settings>) => blocking.saveSettings({ ...settings, ...next });
  const changeFocus = (next: Partial<Settings["focus"]>) => change({ focus: { ...settings.focus, ...next } });
  const changeLogin = async (on: boolean) => {
    try {
      await invoke("set_opens_at_login", { on });
      setLoginError(null);
    } catch (reason) {
      setLoginError(String(reason));
    }
    setAtLogin(await invoke<boolean>("opens_at_login"));
  };
  const minutes = (key: "focus" | "shortBreak" | "longBreak", label: string) => (
    <Row label={label}>
      <Stepper
        label={label}
        value={settings.focus[key]}
        step={5}
        max={180}
        format={(m) => t("minutes", { m })}
        onChange={(value) => changeFocus({ [key]: value })}
      />
    </Row>
  );

  return (
    <div className="@container px-9 pt-10 pb-12">
      <PageTitle title={t("settings")} />
      <div className="mt-5 empty:hidden">{(error || loginError) && <Alert>{errorText((error ?? loginError)!)}</Alert>}</div>

      <div className="mt-8 gap-x-14 @6xl:columns-2">
        <Group title={t("language")}>
          <div role="radiogroup" aria-label={t("language")} className="flex flex-wrap gap-2 pt-2">
            {[["system", t("systemLanguage")], ...LANGUAGES].map(([code, name]) => (
              <button
                key={code}
                lang={code === "system" ? undefined : code}
                role="radio"
                aria-checked={settings.language === code}
                onClick={() => change({ language: code })}
                className={`h-9 rounded-full border px-4 text-sm transition-colors ${
                  settings.language === code ? "border-ink bg-ink text-black" : "border-line text-soft hover:border-white/40 hover:text-ink"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        </Group>

        <Group title={t("stayingHonest")}>
          <StrictRow settings={settings} onChange={(strict) => change({ strict })} />
        </Group>

        <Group title={t("corner")}>
          <Row label={t("openAtLogin")} hint={t("openAtLoginHint")}>
            <Switch label={t("openAtLogin")} checked={atLogin} onChange={changeLogin} />
          </Row>
          <Row label={t("widget")} hint={t("widgetHint")}>
            <Choice
              label={t("widget")}
              value={settings.widget}
              options={[
                { value: "off", label: t("widgetOff") },
                { value: "focus", label: t("widgetFocus") },
                { value: "always", label: t("widgetAlways") },
              ]}
              onChange={(widget) => change({ widget })}
            />
          </Row>
          <Row
            label={t("trayIcon")}
            hint={t(navigator.userAgent.includes("Windows") ? "trayIconWindows" : "trayIconMac")}
          >
            {null}
          </Row>
        </Group>

        <Group title={t("focusSessions")}>
          {minutes("focus", t("focus"))}
          {minutes("shortBreak", t("shortBreak"))}
          {minutes("longBreak", t("longBreak"))}
          <Row label={t("sessionsBefore")}>
            <Stepper
              label={t("sessionsBefore")}
              value={settings.focus.sessions}
              step={1}
              max={12}
              onChange={(sessions) => changeFocus({ sessions })}
            />
          </Row>
          <Row label={t("autoStart")} hint={t("autoStartHint")}>
            <Switch
              label={t("autoStart")}
              checked={settings.focus.autoStart}
              onChange={(autoStart) => changeFocus({ autoStart })}
            />
          </Row>
          <Row label={t("sound")}>
            <div className="flex items-center gap-4">
              <button onClick={() => invoke("play_sound")} className={quiet}>
                {t("listen")}
              </button>
              <Switch label={t("sound")} checked={settings.sound} onChange={(sound) => change({ sound })} />
            </div>
          </Row>
        </Group>

        <Group title={t("blockedPage")}>
          <label className="block pt-2">
            <span className="text-sm font-normal text-soft">
              {t("noteHint")}
            </span>
            <input
              value={message ?? settings.message}
              placeholder={t("notePlaceholder")}
              maxLength={120}
              onChange={(event) => setMessage(event.target.value)}
              onBlur={() => {
                if (message !== null && message.trim() !== settings.message) void change({ message });
                setMessage(null);
              }}
              onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
              className="mt-2.5 h-10 w-full rounded-xl border border-line bg-black px-4 select-text placeholder:text-faint focus:border-white/60 focus:outline-none"
            />
          </label>
        </Group>
      </div>
    </div>
  );
}
