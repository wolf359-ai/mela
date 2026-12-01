import { useState } from "react";
import { fmtDay, fmtInt, type DayPoint } from "./analytics";

export function Sparkline({ values, color = "#30862D", w = 96, h = 28 }: { values: number[]; color?: string; w?: number; h?: number }) {
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1 || 1)) * (w - 2) + 1},${h - 2 - ((v - min) / span) * (h - 4)}`);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="1.5" />
    </svg>
  );
}

export function TrendChart({
  points,
  selected,
  onDay,
}: {
  points: DayPoint[];
  selected: string[];
  onDay: (day: string) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760, H = 250, L = 52, R = 12, T = 14, B = 44;
  const max = Math.max(...points.map((p) => Math.max(p.planned, p.output))) * 1.08;
  const bw = (W - L - R) / points.length;
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const maxEv = Math.max(1, ...points.map((p) => p.events));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const hp = hover === null ? null : points[hover];
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Daily output versus plan" className="chart">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#E3E8E4" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" className="axis">{t >= 1000 ? `${Math.round(t / 1000)}k` : 0}</text>
          </g>
        ))}
        {points.map((p, i) => {
          const x = L + i * bw;
          const sel = selected.includes(p.day);
          const below = p.output < p.planned * 0.94;
          return (
            <g
              key={p.day}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onDay(p.day)}
              style={{ cursor: "pointer" }}
            >
              <rect x={x} y={T} width={bw} height={H - T - B + 30} fill={sel ? "#E7F5E3" : "transparent"} />
              <rect x={x + bw * 0.2} y={y(p.output)} width={bw * 0.6} height={H - B - y(p.output)} fill={below ? "#C47A12" : "#30862D"} />
              <line x1={x + bw * 0.1} x2={x + bw * 0.9} y1={y(p.planned)} y2={y(p.planned)} stroke="#171A1D" strokeWidth="2" />
              <rect
                x={x + bw * 0.2}
                y={H - B + 8}
                width={bw * 0.6}
                height={Math.max(2, (p.events / maxEv) * 18)}
                fill={p.events / maxEv > 0.7 ? "#B43A35" : "#8FB98C"}
                transform={`translate(0 ${18 - Math.max(2, (p.events / maxEv) * 18)})`}
              />
              <text x={x + bw / 2} y={H - 4} textAnchor="middle" className="axis">{fmtDay(p.day).replace(" ", "\u00A0")}</text>
            </g>
          );
        })}
        {hp && (
          <g pointerEvents="none">
            <rect x={Math.min(W - 190, L + hover! * bw + 8)} y={T} width="180" height="64" fill="#171A1D" />
            <text x={Math.min(W - 190, L + hover! * bw + 8) + 10} y={T + 18} fill="#fff" fontSize="12" fontWeight="700">{fmtDay(hp.day)}</text>
            <text x={Math.min(W - 190, L + hover! * bw + 8) + 10} y={T + 34} fill="#fff" fontSize="11">Output {fmtInt(hp.output)} / plan {fmtInt(hp.planned)}</text>
            <text x={Math.min(W - 190, L + hover! * bw + 8) + 10} y={T + 49} fill="#fff" fontSize="11">{(hp.attainment * 100).toFixed(1)}% attainment, {hp.events} events</text>
          </g>
        )}
      </svg>
      <div className="legend">
        <span><i style={{ background: "#30862D" }} /> Output</span>
        <span><i style={{ background: "#C47A12" }} /> Output below 94% of plan</span>
        <span><i style={{ background: "#171A1D", height: 2 }} /> Plan</span>
        <span><i style={{ background: "#8FB98C" }} /> Exceptions per day (strip)</span>
      </div>
    </div>
  );
}

export function LineChart({
  days,
  series,
  format,
  selected,
  onDay,
  min,
}: {
  days: string[];
  series: { name: string; color: string; values: number[] }[];
  format: (n: number) => string;
  selected: string[];
  onDay: (day: string) => void;
  min?: number;
}) {
  const W = 760, H = 220, L = 52, R = 12, T = 12, B = 28;
  const all = series.flatMap((s) => s.values).filter((v) => v > 0);
  const lo = min ?? Math.min(...all) * 0.98;
  const hi = Math.max(...all) * 1.01;
  const x = (i: number) => L + (i / (days.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const ticks = [0, 0.5, 1].map((t) => lo + t * (hi - lo));
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Trend">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#E3E8E4" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" className="axis">{format(t)}</text>
          </g>
        ))}
        {days.map((d, i) => (
          <g key={d} onClick={() => onDay(d)} style={{ cursor: "pointer" }}>
            <rect x={x(i) - 22} y={T} width="44" height={H - T - B + 20} fill={selected.includes(d) ? "#E7F5E3" : "transparent"} />
            <text x={x(i)} y={H - 8} textAnchor="middle" className="axis">{fmtDay(d).replace(" ", "\u00A0")}</text>
          </g>
        ))}
        {series.map((s) => (
          <g key={s.name}>
            <polyline fill="none" stroke={s.color} strokeWidth="2" points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
            {s.values.map((v, i) => (
              <circle key={i} cx={x(i)} cy={y(v)} r="3" fill={s.color}>
                <title>{`${s.name} ${fmtDay(days[i])}: ${format(v)}`}</title>
              </circle>
            ))}
          </g>
        ))}
      </svg>
      <div className="legend">
        {series.map((s) => (
          <span key={s.name}><i style={{ background: s.color }} /> {s.name}</span>
        ))}
      </div>
    </div>
  );
}

export function Heatmap({
  rows,
  cols,
  value,
  color,
  label,
  onCell,
  isSelected,
}: {
  rows: string[];
  cols: string[];
  value: (r: string, c: string) => number;
  color: (v: number) => string;
  label: (v: number) => string;
  onCell: (r: string, c: string) => void;
  isSelected?: (r: string, c: string) => boolean;
}) {
  return (
    <div className="heat" style={{ gridTemplateColumns: `64px repeat(${cols.length}, minmax(0, 1fr))` }}>
      <div />
      {cols.map((c) => (
        <div key={c} className="heat-col">{fmtDay(c).replace(" ", "\u00A0")}</div>
      ))}
      {rows.flatMap((r) => [
        <div key={`${r}-l`} className="heat-row">{r}</div>,
        ...cols.map((c) => {
          const v = value(r, c);
          return (
            <button
              key={`${r}-${c}`}
              className={`heat-cell${isSelected?.(r, c) ? " sel" : ""}`}
              style={{ background: color(v) }}
              title={`${r}, ${fmtDay(c)}: ${label(v)}`}
              onClick={() => onCell(r, c)}
            >
              {label(v)}
            </button>
          );
        }),
      ])}
    </div>
  );
}

export function EventTimeline({
  events,
  centerTs,
  selectedId,
  onPick,
}: {
  events: { id: string; ts: number; severity: string; type: string }[];
  centerTs: number;
  selectedId: string;
  onPick: (id: string) => void;
}) {
  const W = 520, H = 92, pad = 16, span = 48 * 3600000;
  const x = (ts: number) => pad + ((ts - (centerTs - span)) / (2 * span)) * (W - 2 * pad);
  const sev: Record<string, string> = { Critical: "#B43A35", High: "#C47A12", Medium: "#2874A6", Low: "#8FB98C" };
  const types = [...new Set(events.map((e) => e.type))];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Events on this line within 48 hours">
      <line x1={pad} x2={W - pad} y1={H - 24} y2={H - 24} stroke="#C9D1CB" />
      <line x1={x(centerTs)} x2={x(centerTs)} y1="4" y2={H - 24} stroke="#171A1D" strokeDasharray="3 3" />
      {events.map((e) => {
        const row = types.indexOf(e.type);
        return (
          <circle
            key={e.id}
            cx={x(e.ts)}
            cy={14 + row * 11}
            r={e.id === selectedId ? 6 : 4}
            fill={sev[e.severity]}
            stroke={e.id === selectedId ? "#171A1D" : "#fff"}
            strokeWidth="1.5"
            style={{ cursor: "pointer" }}
            onClick={() => onPick(e.id)}
          >
            <title>{`${e.id} ${e.type} (${e.severity})`}</title>
          </circle>
        );
      })}
      <text x={pad} y={H - 8} className="axis">-48h</text>
      <text x={W / 2} y={H - 8} textAnchor="middle" className="axis">selected event</text>
      <text x={W - pad} y={H - 8} textAnchor="end" className="axis">+48h</text>
    </svg>
  );
}
