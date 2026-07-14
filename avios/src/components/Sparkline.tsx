import { useMemo, useState } from "react";
import type { LatencySample } from "../lib/types";

const W = 232;
const H = 48;
const PAD = 2;

/**
 * Single-series latency sparkline. Failed probes render as gaps, not zeros.
 * Hovering reports the sample under the cursor via `onHover`.
 */
export function Sparkline({
  samples,
  onHover,
}: {
  samples: LatencySample[];
  onHover?: (sample: LatencySample | null) => void;
}) {
  const [hoverX, setHoverX] = useState<number | null>(null);

  const { segments, max, points } = useMemo(() => {
    const values = samples.filter((s) => s.ms !== null).map((s) => s.ms as number);
    const maxVal = Math.max(50, ...values);
    const stepX = samples.length > 1 ? (W - PAD * 2) / (samples.length - 1) : 0;
    const pts = samples.map((s, i) => ({
      x: PAD + i * stepX,
      y: s.ms === null ? null : H - PAD - ((s.ms / maxVal) * (H - PAD * 2)),
      sample: s,
    }));
    // Split into contiguous segments so failed probes appear as gaps.
    const segs: string[] = [];
    let current: string[] = [];
    for (const p of pts) {
      if (p.y === null) {
        if (current.length > 1) segs.push(current.join(" "));
        current = [];
      } else {
        current.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      }
    }
    if (current.length > 1) segs.push(current.join(" "));
    return { segments: segs, max: maxVal, points: pts };
  }, [samples]);

  const hovered =
    hoverX === null || points.length === 0
      ? null
      : points.reduce((best, p) => (Math.abs(p.x - hoverX) < Math.abs(best.x - hoverX) ? p : best));

  return (
    <svg
      width="100%"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      style={{ display: "block", height: H }}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * W;
        setHoverX(x);
        if (onHover && points.length > 0) {
          const nearest = points.reduce((best, p) =>
            Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best
          );
          onHover(nearest.sample);
        }
      }}
      onMouseLeave={() => {
        setHoverX(null);
        onHover?.(null);
      }}
    >
      {/* midline reference */}
      <line
        x1={PAD}
        x2={W - PAD}
        y1={H - PAD - (H - PAD * 2) / 2}
        y2={H - PAD - (H - PAD * 2) / 2}
        stroke="var(--border-1)"
        strokeWidth="1"
        strokeDasharray="2 4"
      />
      {segments.map((seg, i) => (
        <polyline
          key={i}
          points={seg}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {points.map(
        (p, i) =>
          p.y === null && (
            <line
              key={`f${i}`}
              x1={p.x}
              x2={p.x}
              y1={H - PAD - 4}
              y2={H - PAD}
              stroke="var(--bad)"
              strokeWidth="2"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )
      )}
      {hovered && hovered.y !== null && (
        <>
          <line
            x1={hovered.x}
            x2={hovered.x}
            y1={PAD}
            y2={H - PAD}
            stroke="var(--border-1)"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
          <circle cx={hovered.x} cy={hovered.y} r="3" fill="var(--accent)" stroke="var(--bg-2)" strokeWidth="2" />
        </>
      )}
      <title>{`Engine latency, max ${Math.round(max)} ms over the sampled window`}</title>
    </svg>
  );
}
