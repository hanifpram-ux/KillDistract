import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { t, type TextKey } from "./i18n";
import { Logo } from "./Logo";

export type Page = "focus" | "websites" | "apps" | "ads" | "notifications" | "schedule" | "insights" | "settings";

/** What can be blocked, one tile each. */
const KINDS = [
  { page: "websites", icon: "globe" },
  { page: "apps", icon: "window" },
  { page: "ads", icon: "ads" },
  { page: "notifications", icon: "bell" },
] as const satisfies { page: Page & TextKey; icon: IconName }[];

const PAGES = [
  { page: "schedule", icon: "schedule" },
  { page: "insights", icon: "insights" },
  { page: "settings", icon: "settings" },
] as const satisfies { page: Page & TextKey; icon: IconName }[];

interface Props {
  page: Page;
  onOpen: (page: Page) => void;
  /** Short live facts beside an entry, such as the time left. */
  notes: Partial<Record<Page, ReactNode>>;
  strict: boolean;
  browserConnected: boolean;
  onConnect: () => void;
}

export function Sidebar({ page, onOpen, notes, strict, browserConnected, onConnect }: Props) {
  const look = (own: Page) =>
    page === own ? "bg-ink text-black" : "bg-white/6 text-ink hover:bg-white/11";
  const current = (own: Page) => (page === own ? ("page" as const) : undefined);

  return (
    <aside className="flex w-[256px] shrink-0 flex-col overflow-y-auto p-3">
      <p className="flex h-12 shrink-0 items-center gap-2.5 px-2 text-[17px] font-semibold">
        <Logo className="size-5" />
        AntDist
      </p>

      <nav aria-label="AntDist" className="mt-1 flex flex-col gap-2">
        <button
          onClick={() => onOpen("focus")}
          aria-current={current("focus")}
          className={`flex h-[60px] items-center gap-3 rounded-2xl px-4 transition-colors ${look("focus")}`}
        >
          <Icon name="focus" size={20} />
          {t("focus")}
          <span className="ms-auto text-[22px] font-light tabular-nums">{notes.focus}</span>
        </button>

        <ul aria-label={t("block")} className="grid grid-cols-2 gap-2">
          {KINDS.map(({ page: own, icon }) => (
            <li key={own}>
              <button
                onClick={() => onOpen(own)}
                aria-current={current(own)}
                className={`flex h-[84px] w-full flex-col justify-between rounded-2xl p-2.5 text-start transition-colors ${look(own)}`}
              >
                <span className="flex w-full items-center justify-between">
                  <Icon name={icon} size={20} />
                  <span className="text-[22px] leading-none font-light tabular-nums">{notes[own]}</span>
                </span>
                <span className="w-full truncate text-[13px]">{t(own)}</span>
              </button>
            </li>
          ))}
        </ul>

        <ul className="mt-2 flex flex-col">
          {PAGES.map(({ page: own, icon }) => (
            <li key={own}>
              <button
                onClick={() => onOpen(own)}
                aria-current={current(own)}
                className={`flex h-10 w-full items-center gap-3 rounded-xl px-4 transition-colors ${
                  page === own ? "bg-ink text-black" : "text-soft hover:text-ink"
                }`}
              >
                <Icon name={icon} size={17} />
                {t(own)}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-auto flex flex-col pt-3 text-[13px] text-soft">
        {strict && (
          <p className="flex h-8 items-center gap-3 px-4 text-ink">
            <Icon name="lock" size={15} />
            {t("strictOn")}
          </p>
        )}
        <button onClick={onConnect} className="flex h-8 items-center gap-3 rounded-xl px-4 hover:text-ink">
          <span className="grid size-[15px] place-items-center">
            <span className={`size-2 rounded-full ${browserConnected ? "bg-ink" : "border border-white/50"}`} />
          </span>
          {browserConnected ? t("browserConnected") : t("connectBrowser")}
        </button>
      </div>
    </aside>
  );
}
