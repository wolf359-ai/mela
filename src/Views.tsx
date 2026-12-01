import { useMemo } from "react";
import {
  byDay, categoryRollup, fmtDay, fmtInt, fmtMoney, fmtPct, fmtTs, filterEvents, filterProd, hypotheses,
  impact, lineAttainment, setOnly, toggleValue, totals, type Field, type Filters,
} from "./analytics";
import { DATA, DAY_LIST, LINES, type OpEvent } from "./data";
import { Heatmap, LineChart, Sparkline, TrendChart } from "./Charts";

export type View = "overview" | "production" | "quality" | "inventory" | "investigate";

export interface Ctx {
  filters: Filters;
  apply: (fn: (f: Filters) => Filters) => void;
  go: (view: View, next?: Filters) => void;
  pins: string[];
  togglePin: (id: string) => void;
  notes: string;
  setNotes: (n: string) => void;
}

const SEV_CLASS: Record<string, string> = { Critical: "crit", High: "high", Medium: "med", Low: "low" };

export function SevBadge({ s }: { s: string }) {
  return <span className={`badge ${SEV_CLASS[s]}`}>{s}</span>;
}

function Kpi({
  label, value, sub, series, tone, onClick,
}: { label: string; value: string; sub: string; series: number[]; tone?: "ok" | "warn" | "crit"; onClick?: () => void }) {
  const color = tone === "crit" ? "#B43A35" : tone === "warn" ? "#C47A12" : "#30862D";
  return (
    <button className="kpi" onClick={onClick}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      <div className={`kpi-sub ${tone ?? ""}`}>{sub}</div>
      <Sparkline values={series} color={color} w={150} h={30} />
    </button>
  );
}

function dayToggle(ctx: Ctx) {
  return (day: string) => ctx.apply((f) => toggleValue(f, "day", day));
}

