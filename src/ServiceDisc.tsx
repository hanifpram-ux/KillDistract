import {
  siDiscord, siFacebook, siInstagram, siMessenger, siReddit, siTelegram, siTiktok, siWhatsapp, siX, siYoutube,
} from "simple-icons";
import { Icon } from "./icons";
import { coverage, isDesktopApp, type Rule } from "./useBlocking";

const LOGOS: Record<string, { path: string }> = {
  discord: siDiscord, facebook: siFacebook, instagram: siInstagram, messenger: siMessenger, reddit: siReddit,
  telegram: siTelegram, tiktok: siTiktok, whatsapp: siWhatsapp, x: siX, youtube: siYoutube,
};

/** A small eclipse: the ring shows how much is blocked, the glow that it is blocked now. */
export function ServiceDisc({ rule, active, size }: { rule: Rule; active: boolean; size: number }) {
  const covered = coverage(rule);
  const logo = LOGOS[rule.id];
  const glow = `0 0 ${size * 0.3}px ${size * 0.06}px #f3e9dc8c, 0 0 ${size * 0.9}px ${size * 0.2}px #f3e9dc2e`;
  return (
    <span
      className="relative grid shrink-0 place-items-center rounded-full bg-[#010207] transition-shadow duration-500"
      style={{ width: size, height: size, boxShadow: active ? glow : "none" }}
    >
      <svg viewBox="-50 -50 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle r="48" fill="none" stroke="#ffffff2b" strokeWidth="2.5" />
        <circle
          r="48"
          fill="none"
          stroke="#fdfcfa"
          strokeWidth="4"
          pathLength="1"
          strokeDasharray="1 1"
          strokeDashoffset={1 - covered}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <span className={covered > 0 ? "text-ink" : "text-soft"}>
        {logo ? (
          <svg width={size * 0.42} height={size * 0.42} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={logo.path} />
          </svg>
        ) : (
          <Icon name={isDesktopApp(rule) ? "window" : "globe"} size={size * 0.46} />
        )}
      </span>
    </span>
  );
}
