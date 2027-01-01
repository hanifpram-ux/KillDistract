import type { ReactNode } from "react";
import { Check, Choice } from "./controls";
import { describeWhat, describeWhen } from "./describe";
import { DEFAULT_WINDOW, ScheduleEditor } from "./ScheduleEditor";
import { ServiceDisc } from "./ServiceDisc";
import { coverage, isPopular, serviceOf, type Rule } from "./useBlocking";
import { label, t, type TextKey } from "./i18n";

const WHEN: { value: Rule["when"]; label: TextKey }[] = [
  { value: "always", label: "always" },
  { value: "focus", label: "whileFocus" },
  { value: "schedule", label: "setTimes" },
];
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

interface Props {
  rule: Rule;
  active: boolean;
  onSave: (rule: Rule) => void;
  onRemove: () => void;
}

export function RuleDetail({ rule, active, onSave, onRemove }: Props) {
  const service = serviceOf(rule);
  const change = (next: Partial<Rule>) => onSave({ ...rule, ...next });
  const blocksAnything = coverage(rule) > 0;

  const setFeature = (id: string, on: boolean) => {
    // Unchecking one part of "everything" leaves the other parts blocked.
    const current = rule.everything ? service.features.map((f) => f.id) : rule.features;
    const features = on ? [...current, id] : current.filter((f) => f !== id);
    change({ everything: false, features });
  };

  return (
    <div className="@container max-w-[860px] px-9 pt-10 pb-10">
      <header className="flex items-center gap-8">
        <ServiceDisc rule={rule} active={active} size={92} />
        <div className="min-w-0">
          <h1 className="truncate text-[27px] font-light">{service.name}</h1>
          <p className="mt-1 font-normal text-soft">
            {blocksAnything
              ? t("summary", { what: describeWhat(rule), when: describeWhen(rule) })
              : describeWhat(rule)}
          </p>
          {active && <p className="mt-1 text-sm">{t("blockedNow")}</p>}
        </div>
      </header>

      <div className="mt-10 grid items-start gap-x-12 gap-y-9 @2xl:grid-cols-2">
        <Section title={t("whatToBlock")}>
          {service.presets && (
            <div className="mb-2 flex flex-wrap gap-2">
              {service.presets.map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => change({ everything: false, features: preset.features })}
                  className="h-8 rounded-full border border-line px-3.5 text-sm text-soft transition-colors hover:border-white/40 hover:text-ink"
                >
                  {label(preset.label)}
                </button>
              ))}
            </div>
          )}
          <div className="-mx-3">
            <Check checked={rule.everything} onChange={(everything) => change({ everything, features: [] })}>
              {service.features.length ? t("everything") : t("blockName", { name: service.name })}
            </Check>
            {service.features.length > 0 && <div className="mx-3 my-1.5 border-t border-white/8" />}
            {service.features.map((feature) => (
              <Check
                key={feature.id}
                checked={rule.everything || rule.features.includes(feature.id)}
                onChange={(on) => setFeature(feature.id, on)}
                hint={feature.hint && label(feature.hint)}
              >
                {label(feature.label)}
              </Check>
            ))}
          </div>
        </Section>

        <div className="flex flex-col gap-9">
          <Section title={t("when")}>
            <Choice
              label={t("when")}
              value={rule.when}
              options={WHEN.map((option) => ({ ...option, label: t(option.label) }))}
              onChange={(when) =>
                change({
                  when,
                  windows: when === "schedule" && !rule.windows.length ? [DEFAULT_WINDOW] : rule.windows,
                })
              }
            />
            {rule.when === "schedule" && (
              <ScheduleEditor windows={rule.windows} onChange={(windows) => change({ windows })} />
            )}
          </Section>

          {service.macApps && (
            <Section title={t("desktopApp")}>
              <div className="-mx-3">
                <Check checked={rule.closeApp} onChange={(closeApp) => change({ closeApp })}>
                  {t("alsoClose", { name: service.name })}
                </Check>
              </div>
            </Section>
          )}

          {!isPopular(rule) && (
            <button
              onClick={onRemove}
              className="self-start rounded-full border border-line px-4 py-1.5 text-sm text-soft transition-colors hover:border-white/40 hover:text-ink"
            >
              {t("remove")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
