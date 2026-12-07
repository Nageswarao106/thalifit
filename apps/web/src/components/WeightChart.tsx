"use client";

import { useMemo, useState } from "react";

interface Point {
  date: string;
  weightKg: number;
}

/** Dependency-free, accessible SVG line chart: raw weigh-ins (dots) + 7-day average (line). */
export function WeightChart({ raw, trend, target, label }: { raw: Point[]; trend: Point[]; target?: number | null; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 220;
  const pad = { l: 40, r: 12, t: 12, b: 26 };

  const { xs, y, ticks, minT, maxT } = useMemo(() => {
    const all = [...raw.map((p) => p.weightKg), ...(target ? [target] : [])];
    let lo = Math.min(...all);
    let hi = Math.max(...all);
    if (hi - lo < 2) {
      lo -= 1;
      hi += 1;
    }
    lo = Math.floor(lo - 0.5);
    hi = Math.ceil(hi + 0.5);
    const t0 = new Date(`${raw[0]!.date}T00:00:00Z`).getTime();
    const t1 = Math.max(t0 + 86400000, new Date(`${raw[raw.length - 1]!.date}T00:00:00Z`).getTime());
    const x = (d: string) => pad.l + ((new Date(`${d}T00:00:00Z`).getTime() - t0) / (t1 - t0)) * (W - pad.l - pad.r);
    const yy = (v: number) => pad.t + ((hi - v) / (hi - lo)) * (H - pad.t - pad.b);
    const step = Math.max(1, Math.round((hi - lo) / 4));
    const tk: number[] = [];
    for (let v = lo; v <= hi; v += step) tk.push(v);
    return { xs: x, y: yy, ticks: tk, minT: t0, maxT: t1 };
  }, [raw, target, pad.l, pad.r, pad.t, pad.b]);

  const path = trend.map((p, i) => `${i ? "L" : "M"}${xs(p.date).toFixed(1)},${y(p.weightKg).toFixed(1)}`).join(" ");
  const fmtD = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  const h = hover !== null ? raw[hover] : null;

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="fill-slate-400 text-[10px]">
              {v}
            </text>
          </g>
        ))}
        {target && (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} stroke="#f59e0b" strokeDasharray="5 4" />
            <text x={W - pad.r} y={y(target) - 4} textAnchor="end" className="fill-amber-600 text-[10px] font-semibold">
              🎯 {target}
            </text>
          </g>
        )}
        <path d={path} fill="none" stroke="#059669" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {raw.map((p, i) => (
          <circle key={p.date} cx={xs(p.date)} cy={y(p.weightKg)} r={hover === i ? 5 : 3} fill={hover === i ? "#0f172a" : "#94a3b8"} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${p.date}: ${p.weightKg} kg`} />
        ))}
        <text x={pad.l} y={H - 6} className="fill-slate-400 text-[10px]">
          {fmtD(minT)}
        </text>
        <text x={W - pad.r} y={H - 6} textAnchor="end" className="fill-slate-400 text-[10px]">
          {fmtD(maxT)}
        </text>
      </svg>
      <figcaption className="mt-1 h-5 text-center text-xs font-semibold text-slate-600">{h ? `${new Date(`${h.date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}: ${h.weightKg} kg` : ""}</figcaption>
    </figure>
  );
}
