import { invoke } from "@tauri-apps/api/core";
import { Choice, PageTitle, Row, Switch } from "./controls";
import { ServiceDisc } from "./ServiceDisc";
import { isDesktopApp, serviceOf, type Rule, type useBlocking } from "./useBlocking";
import { t, type TextKey } from "./i18n";

const OPTIONS: { value: Rule["notifications"]; label: TextKey }[] = [
  { value: "allow", label: "allow" },
  { value: "whileBlocked", label: "offWhileBlocked" },
  { value: "never", label: "alwaysOff" },
];

export function NotificationsScreen({ blocking }: { blocking: ReturnType<typeof useBlocking> }) {
  const { rules, settings, status } = blocking;
  if (!rules || !settings) return null;

  return (
    <div className="@container px-9 pt-10 pb-10">
      <PageTitle title={t("notifications")}>
        {t("notificationsHint")}
      </PageTitle>

      <div className="mt-7">
        <Row label={t("quietFocus")} hint={t("quietFocusHint")}>
          <Switch
            label={t("quietFocus")}
            checked={settings.quietFocus}
            onChange={(quietFocus) => blocking.saveSettings({ ...settings, quietFocus })}
          />
        </Row>
        <Row label={t("desktopApps")} hint={t("desktopAppsHint")}>
          <button
            onClick={() => invoke("open_notification_settings")}
            className="h-8 rounded-full border border-line px-4 text-sm text-soft hover:border-white/40 hover:text-ink"
          >
            {t("openSystem")}
          </button>
        </Row>
      </div>

      <h2 className="mt-8 mb-2 font-semibold">{t("byWebsite")}</h2>
      <div className="grid gap-x-14 @6xl:grid-cols-2">
        {rules
          .filter((rule) => !isDesktopApp(rule))
          .map((rule) => (
            <Row
              key={rule.id}
              label={
                <span className="flex items-center gap-4">
                  <ServiceDisc rule={rule} active={status.activeIds.includes(rule.id)} size={32} />
                  <span className="truncate">{serviceOf(rule).name}</span>
                </span>
              }
            >
              <Choice
                label={t("notificationsFrom", { name: serviceOf(rule).name })}
                value={rule.notifications}
                options={OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
                onChange={(notifications) => blocking.save({ ...rule, notifications })}
              />
            </Row>
          ))}
      </div>
    </div>
  );
}
