import { useState, type FormEvent } from "react";
import { AppPicker } from "./AppPicker";
import { Alert } from "./controls";
import { describeWhat } from "./describe";
import { Icon } from "./icons";
import { RuleDetail } from "./RuleDetail";
import { ServiceDisc } from "./ServiceDisc";
import {
  coverage, hasDesktopApp, isDesktopApp, isPopular, serviceOf, type Rule, type useBlocking,
} from "./useBlocking";
import { errorText, t } from "./i18n";

interface Props {
  kind: "websites" | "apps";
  blocking: ReturnType<typeof useBlocking>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onConnect: () => void;
}

/** A list of what can be blocked, and the settings of the chosen one. */
export function RulesScreen({ kind, blocking, selectedId, onSelect, onConnect }: Props) {
  const { status, error } = blocking;
  const [picking, setPicking] = useState(false);
  const [address, setAddress] = useState("");

  const rules = blocking.rules?.filter((rule) => (kind === "apps" ? hasDesktopApp(rule) : !isDesktopApp(rule)));
  if (!rules) return null;
  const selected = rules.find((r) => r.id === selectedId) ?? rules[0];
  const added = rules.filter((rule) => !isPopular(rule));

  const show = (id: string) => {
    blocking.clearError();
    setPicking(false);
    onSelect(id);
  };
  const addSite = async (event: FormEvent) => {
    event.preventDefault();
    const id = await blocking.addSite(address);
    if (id) {
      setAddress("");
      show(id);
    }
  };

  const row = (rule: Rule) => {
    const current = !picking && rule.id === selected.id;
    return (
      <li key={rule.id}>
        <button
          onClick={() => show(rule.id)}
          aria-current={current || undefined}
          className={`flex w-full items-center gap-4 rounded-xl px-3 py-2 text-start transition-colors ${
            current ? "bg-white/8" : "hover:bg-white/4"
          }`}
        >
          <ServiceDisc rule={rule} active={status.activeIds.includes(rule.id)} size={34} />
          <span className="min-w-0">
            <span className={`block truncate ${coverage(rule) ? "text-ink" : "text-soft"}`}>{serviceOf(rule).name}</span>
            {coverage(rule) > 0 && (
              <span className="block truncate text-[13px] font-normal text-soft">{describeWhat(rule)}</span>
            )}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="flex h-full">
      <div className="flex w-[264px] shrink-0 flex-col border-e border-white/7">
        <div className="px-4 pt-4 pb-3">
          {kind === "websites" ? (
            <form onSubmit={addSite} className="relative">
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
                className="h-10 w-full rounded-full border border-line bg-black pe-10 ps-4 text-sm select-text placeholder:text-faint focus:border-white/60 focus:outline-none"
              />
              <button
                aria-label={t("addWebsite")}
                disabled={!address.trim()}
                className="absolute top-1 end-1 grid size-8 place-items-center rounded-full bg-ink text-black transition-opacity disabled:opacity-0"
              >
                <Icon name="plus" size={15} />
              </button>
            </form>
          ) : (
            <button
              onClick={() => setPicking(true)}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-line text-sm transition-colors hover:border-white/40"
            >
              <Icon name="plus" size={14} />
              {t("chooseApp")}
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {added.length > 0 && (
            <>
              <h2 className="px-3 pt-1 pb-1.5 text-[13px] text-faint">{t("addedByYou")}</h2>
              <ul>{added.map(row)}</ul>
              <h2 className="px-3 pt-4 pb-1.5 text-[13px] text-faint">{t("popular")}</h2>
            </>
          )}
          <ul>{rules.filter(isPopular).map(row)}</ul>
        </div>
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto">
        {picking ? (
          <AppPicker
            onCancel={() => setPicking(false)}
            onPick={async (app) => {
              const id = await blocking.addApp(app);
              if (id) show(id);
            }}
          />
        ) : (
          <>
            {kind === "websites" && !status.browserConnected && (
              <div className="flex items-center gap-4 border-b border-white/7 px-9 py-3 text-sm">
                <span className="text-soft">{t("notConnected")}</span>
                <button
                  onClick={onConnect}
                  className="ms-auto h-8 shrink-0 rounded-full bg-ink px-4 font-semibold text-black hover:bg-white"
                >
                  {t("connect")}
                </button>
              </div>
            )}
            {error && <div className="px-9 pt-5"><Alert>{errorText(error)}</Alert></div>}
            <RuleDetail
              key={selected.id}
              rule={selected}
              active={status.activeIds.includes(selected.id)}
              onSave={blocking.save}
              onRemove={() => blocking.remove(selected.id)}
            />
          </>
        )}
      </div>
    </div>
  );
}