export function Overview({ ctx }: { ctx: Ctx }) {
  const { filters } = ctx;
  const rows = useMemo(() => filterProd(filters), [filters]);
  const events = useMemo(() => filterEvents(filters), [filters]);
  const t = totals(rows);
  const pts = byDay(filterProd({ ...filters, values: { ...filters.values, day: undefined } }), events);
  const openEv = events.filter((e) => e.status === "Open");
  const rollup = categoryRollup(rows, events);
  const skip = (["category", "plant", "line"] as Field[]).filter((k) => filters.values[k]?.length);
  if (skip.includes("line")) skip.push("category", "plant");
  const recentDays = DAY_LIST.slice(-3);
  const recent = events.filter((e) => recentDays.includes(e.day));
  const earlier = events.filter((e) => !recentDays.includes(e.day));
  const dayScoped = !!filters.values.day?.length;
  const hyp = dayScoped ? hypotheses(events, skip) : hypotheses(recent, skip, earlier.length > 20 ? earlier : events);
  const attTone = t.attainment < 0.94 ? "warn" : "ok";
  const worst = rollup[0];
  const critOpen = openEv.filter((e) => e.severity === "Critical" || e.severity === "High");

  return (
    <>
      <section className="kpis" aria-label="Key performance indicators">
        <Kpi label="Total output" value={fmtInt(t.output)} sub={`Plan ${fmtInt(t.planned)} units`} series={pts.map((p) => p.output)} />
        <Kpi label="OEE" value={fmtPct(t.oee)} sub={`Availability ${fmtPct(t.availability)}`} series={pts.map((p) => p.oee)} tone={t.oee < 0.8 ? "warn" : "ok"} />
        <Kpi label="First pass yield" value={fmtPct(t.fpy)} sub={`${fmtInt(t.output - t.good)} units rejected`} series={pts.map((p) => p.fpy)} tone={t.fpy < 0.97 ? "warn" : "ok"} onClick={() => ctx.go("quality")} />
        <Kpi label="Plan attainment" value={fmtPct(t.attainment)} sub={worst ? `Lowest: ${worst.category} ${fmtPct(worst.attainment)}` : "No data"} series={pts.map((p) => p.attainment)} tone={attTone} onClick={() => ctx.go("production")} />
        <Kpi
          label="Active exceptions"
          value={String(openEv.length)}
          sub={`${critOpen.length} critical or high severity`}
          series={pts.map((p) => p.events)}
          tone={critOpen.length ? "crit" : "ok"}
          onClick={() => ctx.go("investigate", { ...filters, values: { ...filters.values, status: ["Open"] } })}
        />
      </section>

      <div className="grid-2">
        <section className="panel">
          <header className="panel-h">
            <h2>Production vs plan</h2>
            <span className="hint">Click a day to scope every panel</span>
          </header>
          <TrendChart points={pts} selected={filters.values.day ?? []} onDay={dayToggle(ctx)} />
        </section>
        <section className="panel">
          <header className="panel-h">
            <h2>Why flagged</h2>
            <span className="hint">{dayScoped ? "Compared with the 14-day baseline" : "Last 3 days compared with the 11 days before"}</span>
          </header>
          {hyp.length === 0 ? (
            <p className="muted pad">No concentration stands out in the current scope.</p>
          ) : (
            <ul className="flag-list">
              {hyp.slice(0, 3).map((h) => (
                <li key={`${h.field}-${h.value}`}>
                  <div>
                    <strong>{h.value}</strong> accounts for {fmtPct(h.share, 0)} of events ({h.lift.toFixed(1)}x its usual share of {fmtPct(h.baseline, 0)}).
                  </div>
                  <button className="link" onClick={() => ctx.go("investigate", setOnly(filters, h.field, h.value))}>
                    Investigate {h.field} {h.value}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel" id="product-lines">
        <header className="panel-h">
          <h2>Product lines</h2>
          <span className="hint">Sorted by plan attainment, lowest first</span>
        </header>
        <table className="tbl">
          <thead>
            <tr>
              <th>Category</th><th className="num">Units</th><th className="num">Attainment</th><th className="num">FPY</th>
              <th className="num">Downtime</th><th className="num">Events</th><th>14-day trend</th><th />
            </tr>
          </thead>
          <tbody>
            {rollup.map((r) => (
              <tr key={r.category} className={filters.values.category?.includes(r.category) ? "sel" : ""}>
                <td><strong>{r.category}</strong></td>
                <td className="num">{fmtInt(r.output)}</td>
                <td className="num">
                  <span className={r.attainment < 0.94 ? "warn-t" : ""}>{fmtPct(r.attainment)}</span>
                  <span className="bar"><i style={{ width: `${Math.min(100, r.attainment * 100)}%`, background: r.attainment < 0.94 ? "#C47A12" : "#30862D" }} /></span>
                </td>
                <td className="num">{fmtPct(r.fpy)}</td>
                <td className="num">{(r.downtimeMin / 60).toFixed(1)} h</td>
                <td className="num">{r.events}</td>
                <td><Sparkline values={r.series} color={r.attainment < 0.94 ? "#C47A12" : "#30862D"} /></td>
                <td>
                  <button className="link" onClick={() => ctx.go("investigate", setOnly(filters, "category", r.category))}>Investigate</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <header className="panel-h">
          <h2>Open exceptions</h2>
          <button className="link" onClick={() => ctx.go("investigate", { ...filters, values: { ...filters.values, status: ["Open"] } })}>View all in Investigate</button>
        </header>
        <EventList events={openEv.slice(0, 6)} onPick={(e) => ctx.go("investigate", { ...filters, text: e.id })} />
      </section>
    </>
  );
}

export function EventList({ events, onPick }: { events: OpEvent[]; onPick: (e: OpEvent) => void }) {
  if (!events.length) return <p className="muted pad">No events in scope.</p>;
  return (
    <ul className="evlist">
      {events.map((e) => (
        <li key={e.id}>
          <button onClick={() => onPick(e)}>
            <SevBadge s={e.severity} />
            <span className="mono">{e.id}</span>
            <span className="grow"><strong>{e.type}</strong> on {e.category}, line {e.line}</span>
            <span className="muted mono">{fmtTs(e.ts)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Production({ ctx }: { ctx: Ctx }) {
  const { filters } = ctx;
  const rows = filterProd(filters);
  const events = filterEvents(filters);
  const lines = lineAttainment(rows);
  const noDay = filterProd({ ...filters, values: { ...filters.values, day: undefined } });
  const pts = byDay(noDay, events);
  const lineIds = LINES.filter((l) => noDay.some((r) => r.line === l.id)).map((l) => l.id);
  const att = (line: string, day: string) => {
    const t = totals(noDay.filter((r) => r.line === line && r.day === day));
    return t.attainment;
  };
  return (
    <>
      <div className="grid-2">
        <section className="panel">
          <header className="panel-h"><h2>OEE and attainment by day</h2></header>
          <LineChart
            days={DAY_LIST}
            series={[
              { name: "OEE", color: "#30862D", values: pts.map((p) => p.oee) },
              { name: "Plan attainment", color: "#2874A6", values: pts.map((p) => p.attainment) },
            ]}
            format={(n) => fmtPct(n, 0)}
            selected={filters.values.day ?? []}
            onDay={dayToggle(ctx)}
          />
        </section>
        <section className="panel">
          <header className="panel-h"><h2>Attainment heatmap</h2><span className="hint">Line by day, click to drill in</span></header>
          <Heatmap
            rows={lineIds}
            cols={DAY_LIST}
            value={att}
            label={(v) => (v ? `${Math.round(v * 100)}` : "")}
            color={(v) => (v === 0 ? "#F3F5F3" : v < 0.85 ? "#B43A35" : v < 0.92 ? "#E2A857" : v < 0.97 ? "#BFE0B9" : "#8FCB88")}
            onCell={(l, d) => ctx.go("investigate", { ...filters, values: { ...filters.values, line: [l], day: [d] } })}
            isSelected={(l, d) => !!filters.values.line?.includes(l) && !!filters.values.day?.includes(d)}
          />
        </section>
      </div>
      <section className="panel">
        <header className="panel-h"><h2>Line performance</h2><span className="hint">{filters.values.day?.length ? `Scoped to ${filters.values.day.map(fmtDay).join(", ")}` : "All 14 days"}</span></header>
        <table className="tbl">
          <thead>
            <tr><th>Line</th><th>Plant</th><th>Category</th><th className="num">Output</th><th className="num">Attainment</th><th className="num">OEE</th><th className="num">Availability</th><th className="num">FPY</th><th className="num">Downtime</th><th /></tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.line.id}>
                <td className="mono"><strong>{l.line.id}</strong></td>
                <td>{l.line.plant}</td>
                <td>{l.line.category}</td>
                <td className="num">{fmtInt(l.output)}</td>
                <td className="num"><span className={l.attainment < 0.94 ? "warn-t" : ""}>{fmtPct(l.attainment)}</span></td>
                <td className="num">{fmtPct(l.oee)}</td>
                <td className="num">{fmtPct(l.availability)}</td>
                <td className="num">{fmtPct(l.fpy)}</td>
                <td className="num">{(l.downtimeMin / 60).toFixed(1)} h</td>
                <td><button className="link" onClick={() => ctx.go("investigate", setOnly(filters, "line", l.line.id))}>Investigate</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

export function Quality({ ctx }: { ctx: Ctx }) {
  const { filters } = ctx;
  const noDay = filterProd({ ...filters, values: { ...filters.values, day: undefined } });
  const events = filterEvents(filters);
  const holds = events.filter((e) => e.type === "Quality hold");
  const pts = byDay(noDay, events);
  const rollup = categoryRollup(filterProd(filters), events).sort((a, b) => a.fpy - b.fpy);
  const t = totals(filterProd(filters));
  const imp = impact(holds);
  return (
    <>
      <section className="kpis k3">
        <Kpi label="First pass yield" value={fmtPct(t.fpy)} sub="Target 98.0%" series={pts.map((p) => p.fpy)} tone={t.fpy < 0.975 ? "warn" : "ok"} />
        <Kpi label="Quality holds" value={String(holds.length)} sub={`${holds.filter((h) => h.status === "Open").length} open`} series={pts.map((p) => DATA.events.filter((e) => e.day === p.day && e.type === "Quality hold").length)} tone={holds.some((h) => h.severity === "Critical") ? "crit" : "ok"} />
        <Kpi label="Revenue at risk (est.)" value={fmtMoney(imp.revenue)} sub={`${fmtInt(imp.unitsLost)} units held or lost`} series={pts.map((p) => p.fpy)} />
      </section>
      <div className="grid-2">
        <section className="panel">
          <header className="panel-h"><h2>First pass yield trend</h2></header>
          <LineChart days={DAY_LIST} series={[{ name: "FPY", color: "#30862D", values: pts.map((p) => p.fpy) }]} format={(n) => fmtPct(n)} selected={filters.values.day ?? []} onDay={dayToggle(ctx)} />
        </section>
        <section className="panel">
          <header className="panel-h"><h2>Yield by category</h2><span className="hint">Lowest first</span></header>
          <table className="tbl">
            <thead><tr><th>Category</th><th className="num">FPY</th><th className="num">Rejected</th><th /></tr></thead>
            <tbody>
              {rollup.map((r) => (
                <tr key={r.category}>
                  <td>{r.category}</td>
                  <td className="num"><span className={r.fpy < 0.975 ? "warn-t" : ""}>{fmtPct(r.fpy, 2)}</span></td>
                  <td className="num">{fmtInt(r.output - r.good)}</td>
                  <td><button className="link" onClick={() => ctx.go("investigate", { ...filters, values: { ...filters.values, category: [r.category], type: ["Quality hold"] } })}>Holds</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      <section className="panel">
        <header className="panel-h"><h2>Recent quality holds</h2></header>
        <EventList events={holds.slice(0, 8)} onPick={(e) => ctx.go("investigate", { ...filters, text: e.id })} />
      </section>
    </>
  );
}

export function Inventory({ ctx }: { ctx: Ctx }) {
  const { filters } = ctx;
  const mats = DATA.materials
    .filter((m) => !filters.values.plant?.length || filters.values.plant.includes(m.plant))
    .filter((m) => !filters.values.category?.length || m.categories.some((c) => filters.values.category!.includes(c)))
    .map((m) => {
      const cover = m.onHand / m.dailyUse;
      const shortages = DATA.events.filter(
        (e) => e.type === "Material shortage" && e.plant === m.plant && m.categories.includes(e.category) && e.status === "Open",
      ).length;
      const risk = cover < m.leadDays ? "Critical" : cover < m.leadDays * 1.5 ? "Medium" : "Low";
      return { m, cover, shortages, risk };
    })
    .sort((a, b) => a.cover - a.m.leadDays - (b.cover - b.m.leadDays));
  return (
    <section className="panel">
      <header className="panel-h"><h2>Material cover</h2><span className="hint">Days of cover compared with supplier lead time</span></header>
      <table className="tbl">
        <thead>
          <tr><th>Material</th><th>Plant</th><th className="num">On hand</th><th className="num">Daily use</th><th>Cover vs lead time</th><th className="num">Open shortages</th><th>Risk</th><th /></tr>
        </thead>
        <tbody>
          {mats.map(({ m, cover, shortages, risk }) => (
            <tr key={m.id}>
              <td><strong>{m.name}</strong><div className="muted mono">{m.id}</div></td>
              <td>{m.plant}</td>
              <td className="num">{fmtInt(m.onHand)} {m.unit}</td>
              <td className="num">{fmtInt(m.dailyUse)} {m.unit}</td>
              <td>
                <div className="cover">
                  <i style={{ width: `${Math.min(100, (cover / (m.leadDays * 2)) * 100)}%`, background: risk === "Critical" ? "#B43A35" : risk === "Medium" ? "#C47A12" : "#30862D" }} />
                  <b style={{ left: "50%" }} title="Lead time" />
                </div>
                <div className="muted">{cover.toFixed(1)} days cover, {m.leadDays} day lead time</div>
              </td>
              <td className="num">{shortages}</td>
              <td><SevBadge s={risk} /></td>
              <td><button className="link" onClick={() => ctx.go("investigate", { ...filters, values: { ...filters.values, plant: [m.plant], type: ["Material shortage"] } })}>Shortage events</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!mats.length && <p className="muted pad">No materials match the current scope.</p>}
    </section>
  );
}
