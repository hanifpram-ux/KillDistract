const CENTER = 640;
const RADIUS = 600;
const SPREAD = 50;
const TICKS = 100;
const MAJOR_EVERY = 10;

/** The edge of an eclipsed disc. A small sun crosses it from one side to the other as time passes. */
export function Horizon({ progress }: { progress: number }) {
  const angle = (part: number) => -SPREAD + part * 2 * SPREAD;
  const point = (degrees: number) => {
    const turn = (degrees * Math.PI) / 180;
    return `${RADIUS * Math.sin(turn)} ${-RADIUS * Math.cos(turn)}`;
  };
  const edge = (to: number) => `M${point(-SPREAD)}A${RADIUS} ${RADIUS} 0 0 1 ${point(to)}`;

  return (
    <svg viewBox={`-500 0 1000 300`} className="block w-full rtl:-scale-x-100" aria-hidden="true">
      <defs>
        <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#151413" />
          <stop offset="1" stopColor="#151413" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g transform={`translate(0 ${CENTER})`}>
        <path d={`${edge(SPREAD)}Z`} fill="url(#ground)" />
        <path d={edge(SPREAD)} fill="none" stroke="#ffffff2e" />
        {progress > 0 && <path d={edge(angle(progress))} fill="none" stroke="#f7f5f2" strokeWidth="2.5" />}
        {Array.from({ length: TICKS + 1 }, (_, i) => (
          <line
            key={i}
            y1={-RADIUS + 14}
            y2={-RADIUS + (i % MAJOR_EVERY === 0 ? 30 : 22)}
            stroke={progress > 0 && i / TICKS <= progress ? "#f7f5f2" : "#ffffff30"}
            strokeWidth={i % MAJOR_EVERY === 0 ? 2 : 1.2}
            transform={`rotate(${angle(i / TICKS)})`}
          />
        ))}
        <g transform={`rotate(${angle(progress)})`}>
          <circle cy={-RADIUS} r="13" fill="#000" stroke="#f7f5f2" strokeWidth="2.5" />
          <circle cy={-RADIUS} r="6.5" fill="#f7f5f2" />
        </g>
      </g>
    </svg>
  );
}
