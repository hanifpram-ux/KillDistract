/** Half the chord and the rise of the edge, in pixels. */
const EDGE = 46;

/**
 * A dark disc rising from the bottom of a tile: the same horizon as on the
 * Focus page. With `progress`, a small sun crosses it.
 */
export function Limb({ width, height, radius, lit, progress }: {
  width: number;
  height: number;
  radius: number;
  /** The sky behind is bright, so the sun has to be dark. */
  lit: boolean;
  progress?: number;
}) {
  const center = { x: width / 2, y: EDGE + radius };
  const spread = Math.asin(width / 2 / radius);
  const point = (part: number) => {
    const turn = (part * 2 - 1) * spread;
    return [center.x + radius * Math.sin(turn), center.y - radius * Math.cos(turn)];
  };
  const edge = (to: number) => `M${point(0).join(" ")}A${radius} ${radius} 0 0 1 ${point(to).join(" ")}`;
  const sun = progress === undefined ? null : point(0.06 + progress * 0.88);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full rtl:-scale-x-100"
      aria-hidden="true"
    >
      <path d={`${edge(1)}V${height}H0Z`} fill={lit ? "#000" : "#0a0a0a"} />
      <path
        d={edge(1)}
        fill="none"
        stroke={lit ? "none" : "#ffffff24"}
        className={lit ? undefined : "transition-[stroke] group-hover:stroke-white/60"}
      />
      {sun && !lit && <path d={edge(0.06 + progress! * 0.88)} fill="none" stroke="#f7f5f2" strokeWidth="1.75" />}
      {sun && (
        <>
          <circle cx={sun[0]} cy={sun[1]} r="6" fill="#000" stroke={lit ? "#000" : "#f7f5f2"} strokeWidth="1.75" />
          <circle cx={sun[0]} cy={sun[1]} r="2.75" fill="#f7f5f2" />
        </>
      )}
    </svg>
  );
}
