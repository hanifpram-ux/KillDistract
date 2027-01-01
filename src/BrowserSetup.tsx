import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { siBrave, siFirefoxbrowser, siGooglechrome } from "simple-icons";
import { PageTitle } from "./controls";
import { Icon } from "./icons";
import { Logo } from "./Logo";
import { BROWSER_NAMES, type Browser } from "./useBlocking";
import { errorText, t } from "./i18n";

const TABS: { id: Browser | "others"; logo?: string }[] = [
  { id: "chrome", logo: siGooglechrome.path },
  { id: "edge" },
  { id: "brave", logo: siBrave.path },
  { id: "firefox", logo: siFirefoxbrowser.path },
  { id: "others" },
];
const ADDRESS: Record<Browser, string> = {
  chrome: "chrome://extensions",
  edge: "edge://extensions",
  brave: "brave://extensions",
  firefox: "about:debugging#/runtime/this-firefox",
};
const WINDOWS = navigator.userAgent.includes("Windows");

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timeout);
  }, [copied]);
  return (
    <button
      onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}
      className="h-9 shrink-0 rounded-xl bg-ink px-4 text-sm font-semibold text-black hover:bg-white"
    >
      {copied ? t("copied") : label}
    </button>
  );
}

function Step({ n, title, hint, children }: { n: number; title: string; hint: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[28px_1fr] gap-x-4 gap-y-4 border-b border-white/8 py-6 last:border-0 @3xl:grid-cols-[28px_2fr_3fr] @3xl:gap-x-6">
      <span className="text-[22px] leading-7 font-light text-faint tabular-nums">{n}</span>
      <div>
        <h2 className="text-[17px] leading-7">{title}</h2>
        <p className="mt-0.5 text-sm font-normal text-soft">{hint}</p>
      </div>
      <div className="col-start-2 @3xl:col-start-3">{children}</div>
    </li>
  );
}

/** A sketch of the browser's own page, with the part to use picked out. */
function Sketch({ children }: { children: ReactNode }) {
  return (
    <div dir="ltr" aria-hidden="true" className="flex h-[104px] overflow-hidden rounded-xl bg-white/6 text-[13px] text-faint">
      {children}
    </div>
  );
}

const Card = () => <span className="h-10 flex-1 rounded-lg bg-white/7" />;
const DevSwitch = () => (
  <span className="flex items-center gap-2 rounded-full px-3 py-1.5 whitespace-nowrap text-ink ring-2 ring-ink">
    Developer mode
    <span className="flex h-4 w-7 items-center justify-end rounded-full bg-ink px-0.5">
      <span className="size-3 rounded-full bg-black" />
    </span>
  </span>
);

function DevSketch({ side }: { side: boolean }) {
  return side ? (
    <Sketch>
      <div className="flex w-[190px] flex-col justify-between border-e border-white/10 p-3">
        Extensions
        <DevSwitch />
      </div>
      <div className="flex flex-1 items-end gap-2 p-3">
        <Card />
        <Card />
      </div>
    </Sketch>
  ) : (
    <Sketch>
      <div className="flex flex-1 flex-col justify-between p-3">
        <div className="flex items-center justify-between ps-1">
          Extensions
          <DevSwitch />
        </div>
        <div className="flex gap-2">
          <Card />
          <Card />
          <Card />
        </div>
      </div>
    </Sketch>
  );
}

function DragSketch() {
  return (
    <Sketch>
      <div className="flex flex-1 items-center justify-center gap-5">
        <span className="flex flex-col items-center gap-1 text-ink">
          <Icon name="folder" size={34} />
          extension
        </span>
        <Icon name="arrow" size={26} />
        <span className="grid h-[72px] w-[200px] place-items-center rounded-lg border-2 border-dashed border-ink text-ink">
          Extensions
        </span>
      </div>
    </Sketch>
  );
}

function PinSketch() {
  return (
    <Sketch>
      <div className="flex flex-1 flex-col items-end gap-2 p-3">
        <div className="flex w-full items-center gap-3">
          <span className="h-7 flex-1 rounded-full bg-white/7" />
          <span className="grid size-7 place-items-center rounded-full text-ink ring-2 ring-ink">
            <Icon name="puzzle" size={16} />
          </span>
        </div>
        <div className="flex h-10 w-[230px] items-center gap-2.5 rounded-lg bg-white/7 px-3 text-ink">
          <Logo className="size-4" />
          AntDist
          <span className="ms-auto grid size-7 place-items-center rounded-full ring-2 ring-ink">
            <Icon name="pin" size={15} />
          </span>
        </div>
      </div>
    </Sketch>
  );
}

function TemporarySketch() {
  return (
    <Sketch>
      <div className="flex flex-1 flex-col justify-between p-3">
        <div className="flex items-center justify-between ps-1">
          Temporary Extensions
          <span className="rounded-lg px-3 py-1.5 whitespace-nowrap text-ink ring-2 ring-ink">Load Temporary Add-on…</span>
        </div>
        <Card />
      </div>
    </Sketch>
  );
}

