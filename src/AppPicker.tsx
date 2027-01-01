import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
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
    <div className="flex h-full max-w-[520px] flex-col px-10 pt-12">
      <div className="flex items-baseline justify-between">
        <h1 className="text-[27px] font-light">{t("blockApp")}</h1>
        <button onClick={onCancel} className="text-sm text-soft hover:text-ink">
          {t("cancel")}
        </button>
      </div>
      <p className="mt-2 font-normal text-soft">
        {t("blockAppHint")}
      </p>
      <input
        autoFocus
        aria-label={t("searchApps")}
        placeholder={t("searchApps")}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="mt-6 h-10 shrink-0 rounded-full border border-line bg-black px-4 select-text placeholder:text-faint focus:border-white/60 focus:outline-none"
      />
      <ul className="-mx-3 mt-3 min-h-0 flex-1 overflow-y-auto pb-6">
        {found?.map((app) => (
          <li key={app.id}>
            <button
              onClick={() => onPick(app)}
              className="w-full rounded-[9px] px-3 py-2 text-start text-soft transition-colors hover:bg-white/6 hover:text-ink"
            >
              {app.name}
            </button>
          </li>
        ))}
        {!found && <li className="px-3 py-2 font-normal text-faint">{t("lookingApps")}</li>}
        {found?.length === 0 && <li className="px-3 py-2 font-normal text-faint">{t("noApp")}</li>}
      </ul>
    </div>
  );
}
