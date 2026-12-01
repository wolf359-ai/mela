import { useCallback, useEffect, useMemo, useState } from "react";
import {
  EMPTY_FILTERS, FIELDS, clearField, fmtDay, filterEvents, isEmpty, parseQuery, serializeQuery, type Field, type Filters,
} from "./analytics";
import { DAY_LIST } from "./data";
import { Inventory, Overview, Production, Quality, type Ctx, type View } from "./Views";
import { Investigate } from "./Investigate";

const NAV: { id: View; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "production", label: "Production" },
  { id: "quality", label: "Quality" },
  { id: "inventory", label: "Inventory" },
  { id: "investigate", label: "Investigate" },
];

const SUGGESTIONS = [
  { label: "Critical issues on Evening shift", q: "severity=Critical,High shift=Evening" },
  { label: "Open quality holds", q: 'type="Quality hold" status=Open' },
  { label: "Cleaning and Laundry line A-03", q: 'category="Cleaning and Laundry" line=A-03' },
  { label: "Material shortages", q: 'type="Material shortage"' },
  { label: "Batch DEMO-2048", q: "batch=DEMO-2048" },
];

function readHash(): { view: View; filters: Filters } {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [v, q = ""] = raw.split("?");
  const view = NAV.some((n) => n.id === v) ? (v as View) : "overview";
  return { view, filters: q ? parseQuery(decodeURIComponent(q)) : EMPTY_FILTERS };
}

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function describe(f: Filters): string {
  if (isEmpty(f)) return "Showing everything: all product lines, plants and days in the last 14 days.";
  const parts: string[] = [];
  const v = f.values;
  const list = (k: Field) => v[k]?.map((x) => (k === "day" ? fmtDay(x) : x)).join(" or ");
  if (v.severity?.length) parts.push(`${list("severity")} severity`);
  if (v.type?.length) parts.push(`${list("type")} events`);
  else parts.push("events and production");
  if (v.category?.length) parts.push(`in ${list("category")}`);
  if (v.plant?.length) parts.push(`at ${list("plant")}`);
  if (v.line?.length) parts.push(`on line ${list("line")}`);
  if (v.batch?.length) parts.push(`for batch ${list("batch")}`);
  if (v.shift?.length) parts.push(`during the ${list("shift")} shift`);
  if (v.status?.length) parts.push(`that are ${list("status")?.toLowerCase()}`);
  if (v.day?.length) parts.push(`on ${list("day")}`);
  if (f.text) parts.push(`mentioning "${f.text}"`);
  return `Showing ${parts.join(" ")}.`;
}

const TRAIL_ORDER: Field[] = ["category", "plant", "line", "batch"];

