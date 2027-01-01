import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { t, type TextKey } from "./i18n";
import { Logo } from "./Logo";

export type Page = "focus" | "websites" | "apps" | "notifications" | "schedule" | "insights" | "settings";

const GROUPS: { label?: TextKey; items: { page: Page; label: TextKey; icon: IconName }[] }[] = [
  { items: [{ page: "focus", label: "focus", icon: "focus" }] },
  {
    label: "block",
    items: [
      { page: "websites", label: "websites", icon: "globe" },
      { page: "apps", label: "apps", icon: "window" },
      { page: "notifications", label: "notifications", icon: "bell" },
      { page: "schedule", label: "schedule", icon: "schedule" },
    ],
  },
  {
    label: "you",
    items: [
      { page: "insights", label: "insights", icon: "insights" },
      { page: "settings", label: "settings", icon: "settings" },
    ],
  },
];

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
  return (
    <aside className="flex w-[212px] shrink-0 flex-col border-e border-white/7 bg-[#060606] px-3 pb-4">
      <p className="flex h-16 shrink-0 items-center gap-3.5 px-3 font-semibold">
        <Logo className="-mx-0.5 size-5" />
        Kill Distraction
      </p>

      <nav aria-label="Kill Distraction" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
        {GROUPS.map(({ label, items }, index) => (
          <section key={index}>
            {label && <h2 className="px-3 pb-1.5 text-[13px] text-faint">{t(label)}</h2>}
            <ul className="flex flex-col gap-0.5">
              {items.map((item) => (
                <li key={item.page}>
                  <button
                    onClick={() => onOpen(item.page)}
                    aria-current={page === item.page ? "page" : undefined}
                    className={`flex h-[38px] w-full items-center gap-3 rounded-[10px] px-3 transition-colors ${
                      page === item.page ? "bg-white/10 text-ink" : "text-soft hover:bg-white/5 hover:text-ink"
                    }`}
                  >
                    <Icon name={item.icon} size={17} />
                    {t(item.label)}
                    <span className="ms-auto text-[13px] font-normal tabular-nums">{notes[item.page]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>

      <div className="flex flex-col gap-0.5 border-t border-white/8 pt-3 text-[13px] text-soft">
        {strict && (
          <p className="flex h-8 items-center gap-3 px-3 text-ink">
            <Icon name="lock" size={15} />
            {t("strictOn")}
          </p>
        )}
        <button onClick={onConnect} className="flex h-8 items-center gap-3 rounded-[10px] px-3 hover:bg-white/5 hover:text-ink">
          <span className="grid size-[15px] place-items-center">
            <span
              className={`size-2 rounded-full ${browserConnected ? "bg-ink shadow-[0_0_7px_1px_#f3e9dcb0]" : "border border-white/50"}`}
            />
          </span>
          {browserConnected ? t("browserConnected") : t("connectBrowser")}
        </button>
      </div>
    </aside>
  );
}
