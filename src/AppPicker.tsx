import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PageTitle } from "./controls";
import type { DesktopApp } from "./useBlocking";
import { t } from "./i18n";

interface Props {
  onPick: (app: DesktopApp) => void;
  onCancel: () => void;
}

export function AppPicker({ onPick, onCancel }: Props) {
  const [apps, setApps] = useState<DesktopApp[] | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    void invoke<DesktopApp[]>("installed_apps").then(setApps);
  }, []);

  const found = apps?.filter((app) => app.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="px-9 pb-10">
      <div className="sticky top-0 z-10 bg-black pt-10 pb-4">
        <div className="flex items-start justify-between gap-6">
          <PageTitle title={t("blockApp")}>{t("blockAppHint")}</PageTitle>
          <button onClick={onCancel} className="mt-1 h-9 shrink-0 rounded-xl bg-white/8 px-4 text-sm hover:bg-white/14">
            {t("cancel")}
          </button>
        </div>
        <input
          autoFocus
          aria-label={t("searchApps")}
          placeholder={t("searchApps")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="mt-6 h-11 w-full rounded-xl border border-line bg-black px-4 select-text placeholder:text-faint focus:border-white/60 focus:outline-none"
        />
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2">
        {found?.map((app) => (
          <li key={app.id}>
            <button
              onClick={() => onPick(app)}
              title={app.name}
              className="group flex h-14 w-full items-center gap-3 rounded-2xl bg-white/5 px-3 text-start transition-colors hover:bg-white/11"
            >
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full border border-white/25 bg-black text-sm transition-colors group-hover:border-ink"
              >
                {[...app.name][0]?.toUpperCase()}
              </span>
              <span className="truncate">{app.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {!found && <p className="font-normal text-faint">{t("lookingApps")}</p>}
      {found?.length === 0 && <p className="font-normal text-faint">{t("noApp")}</p>}
    </div>
  );
}
