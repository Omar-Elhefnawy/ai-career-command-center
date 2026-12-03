export function Sparkline({ points, width = 90, height = 22 }: { points: number[]; width?: number; height?: number }) {
  const pts = points.length === 1 ? [points[0], points[0]] : points;
  const max = 100, min = 0;
  const step = width / Math.max(1, pts.length - 1);
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(height - ((p - min) / (max - min)) * height).toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} className="shrink-0" aria-hidden>
      <path d={d} fill="none" stroke="#3b5bdb" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}