export default function App() {
  const initial = useMemo(readHash, []);
  const [view, setView] = useState<View>(initial.view);
  const [filters, setFilters] = useState<Filters>(initial.filters);
  const [draft, setDraft] = useState(serializeQuery(initial.filters));
  const [history, setHistory] = useState<string[]>(() => load("mela.history", []));
  const [pins, setPins] = useState<string[]>(() => load("mela.pins", []));
  const [notes, setNotes] = useState<string>(() => load("mela.notes", ""));

  useEffect(() => localStorage.setItem("mela.pins", JSON.stringify(pins)), [pins]);
  useEffect(() => localStorage.setItem("mela.notes", JSON.stringify(notes)), [notes]);
  useEffect(() => localStorage.setItem("mela.history", JSON.stringify(history)), [history]);

  useEffect(() => {
    const q = serializeQuery(filters);
    const next = `#/${view}${q ? `?${encodeURIComponent(q)}` : ""}`;
    if (window.location.hash !== next) window.history.replaceState(null, "", next);
    setDraft(q);
  }, [view, filters]);

  useEffect(() => {
    const onHash = () => {
      const h = readHash();
      setView(h.view);
      setFilters(h.filters);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const apply = useCallback((fn: (f: Filters) => Filters) => setFilters(fn), []);
  const go = useCallback((v: View, next?: Filters) => {
    setView(v);
    if (next) setFilters(next);
    window.scrollTo({ top: 0 });
  }, []);
  const togglePin = useCallback((id: string) => setPins((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])), []);

  const ctx: Ctx = { filters, apply, go, pins, togglePin, notes, setNotes };

  const submit = (q: string) => {
    const f = parseQuery(q);
    setFilters(f);
    setDraft(serializeQuery(f));
    const norm = serializeQuery(f);
    if (norm) setHistory((h) => [norm, ...h.filter((x) => x !== norm)].slice(0, 6));
    if (view !== "investigate" && norm) setView("investigate");
  };

  const chips: { field: Field | "text"; value: string; label: string }[] = [];
  for (const k of FIELDS) {
    for (const v of filters.values[k] ?? []) chips.push({ field: k, value: v, label: `${k}: ${k === "day" ? fmtDay(v) : v}` });
  }
  if (filters.text) chips.push({ field: "text", value: filters.text, label: `text: ${filters.text}` });

  const trail = TRAIL_ORDER.filter((k) => filters.values[k]?.length);
  const matched = filterEvents(filters).length;

  return (
    <div className="app">
      <header className="top">
        <img src="/melaleuca-logo-reverse.svg" alt="Melaleuca" className="logo" />
        <div className="product">Mela <span>Operations Intelligence</span></div>
        <div className="spacer" />
        <span className="demo-badge">Synthetic demo data</span>
      </header>

      <nav className="rail" aria-label="Primary">
        <ul>
          {NAV.map((n) => (
            <li key={n.id}>
              <button className={view === n.id ? "active" : ""} onClick={() => go(n.id)} aria-current={view === n.id ? "page" : undefined}>
                {n.label}
              </button>
            </li>
          ))}
        </ul>
        <div className="rail-section">Case workspace</div>
        <button
          className="rail-case"
          onClick={() => {
            go("investigate");
            setTimeout(() => document.getElementById("case")?.scrollIntoView({ behavior: "smooth" }), 50);
          }}
        >
          Pinned events <b>{pins.length}</b>
        </button>
        {pins.length > 0 && <button className="rail-link" onClick={() => setPins([])}>Clear pins</button>}
      </nav>

      <main className="main">
        <nav className="trail" aria-label="Investigation trail">
          <button onClick={() => setFilters(EMPTY_FILTERS)}>Enterprise</button>
          {trail.map((k, i) => (
            <span key={k}>
              <i>/</i>
              <button
                onClick={() => setFilters((f) => TRAIL_ORDER.slice(i + 1).reduce((acc, kk) => clearField(acc, kk), { ...f, text: "" }))}
              >
                {filters.values[k]!.join(", ")}
              </button>
            </span>
          ))}
        </nav>

        <form className="query" onSubmit={(e) => { e.preventDefault(); submit(draft); }} role="search">
          <label htmlFor="q" className="sr">Search query</label>
          <span className="prompt">search</span>
          <input
            id="q"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder='category="Home Fragrance" severity=High,Critical shift=Evening'
            spellCheck={false}
            autoComplete="off"
          />
          <button type="submit" className="btn">Run</button>
          {!isEmpty(filters) && <button type="button" className="btn ghost-dark" onClick={() => { setFilters(EMPTY_FILTERS); }}>Reset</button>}
        </form>
        <div className="explain">
          <span>{describe(filters)}</span>
          <span className="muted"> {matched} matching events. Fields: {FIELDS.join(", ")}.</span>
        </div>
        <div className="suggest">
          <span className="muted small">Try:</span>
          {SUGGESTIONS.map((s) => (
            <button key={s.label} className="chip ghost" onClick={() => submit(s.q)}>{s.label}</button>
          ))}
          {history.length > 0 && <span className="muted small hist">Recent:</span>}
          {history.slice(0, 3).map((h) => (
            <button key={h} className="chip ghost mono" onClick={() => submit(h)}>{h.length > 34 ? `${h.slice(0, 34)}...` : h}</button>
          ))}
        </div>
        {chips.length > 0 && (
          <div className="chips" aria-label="Active filters">
            {chips.map((c) => (
              <span key={`${c.field}-${c.value}`} className="chip">
                {c.label}
                <button
                  aria-label={`Remove ${c.label}`}
                  onClick={() => {
                    if (c.field === "text") setFilters((f) => ({ ...f, text: "" }));
                    else
                      setFilters((f) => ({
                        ...f,
                        values: { ...f.values, [c.field]: (f.values[c.field as Field] ?? []).filter((x) => x !== c.value) },
                      }));
                  }}
                >
                  x
                </button>
              </span>
            ))}
            <button className="link" onClick={() => setFilters(EMPTY_FILTERS)}>Clear all</button>
          </div>
        )}

        <div className="view" data-days={DAY_LIST.length}>
          {view === "overview" && <Overview ctx={ctx} />}
          {view === "production" && <Production ctx={ctx} />}
          {view === "quality" && <Quality ctx={ctx} />}
          {view === "inventory" && <Inventory ctx={ctx} />}
          {view === "investigate" && <Investigate ctx={ctx} />}
        </div>
      </main>
    </div>
  );
}