export function BrowserSetup({ connected }: { connected: Browser[] }) {
  const [tab, setTab] = useState<Browser | "others">(
    () => TABS.find(({ id }) => id !== "others" && !connected.includes(id))?.id ?? "chrome",
  );
  const [folder, setFolder] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The files must be in place before any step can work.
  useEffect(() => {
    invoke<string>("set_up_browser").then(setFolder, (reason) => setError(String(reason)));
  }, []);

  const showFolder = () => invoke("show_extension").catch((reason) => setError(String(reason)));
  const label = (id: Browser | "others") => (id === "others" ? t("otherBrowsers") : BROWSER_NAMES[id]);

  return (
    <div className="@container px-9 pt-10 pb-12">
      <PageTitle title={t("connectTitle")}>{t("connectHint")}</PageTitle>

      <div role="tablist" aria-label={t("connectTitle")} className="mt-7 grid grid-cols-5 gap-2">
        {TABS.map(({ id, logo }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex h-[76px] flex-col justify-between rounded-2xl p-3 text-start text-sm transition-colors ${
              tab === id ? "bg-ink text-black" : "bg-white/6 hover:bg-white/11"
            }`}
          >
            <span className="flex w-full items-center justify-between">
              {logo ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d={logo} />
                </svg>
              ) : (
                <Icon name={id === "others" ? "more" : "globe"} size={20} />
              )}
              {id !== "others" && connected.includes(id) && <Icon name="check" size={16} />}
            </span>
            {label(id)}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-6 rounded-xl border border-white/40 px-4 py-2.5 text-sm">
          {errorText(error)}
        </p>
      )}

      {tab === "others" ? (
        <div className="mt-8 flex flex-col gap-2 font-normal text-soft">
          <p>{t("guideOthersLike")}</p>
          <p>{t("guideOthersNot")}</p>
        </div>
      ) : (
        <>
          <ol className="mt-3">
            <Step n={1} title={t("guideOpen", { name: BROWSER_NAMES[tab] })} hint={t("guideOpenHint")}>
              <div className="flex items-center gap-2">
                <code dir="ltr" className="flex h-9 min-w-0 flex-1 items-center truncate rounded-xl bg-white/6 px-4 font-sans text-sm select-text">
                  {ADDRESS[tab]}
                </code>
                <CopyButton key={tab} text={ADDRESS[tab]} label={t("copy")} />
              </div>
            </Step>
            {tab === "firefox" ? (
              <>
                <Step n={2} title={t("guideTemp")} hint={t("guideTempHint")}>
                  <TemporarySketch />
                </Step>
                <Step n={3} title={t("guideFile")} hint={t(WINDOWS ? "guideFileWindows" : "guideFileMac")}>
                  {folder && <CopyButton text={`${folder}${WINDOWS ? "\\" : "/"}manifest.json`} label={t("copyLocation")} />}
                </Step>
              </>
            ) : (
              <>
                <Step n={2} title={t("guideDev")} hint={t(tab === "edge" ? "guideDevSide" : "guideDevTop")}>
                  <DevSketch side={tab === "edge"} />
                </Step>
                <Step n={3} title={t("guideDrag")} hint={t("guideDragHint")}>
                  <DragSketch />
                  <button
                    onClick={showFolder}
                    disabled={!folder}
                    className="mt-3 h-9 rounded-xl bg-ink px-4 text-sm font-semibold text-black enabled:hover:bg-white disabled:opacity-35"
                  >
                    {t("showFolder")}
                  </button>
                </Step>
              </>
            )}
            <Step n={4} title={t("guidePin")} hint={t(tab === "firefox" ? "guidePinFirefox" : "guidePinHint")}>
              {tab !== "firefox" && <PinSketch />}
            </Step>
          </ol>

          <div role="status" className="flex items-start gap-4 rounded-2xl bg-white/6 p-5">
            <span className="grid size-7 shrink-0 place-items-center">
              {connected.includes(tab) ? (
                <span className="grid size-7 place-items-center rounded-full bg-ink text-black">
                  <Icon name="check" size={16} />
                </span>
              ) : (
                <span className="size-2.5 animate-pulse rounded-full border border-white/60" />
              )}
            </span>
            <div>
              <p className="leading-7">
                {t(connected.includes(tab) ? "browserConnected" : "waiting", { name: BROWSER_NAMES[tab] })}
              </p>
              <p className="text-sm font-normal text-soft">{t(connected.includes(tab) ? "connectedHint" : "waitingHint")}</p>
            </div>
          </div>
          {tab === "firefox" && <p className="mt-4 text-sm font-normal text-soft">{t("guideFirefoxNote")}</p>}
        </>
      )}
    </div>
  );
}
