import type { ReactNode } from "react";
import { Icon } from "./icons";
import { t } from "./i18n";

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header>
      <h1 className="text-[27px] font-light">{title}</h1>
      {children && <p className="mt-1.5 max-w-[60ch] font-normal text-soft">{children}</p>}
    </header>
  );
}

export function Alert({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="rounded-xl border border-white/40 px-4 py-2.5 text-sm">
      {children}
    </p>
  ) : null;
}

/** A setting with its explanation on the left and its control on the right. */
export function Row({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-[60px] items-center gap-6 border-b border-white/8 py-3 last:border-0">
      <div className="min-w-0 flex-1">
        <p>{label}</p>
        {hint && <p className="mt-0.5 max-w-[56ch] text-sm font-normal text-soft">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Switch(props: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-label={props.label}
      aria-checked={props.checked}
      onClick={() => props.onChange(!props.checked)}
      className={`flex h-[26px] w-[46px] items-center rounded-full border px-[3px] transition-all ${
        props.checked ? "border-ink bg-[#1b1a18] shadow-[0_0_12px_1px_#f3e9dc66]" : "border-white/25"
      }`}
    >
      <span
        className={`size-[18px] rounded-full transition-all ${props.checked ? "translate-x-5 bg-ink rtl:-translate-x-5" : "bg-white/35"}`}
      />
    </button>
  );
}

/** One thing to turn on or off; the whole tile is the switch. */
export function SwitchTile(props: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={props.checked}
      onClick={() => props.onChange(!props.checked)}
      className={`flex items-start gap-4 rounded-2xl border p-4 text-start transition-colors ${
        props.checked ? "border-ink/70 bg-white/9" : "border-transparent bg-white/5 hover:bg-white/9"
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className={`block ${props.checked ? "text-ink" : "text-soft"}`}>{props.label}</span>
        {props.hint && <span className="mt-1 block text-sm font-normal text-soft">{props.hint}</span>}
      </span>
      <span
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border ${
          props.checked ? "border-ink bg-ink text-black" : "border-white/30 text-transparent"
        }`}
      >
        <Icon name="check" size={12} />
      </span>
    </button>
  );
}

export function Stepper(props: {
  label: string;
  value: number;
  step: number;
  max: number;
  format?: (value: number) => string;
  onChange: (value: number) => void;
}) {
  const { label, value, step, max } = props;
  // From an odd value, land on the next round step.
  const down = Math.max(1, (Math.ceil(value / step) - 1) * step);
  const up = Math.min(max, (Math.floor(value / step) + 1) * step);
  const button =
    "grid size-8 place-items-center rounded-full border border-line text-soft enabled:hover:border-white/40 enabled:hover:text-ink disabled:opacity-35";
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <button aria-label={t("less")} disabled={value <= 1} onClick={() => props.onChange(down)} className={button}>
        <Icon name="minus" size={13} />
      </button>
      <output className="w-[76px] text-center tabular-nums">
        {props.format?.(value) ?? value}
      </output>
      <button aria-label={t("increase")} disabled={value >= max} onClick={() => props.onChange(up)} className={button}>
        <Icon name="plus" size={13} />
      </button>
    </div>
  );
}

export function Choice<T extends string>(props: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={props.label} className="flex rounded-full border border-line p-[3px] text-sm">
      {props.options.map(({ value, label }) => (
        <button
          key={value}
          role="radio"
          aria-checked={props.value === value}
          onClick={() => props.onChange(value)}
          className={`h-7 flex-1 rounded-full px-3 whitespace-nowrap transition-colors ${
            props.value === value ? "bg-white/18 text-ink" : "text-soft hover:text-ink"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Check(props: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <button
      role="checkbox"
      aria-checked={props.checked}
      onClick={() => props.onChange(!props.checked)}
      className="group flex w-full items-center gap-3 rounded-[9px] px-3 py-2 text-start transition-colors hover:bg-white/5"
    >
      <span
        className={`grid size-[18px] shrink-0 place-items-center rounded-full border transition-colors ${
          props.checked ? "border-ink bg-ink text-black" : "border-white/35 text-transparent group-hover:border-white/60"
        }`}
      >
        <Icon name="check" size={12} />
      </span>
      <span className={props.checked ? "text-ink" : "text-soft"}>{props.children}</span>
      {props.hint && <span className="ms-auto text-[13px] font-normal text-faint">{props.hint}</span>}
    </button>
  );
}
