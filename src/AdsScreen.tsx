import { useState, type FormEvent } from "react";
import { Alert, PageTitle, SwitchTile } from "./controls";
import { Icon } from "./icons";
import type { useBlocking } from "./useBlocking";
import { errorText, t } from "./i18n";

const LISTS = ["ads", "trackers", "popups", "cookies", "social"] as const;
const RECOMMENDED = ["ads", "trackers", "popups"];
/** Each in its own words, like the language names in Settings. */
const BY_LANGUAGE = [
  ["id", "Bahasa Indonesia"],
  ["zh", "中文"],
  ["ar", "العربية"],
  ["espt", "Español, Português"],
] as const;

interface Props {
  blocking: ReturnType<typeof useBlocking>;
  onConnect: () => void;
}

export function AdsScreen({ blocking, onConnect }: Props) {
  const [address, setAddress] = useState("");
  const { settings, status, error } = blocking;
  if (!settings) return null;

  const { lists, allowed } = settings.adblock;
  const save = (change: Partial<typeof settings.adblock>) =>
    blocking.saveSettings({ ...settings, adblock: { lists, allowed, ...change } });
  const toggle = (id: string, label: string, hint?: string) => (
    <SwitchTile
      key={id}
      label={label}
      hint={hint}
      checked={lists.includes(id)}
      onChange={(on) => save({ lists: on ? [...lists, id] : lists.filter((other) => other !== id) })}
    />
  );
  const allow = async (event: FormEvent) => {
    event.preventDefault();
    if (await save({ allowed: [...allowed, address] })) setAddress("");
  };

  return (
    <div className="@container px-9 pt-10 pb-10">
      <div className="flex items-start justify-between gap-6">
        <PageTitle title={t("ads")}>{t("adsHint")}</PageTitle>
        <button
          onClick={() => save({ lists: [...new Set([...lists, ...RECOMMENDED])] })}
          disabled={RECOMMENDED.every((id) => lists.includes(id))}
          className="mt-1 h-9 shrink-0 rounded-xl bg-ink px-4 text-sm font-semibold text-black enabled:hover:bg-white disabled:opacity-35"
        >
          {t("adsRecommended")}
        </button>
      </div>

      {status.browsers.length === 0 && (
        <div className="mt-6 flex items-center gap-4 rounded-2xl bg-white/6 py-3 ps-5 pe-3 text-sm">
          <span className="text-soft">{t("notConnected")}</span>
          <button onClick={onConnect} className="ms-auto h-8 shrink-0 rounded-xl bg-ink px-4 font-semibold text-black hover:bg-white">
            {t("connect")}
          </button>
        </div>
      )}

      <div className="mt-7">
        {/* Five tiles that fill their rows: three and two, or one and two and two. */}
        <div className="grid grid-cols-6 gap-2">
          {LISTS.map((id, i) => (
            <div key={id} className={`grid ${i === 0 ? "col-span-6" : "col-span-3"} ${i < 3 ? "@3xl:col-span-2" : "@3xl:col-span-3"}`}>
              {toggle(id, t(`adList_${id}`), t(`adList_${id}Hint`))}
            </div>
          ))}
        </div>
      </div>

      <h2 className="mt-9 mb-3 font-semibold">{t("adsByLanguage")}</h2>
      <div className="grid grid-cols-2 gap-2 @3xl:grid-cols-4">{BY_LANGUAGE.map(([id, name]) => toggle(id, name))}</div>

      <h2 className="mt-9 font-semibold">{t("adsAllowed")}</h2>
      <p className="mt-0.5 text-sm font-normal text-soft">{t("adsAllowedHint")}</p>
      <form onSubmit={allow} className="relative mt-4">
        <input
          aria-label={t("addWebsite")}
          placeholder={t("addWebsite")}
          value={address}
          onChange={(event) => {
            setAddress(event.target.value);
            blocking.clearError();
          }}
          spellCheck={false}
          autoCapitalize="off"
          className="h-10 w-full rounded-xl border border-line bg-black pe-10 ps-4 text-sm select-text placeholder:text-faint focus:border-white/60 focus:outline-none"
        />
        <button
          aria-label={t("addWebsite")}
          disabled={!address.trim()}
          className="absolute top-1 end-1 grid size-8 place-items-center rounded-lg bg-ink text-black transition-opacity disabled:opacity-0"
        >
          <Icon name="plus" size={15} />
        </button>
      </form>
      {error && (
        <div className="mt-3">
          <Alert>{errorText(error)}</Alert>
        </div>
      )}
      <ul className="mt-3 flex flex-wrap gap-2">
        {allowed.map((site) => (
          <li key={site} className="flex h-9 items-center gap-1 rounded-xl bg-white/8 ps-3.5 pe-1 text-sm">
            <span dir="ltr">{site}</span>
            <button
              aria-label={t("removeName", { name: site })}
              onClick={() => save({ allowed: allowed.filter((other) => other !== site) })}
              className="grid size-7 place-items-center rounded-lg text-soft hover:bg-white/10 hover:text-ink"
            >
              <Icon name="close" size={13} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
