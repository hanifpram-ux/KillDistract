import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { errorText, t } from "./i18n";

interface Props {
  connected: boolean;
  onDone: () => void;
}

const STEPS = ["step1", "step2", "step3"] as const;

export function BrowserSetup({ connected, onDone }: Props) {
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openFolder = async () => {
    try {
      await invoke("set_up_browser");
      setOpened(true);
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  };

  return (
    <div className="max-w-[520px] px-10 pt-12">
      <h1 className="text-[27px] font-light">{connected ? t("browserConnected") : t("connectTitle")}</h1>
      <p className="mt-2 font-normal text-soft">
        {connected
          ? t("connectedHint")
          : t("connectHint")}
      </p>
      {!connected && (
        <ol className="mt-8 flex flex-col gap-4">
          {STEPS.map((step, i) => (
            <li key={step} className="flex gap-4">
              <span className="w-4 shrink-0 text-faint tabular-nums">{i + 1}</span>
              <span className="font-normal select-text">{t(step)}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-9 flex gap-3">
        {!connected && (
          <button onClick={openFolder} className="h-9 rounded-full bg-ink px-5 font-semibold text-black hover:bg-white">
            {opened ? t("showFolderAgain") : t("showFolder")}
          </button>
        )}
        <button onClick={onDone} className="h-9 rounded-full border border-line px-5 text-soft hover:border-white/40 hover:text-ink">
          {connected ? t("done") : t("later")}
        </button>
      </div>
      {opened && !connected && <p className="mt-6 font-normal text-soft">{t("waiting")}</p>}
      {error && <p role="alert" className="mt-6">{errorText(error)}</p>}
    </div>
  );
}
