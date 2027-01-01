import type { ReactNode } from "react";

/** Line icons on a 24-unit grid; solid parts opt in with `solid`. */
const solid = { fill: "currentColor", stroke: "none" };

const shapes = {
  expand: <path d="M4 10V4h6M4 4l6.5 6.5M20 14v6h-6M20 20l-6.5-6.5" />,
  collapse: <path d="M10.5 4.5v6h-6M10.5 10.5 4 4M13.5 19.5v-6h6M13.5 13.5 20 20" />,
  reset: <path d="M12 2.5 8 6.3l4 3.8M8.5 6.3H13a7 7 0 1 1-7.9 7.9" />,
  play: <path d="M7.5 4.6v14.8c0 .8.9 1.3 1.6.8l10.8-7.4a1 1 0 0 0 0-1.6L9.1 3.8c-.7-.5-1.6 0-1.6.8Z" {...solid} />,
  pause: (
    <>
      <rect x="5.5" y="4" width="4.8" height="16" rx="1.2" {...solid} />
      <rect x="13.7" y="4" width="4.8" height="16" rx="1.2" {...solid} />
    </>
  ),
  skip: (
    <>
      <path d="M4 5.4v13.2c0 .8.9 1.3 1.6.8l9.6-6.6a1 1 0 0 0 0-1.6L5.6 4.6C4.9 4.1 4 4.6 4 5.4Z" {...solid} />
      <rect x="16.8" y="4.3" width="3.4" height="15.4" rx="1" {...solid} />
    </>
  ),
  minus: <path d="M5 12h14" />,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" strokeWidth="2.6" />,
  puzzle: <path d="M9.5 5.5a2.2 2.2 0 0 1 4.4 0V7H18v4.2h-1.2a2.3 2.3 0 0 0 0 4.6H18V20H6v-4.2h.8a2.3 2.3 0 0 0 0-4.6H6V7h3.5Z" />,
  pin: <path d="M9 4h6M10 4v6l-3 4h10l-3-4V4M12 14v6" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  arrow: <path d="M4 12h16M14 6l6 6-6 6" />,
  folder: <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2.2 2.5h6.8a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c5 5.5 5 11.5 0 17M12 3.5c-5 5.5-5 11.5 0 17" />
    </>
  ),
  window: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M3.5 9h17" />
    </>
  ),
  focus: (
    <>
      <circle cx="12" cy="12" r="8.5" opacity="0.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" strokeWidth="2.4" />
    </>
  ),
  ads: (
    <>
      <path d="M8 3.5h8l4.5 4.5v8L16 20.5H8L3.5 16V8Z" />
      <path d="M8 12h8" strokeWidth="2.4" />
    </>
  ),
  bell: <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15ZM10 21h4" />,
  schedule: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 10h17M8 2.5V6M16 2.5V6" />
    </>
  ),
  insights: <path d="M5 20v-6M12 20V5M19 20v-10" strokeWidth="2.4" />,
  settings: (
    <>
      <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
      <circle cx="16" cy="7" r="2.7" />
      <circle cx="8" cy="17" r="2.7" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof shapes;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {shapes[name]}
    </svg>
  );
}
