import type { ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Icon, type IconName } from "./icons";
import { t, type TextKey } from "./i18n";
import { Limb } from "./Limb";
import { Logo } from "./Logo";
import { BROWSER_NAMES, type Browser } from "./useBlocking";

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
  /** How far the focus timer is, while one is under way. */
  progress?: number;
  /** Short live facts beside an entry, such as the time left. */
  notes: Partial<Record<Page, ReactNode>>;
  strict: boolean;
  browsers: Browser[];
  onConnect: () => void;
}

export function Sidebar({ page, onOpen, progress, notes, strict, browsers, onConnect }: Props) {
  // The page in front has a bright sky; its name stands on the dark disc below.
  const tile = (own: Page) =>
    `group relative flex h-[92px] w-full flex-col justify-between overflow-hidden rounded-2xl p-2.5 text-start transition-colors after:pointer-events-none after:absolute after:inset-0 after:rounded-2xl after:ring-inset ${
      page === own ? "bg-ink text-black after:ring-[1.5px] after:ring-ink" : "bg-white/7 text-ink hover:bg-white/12"
    }`;
  const name = (own: Page) => `relative w-full truncate text-[13px] ${page === own ? "text-ink" : ""}`;
  const current = (own: Page) => (page === own ? ("page" as const) : undefined);

  return (
    <aside className="flex w-[256px] shrink-0 flex-col overflow-y-auto p-3">
      <p className="flex h-12 shrink-0 items-center gap-2.5 px-2 text-[17px] font-semibold">
        <Logo className="size-5" />
        AntDist
      </p>

      <nav aria-label="AntDist" className="mt-1 flex flex-col gap-2">
        <button onClick={() => onOpen("focus")} aria-current={current("focus")} className={tile("focus")}>
          <Limb width={232} height={92} radius={640} lit={page === "focus"} progress={progress} />
          <span className="relative flex w-full items-center justify-between">
            <Icon name="focus" size={20} />
            <span className="text-[22px] leading-none font-light tabular-nums">{notes.focus}</span>
          </span>
          <span className={name("focus")}>{t("focus")}</span>
        </button>

        <ul aria-label={t("block")} className="grid grid-cols-2 gap-2">
          {KINDS.map(({ page: own, icon }) => (
            <li key={own}>
              <button
                onClick={() => onOpen(own)}
                aria-current={current(own)}
                className={tile(own)}
              >
                <Limb width={112} height={92} radius={150} lit={page === own} />
                <span className="relative flex w-full items-center justify-between">
                  <Icon name={icon} size={20} />
                  <span className="text-[22px] leading-none font-light tabular-nums">{notes[own]}</span>
                </span>
                <span className={name(own)}>{t(own)}</span>
              </button>
            </li>
          ))}
        </ul>

        <ul className="mt-2 flex flex-col gap-0.5">
          {PAGES.map(({ page: own, icon }) => (
            <li key={own}>
              <button
                onClick={() => onOpen(own)}
                aria-current={current(own)}
                className={`flex h-10 w-full items-center gap-3 rounded-xl px-4 transition-colors ${
                  page === own ? "bg-ink text-black" : "text-soft hover:bg-white/7 hover:text-ink"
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
            <span className={`size-2 rounded-full ${browsers.length > 0 ? "bg-ink" : "border border-white/50"}`} />
          </span>
          <span className="truncate">
            {browsers.length > 0
              ? t("browserConnected", { name: browsers.map((id) => BROWSER_NAMES[id]).join(", ") })
              : t("connectBrowser")}
          </span>
        </button>
        <div className="mt-2 border-t border-white/8 px-4 pt-2.5 text-xs text-faint">
          <p>{t("madeBy", { name: "Hanif Pramono" })}</p>
          <p className="mt-0.5 flex gap-3">
            <button onClick={() => invoke("open_maker_page", { page: "website" })} className="hover:text-ink">
              hanifprm.my.id
            </button>
            <button onClick={() => invoke("open_maker_page", { page: "github" })} className="hover:text-ink">
              GitHub
            </button>
          </p>
        </div>
      </div>
    </aside>
  );
}
