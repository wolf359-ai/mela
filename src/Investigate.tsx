import { useEffect, useMemo, useState } from "react";
import {
  countBy, fmtInt, fmtMoney, fmtPct, fmtTs, filterEvents, hypotheses, impact, isEmpty, related, setOnly, toggleValue, type Field,
} from "./analytics";
import { DATA, DAY_LIST, LINES, type OpEvent } from "./data";
import { EventTimeline, Heatmap } from "./Charts";
import { SevBadge, type Ctx } from "./Views";

const EXPLORER_FIELDS: { field: Field; label: string }[] = [
  { field: "category", label: "Category" },
  { field: "plant", label: "Plant" },
  { field: "line", label: "Line" },
  { field: "severity", label: "Severity" },
  { field: "type", label: "Event type" },
  { field: "shift", label: "Shift" },
  { field: "status", label: "Status" },
];

type SortKey = "ts" | "severity" | "durationMin" | "unitsLost";
const SEV_RANK: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };

export function Investigate({ ctx }: { ctx: Ctx }) {
  const { filters } = ctx;
  const events = useMemo(() => filterEvents(filters), [filters]);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "ts", dir: -1 });
  const [limit, setLimit] = useState(12);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const sorted = useMemo(() => {
    const arr = [...events];
    arr.sort((a, b) => {
      const d = sort.key === "severity" ? SEV_RANK[a.severity] - SEV_RANK[b.severity] : (a[sort.key] as number) - (b[sort.key] as number);
      return d * sort.dir || b.ts - a.ts;
    });
    return arr;
  }, [events, sort]);

  useEffect(() => setLimit(12), [filters]);

  const selected = sorted.find((e) => e.id === selectedId) ?? sorted[0] ?? null;
  const fixed: Field[] = (["category", "plant", "line", "shift", "type", "severity"] as const).filter(
    (k) => filters.values[k]?.length === 1,
  );
  if (fixed.includes("line")) fixed.push("category", "plant");
  if (fixed.includes("category")) fixed.push("plant");
  const hyps = useMemo(() => hypotheses(events, fixed), [events, fixed.join()]);
  const imp = impact(events);
  const lineIds = LINES.map((l) => l.id);
  const heatCount = (l: string, d: string) => events.filter((e) => e.line === l && e.day === d).length;

  const header = (key: SortKey, label: string, cls = "") => (
    <th className={`${cls} sortable`} onClick={() => setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : -1 }))}>
      {label} {sort.key === key ? (sort.dir === -1 ? "\u25BE" : "\u25B4") : ""}
    </th>
  );

  return (
    <div className="investigate">
      <aside className="explorer" aria-label="Field explorer">
        <h2>Fields</h2>
        <p className="muted small">Counts reflect other active filters. Click a value to add or remove it.</p>
        {EXPLORER_FIELDS.map(({ field, label }) => {
          const counts = countBy(filterEvents(filters, field), field).slice(0, 8);
          const max = Math.max(1, ...counts.map((c) => c[1]));
          return (
            <div className="field" key={field}>
              <h3>{label}</h3>
              {counts.map(([v, n]) => {
                const on = filters.values[field]?.includes(v);
                return (
                  <button key={v} className={`fv${on ? " on" : ""}`} onClick={() => ctx.apply((f) => toggleValue(f, field, v))}>
                    <span className="fv-bar" style={{ width: `${(n / max) * 100}%` }} />
                    <span className="fv-name">{v}</span>
                    <span className="fv-n">{n}</span>
                  </button>
                );
              })}
              {!counts.length && <div className="muted small">No values</div>}
            </div>
          );
        })}
      </aside>

      <div className="inv-main">
        <section className="summary-strip" aria-label="Result summary">
          <div><b>{events.length}</b><span>events matched</span></div>
          <div><b>{imp.open}</b><span>still open</span></div>
          <div><b>{fmtInt(imp.unitsLost)}</b><span>units lost or held</span></div>
          <div><b>{imp.downtimeHours.toFixed(1)} h</b><span>event duration</span></div>
          <div><b>{fmtMoney(imp.revenue)}</b><span>revenue at risk (est.)</span></div>
        </section>

        <section className="panel">
          <header className="panel-h"><h2>Suggested hypotheses</h2><span className="hint">Values over-represented compared with the 14-day baseline</span></header>
          {hyps.length === 0 ? (
            <p className="muted pad">Need at least 4 matched events with a clear concentration. Broaden the query or pick a different scope.</p>
          ) : (
            <div className="hyps">
              {hyps.map((h) => (
                <article key={`${h.field}-${h.value}`} className="hyp">
                  <div className="hyp-top">
                    <span className={`conf ${h.confidence.toLowerCase()}`}>{h.confidence} confidence</span>
                    <span className="mono muted">{h.field}</span>
                  </div>
                  <h3>{h.value}</h3>
                  <p>
                    {h.count} of {events.length} events ({fmtPct(h.share, 0)}) versus {fmtPct(h.baseline, 0)} normally, a lift of {h.lift.toFixed(1)}x.
                  </p>
                  <button className="link" onClick={() => ctx.apply((f) => setOnly(f, h.field, h.value))}>Test: narrow to {h.value}</button>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <header className="panel-h"><h2>Exceptions by line and day</h2><span className="hint">Click a cell to narrow the search</span></header>
          <Heatmap
            rows={lineIds}
            cols={DAY_LIST}
            value={heatCount}
            label={(v) => (v ? String(v) : "")}
            color={(v) => (v === 0 ? "#F3F5F3" : v === 1 ? "#DDEFD9" : v === 2 ? "#BFE0B9" : v <= 4 ? "#E2A857" : "#B43A35")}
            onCell={(l, d) => ctx.apply((f) => ({ ...f, values: { ...f.values, line: [l], day: [d] } }))}
            isSelected={(l, d) => !!filters.values.line?.includes(l) && !!filters.values.day?.includes(d)}
          />
        </section>

        <section className="panel">
          <header className="panel-h"><h2>Events</h2><span className="hint">{events.length} results, sorted by {sort.key}</span></header>
          <table className="tbl events">
            <thead>
              <tr>
                {header("ts", "Time (UTC)")}
                <th>ID</th>
                {header("severity", "Severity")}
                <th>Type</th><th>Line</th><th>Batch</th>
                {header("durationMin", "Min", "num")}
                {header("unitsLost", "Units", "num")}
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {sorted.slice(0, limit).map((e) => (
                <tr key={e.id} className={selected?.id === e.id ? "sel" : ""} onClick={() => setSelectedId(e.id)} tabIndex={0} onKeyDown={(ev) => ev.key === "Enter" && setSelectedId(e.id)}>
                  <td className="mono">{fmtTs(e.ts)}</td>
                  <td className="mono">{e.id}</td>
                  <td><SevBadge s={e.severity} /></td>
                  <td>{e.type}</td>
                  <td>{e.line}</td>
                  <td className="mono">{e.batch}</td>
                  <td className="num">{e.durationMin}</td>
                  <td className="num">{fmtInt(e.unitsLost)}</td>
                  <td>{e.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!events.length && (
            <div className="empty">
              <p>No events match this query.</p>
              {!isEmpty(filters) && <button className="btn" onClick={() => ctx.apply(() => ({ values: {}, text: "" }))}>Clear all filters</button>}
            </div>
          )}
          {sorted.length > limit && (
            <div className="more"><button className="btn ghost" onClick={() => setLimit((l) => l + 12)}>Show 12 more ({sorted.length - limit} remaining)</button></div>
          )}
        </section>
      </div>

      <aside className="detail" aria-label="Event detail">
        {selected ? <Detail e={selected} ctx={ctx} onPick={setSelectedId} /> : <p className="muted pad">Select an event to see its context.</p>}
        <CaseBox ctx={ctx} onPick={(id) => { setSelectedId(id); }} />
      </aside>
    </div>
  );
}

function Detail({ e, ctx, onPick }: { e: OpEvent; ctx: Ctx; onPick: (id: string) => void }) {
  const rel = useMemo(() => related(e), [e]);
  const lineEvents = [e, ...rel.sameLine48h];
  const pinned = ctx.pins.includes(e.id);
  const line = LINES.find((l) => l.id === e.line)!;
  const lineBaseline = DATA.events.filter((x) => x.line === e.line).length / DAY_LIST.length;
  const lineLast48 = rel.sameLine48h.length + 1;
  const signals = [
    { label: "Same batch", n: rel.sameBatch.length, note: `Batch ${e.batch}`, apply: () => ctx.apply((f) => ({ ...f, values: { ...f.values, batch: [e.batch] } })) },
    { label: "Same line within 48 h", n: rel.sameLine48h.length, note: `${lineLast48} events versus ${(lineBaseline * 2).toFixed(1)} expected`, apply: () => ctx.apply((f) => ({ ...f, values: { ...f.values, line: [e.line] } })) },
    { label: `Same line on ${e.shift} shift`, n: rel.sameShiftLine.length, note: `${fmtPct(rel.sameShiftLine.length / Math.max(1, DATA.events.filter((x) => x.line === e.line).length - 1), 0)} of this line's events`, apply: () => ctx.apply((f) => ({ ...f, values: { ...f.values, line: [e.line], shift: [e.shift] } })) },
  ];
  return (
    <section className="panel flush">
      <header className="panel-h">
        <h2>Event {e.id}</h2>
        <button className={`btn ${pinned ? "" : "ghost"}`} onClick={() => ctx.togglePin(e.id)} aria-pressed={pinned}>{pinned ? "Pinned to case" : "Pin to case"}</button>
      </header>
      <div className="pad">
        <div className="detail-top"><SevBadge s={e.severity} /> <strong>{e.type}</strong></div>
        <p>{e.note}</p>
        <dl className="facts">
          <dt>Time</dt><dd className="mono">{fmtTs(e.ts)}</dd>
          <dt>Location</dt><dd>{e.plant}, line {e.line} ({e.category})</dd>
          <dt>Batch</dt><dd className="mono">{e.batch}</dd>
          <dt>Shift</dt><dd>{e.shift}</dd>
          <dt>Duration</dt><dd>{e.durationMin} min</dd>
          <dt>Units lost or held</dt><dd>{fmtInt(e.unitsLost)} ({fmtMoney(e.unitsLost * line.unitValue)} est.)</dd>
          <dt>Status</dt><dd>{e.status}</dd>
        </dl>
        <h3 className="sub">Line {e.line}, 48 hours either side</h3>
        <EventTimeline events={lineEvents} centerTs={e.ts} selectedId={e.id} onPick={onPick} />
        <h3 className="sub">Correlated signals</h3>
        <ul className="signals">
          {signals.map((s) => (
            <li key={s.label}>
              <div><strong>{s.n}</strong> {s.label}<div className="muted small">{s.note}</div></div>
              <button className="link" onClick={s.apply} disabled={!s.n}>Filter</button>
            </li>
          ))}
        </ul>
        {rel.sameBatch.length > 0 && (
          <>
            <h3 className="sub">Other events in {e.batch}</h3>
            <ul className="evlist compact">
              {rel.sameBatch.slice(0, 5).map((x) => (
                <li key={x.id}><button onClick={() => onPick(x.id)}><SevBadge s={x.severity} /><span className="mono">{x.id}</span><span className="grow">{x.type}</span></button></li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

function CaseBox({ ctx, onPick }: { ctx: Ctx; onPick: (id: string) => void }) {
  const pinned = ctx.pins.map((id) => DATA.events.find((e) => e.id === id)).filter((e): e is OpEvent => !!e);
  const [copied, setCopied] = useState(false);
  const imp = impact(pinned);
  const summary = () =>
    [
      "# Mela case summary (synthetic demo data)",
      "",
      `Pinned events: ${pinned.length}; units lost: ${fmtInt(imp.unitsLost)}; est. revenue at risk: ${fmtMoney(imp.revenue)}`,
      "",
      ...pinned.map((e) => `- ${e.id} ${fmtTs(e.ts)} ${e.severity} ${e.type}, line ${e.line}, batch ${e.batch}`),
      "",
      "## Notes",
      ctx.notes || "(none)",
    ].join("\n");
  return (
    <section className="panel flush" id="case">
      <header className="panel-h"><h2>Case workspace</h2><span className="hint">Saved in this browser</span></header>
      <div className="pad">
        {pinned.length === 0 ? (
          <p className="muted small">Pin events as you investigate. They collect here with their combined impact.</p>
        ) : (
          <>
            <ul className="evlist compact">
              {pinned.map((e) => (
                <li key={e.id}>
                  <button onClick={() => onPick(e.id)}><SevBadge s={e.severity} /><span className="mono">{e.id}</span><span className="grow">{e.type}</span></button>
                </li>
              ))}
            </ul>
            <p className="small">Combined: {fmtInt(imp.unitsLost)} units, {imp.downtimeHours.toFixed(1)} h, {fmtMoney(imp.revenue)} est.</p>
          </>
        )}
        <label className="small" htmlFor="case-notes">Findings and next steps</label>
        <textarea id="case-notes" value={ctx.notes} onChange={(ev) => ctx.setNotes(ev.target.value)} rows={4} placeholder="What did you find? What should happen next?" />
        <button
          className="btn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(summary());
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copied" : "Copy case summary"}
        </button>
      </div>
    </section>
  );
}
