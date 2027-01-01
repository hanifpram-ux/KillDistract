import type { ReactNode } from "react";

const TICKS = 120;
const MAJOR_EVERY = 10;

/** The clock face: ticks light up as time passes, and a hand marks the moment. */
export function Dial({ progress, children }: { progress: number; children: ReactNode }) {
  return (
    <div className="relative size-(--disc) shrink-0">
      <svg viewBox="-100 -100 200 200" className="absolute inset-0 size-full" aria-hidden="true">
        <circle r="99.5" fill="#0b0b0b" stroke="#ffffff1f" strokeWidth="0.5" />
        {/* The time gone by, as a faint band behind the ticks. */}
        <circle
          r="89.5"
          fill="none"
          stroke="#f7f5f2"
          strokeOpacity="0.08"
          strokeWidth="19.5"
          pathLength="1"
          strokeDasharray="1 1"
          strokeDashoffset={1 - progress}
          transform="rotate(-90)"
        />
        {Array.from({ length: TICKS }, (_, i) => {
          const major = i % MAJOR_EVERY === 0;
          return (
            <line
              key={i}
              y1="-94"
              y2={major ? "-86" : "-90"}
              stroke={progress > 0 && i / TICKS <= progress ? "#f7f5f2" : "#ffffff38"}
              strokeWidth={major ? 1 : 0.6}
              transform={`rotate(${(i / TICKS) * 360})`}
            />
          );
        })}
        {progress > 0 && (
          <line
            y1="-99.5"
            y2="-81"
            stroke="#f7f5f2"
            strokeWidth="1.6"
            strokeLinecap="round"
            transform={`rotate(${progress * 360})`}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}
