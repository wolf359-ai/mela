import { DATA, DAY_LIST, LINES, RUN_MIN_PER_DAY, type OpEvent, type ProdRow } from "./data";

export const FIELDS = ["category", "plant", "line", "severity", "type", "shift", "status", "batch", "day"] as const;
export type Field = (typeof FIELDS)[number];

export interface Filters {
  values: Partial<Record<Field, string[]>>;
  text: string;
}

export const EMPTY_FILTERS: Filters = { values: {}, text: "" };

export function isEmpty(f: Filters): boolean {
  return !f.text && FIELDS.every((k) => !f.values[k]?.length);
}

export function toggleValue(f: Filters, field: Field, value: string): Filters {
  const cur = f.values[field] ?? [];
  const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
  return { ...f, values: { ...f.values, [field]: next } };
}

export function setOnly(f: Filters, field: Field, value: string): Filters {
  return { ...f, values: { ...f.values, [field]: [value] } };
}

export function clearField(f: Filters, field: Field): Filters {
  const values = { ...f.values };
  delete values[field];
  return { ...f, values };
}

export function matchesEvent(e: OpEvent, f: Filters, skip?: Field): boolean {
  for (const k of FIELDS) {
    if (k === skip) continue;
    const want = f.values[k];
    if (want?.length && !want.includes(String(e[k]))) return false;
  }
  if (f.text) {
    const t = f.text.toLowerCase();
    if (!`${e.id} ${e.batch} ${e.note} ${e.line} ${e.type}`.toLowerCase().includes(t)) return false;
  }
  return true;
}

export function matchesProd(r: ProdRow, f: Filters): boolean {
  for (const k of ["category", "plant", "line", "day"] as const) {
    const want = f.values[k];
    if (want?.length && !want.includes(r[k])) return false;
  }
  return true;
}

export function filterEvents(f: Filters, skip?: Field): OpEvent[] {
  return DATA.events.filter((e) => matchesEvent(e, f, skip));
}

export function filterProd(f: Filters): ProdRow[] {
  return DATA.production.filter((r) => matchesProd(r, f));
}

export interface Totals {
  planned: number;
  output: number;
  good: number;
  downtimeMin: number;
  lineDays: number;
  oee: number;
  fpy: number;
  attainment: number;
  availability: number;
}

export function totals(rows: ProdRow[]): Totals {
  let planned = 0, output = 0, good = 0, downtimeMin = 0, perfW = 0;
  for (const r of rows) {
    planned += r.planned;
    output += r.output;
    good += r.good;
    downtimeMin += r.downtimeMin;
    perfW += r.perf * r.planned;
  }
  const lineDays = rows.length;
  const availability = lineDays ? Math.max(0, 1 - downtimeMin / (lineDays * RUN_MIN_PER_DAY)) : 0;
  const perf = planned ? perfW / planned : 0;
  const fpy = output ? good / output : 0;
  return {
    planned,
    output,
    good,
    downtimeMin,
    lineDays,
    availability,
    fpy,
    attainment: planned ? output / planned : 0,
    oee: availability * perf * fpy,
  };
}

export interface DayPoint {
  day: string;
  planned: number;
  output: number;
  oee: number;
  fpy: number;
  attainment: number;
  events: number;
}

export function byDay(rows: ProdRow[], events: OpEvent[]): DayPoint[] {
  return DAY_LIST.map((day) => {
    const t = totals(rows.filter((r) => r.day === day));
    return {
      day,
      planned: t.planned,
      output: t.output,
      oee: t.oee,
      fpy: t.fpy,
      attainment: t.attainment,
      events: events.filter((e) => e.day === day).length,
    };
  });
}

export function countBy(events: OpEvent[], field: Field): [string, number][] {
  const m = new Map<string, number>();
  for (const e of events) {
    const v = String(e[field]);
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export interface Hypothesis {
  field: Field;
  value: string;
  count: number;
  share: number;
  baseline: number;
  lift: number;
  confidence: "High" | "Medium" | "Low";
}

export function hypotheses(filtered: OpEvent[], skipFields: Field[], baselineEvents: OpEvent[] = DATA.events): Hypothesis[] {
  if (filtered.length < 4) return [];
  const all = baselineEvents;
  const out: Hypothesis[] = [];
  for (const field of ["shift", "type", "line", "plant", "category", "severity"] as const) {
    if (skipFields.includes(field)) continue;
    const base = new Map(countBy(all, field));
    for (const [value, count] of countBy(filtered, field)) {
      const share = count / filtered.length;
      const baseline = (base.get(value) ?? 0) / all.length;
      if (!baseline || count < 3) continue;
      const lift = share / baseline;
      if (lift < 1.4) continue;
      const confidence = count >= 8 && lift >= 2 ? "High" : count >= 5 ? "Medium" : "Low";
      out.push({ field, value, count, share, baseline, lift, confidence });
    }
  }
  return out.sort((a, b) => b.lift * Math.log(b.count + 1) - a.lift * Math.log(a.count + 1)).slice(0, 4);
}

export function impact(events: OpEvent[]) {
  const valueOf = (line: string) => LINES.find((l) => l.id === line)?.unitValue ?? 0;
  const unitsLost = events.reduce((s, e) => s + e.unitsLost, 0);
  const downtimeHours = events.reduce((s, e) => s + e.durationMin, 0) / 60;
  const revenue = events.reduce((s, e) => s + e.unitsLost * valueOf(e.line), 0);
  const open = events.filter((e) => e.status === "Open").length;
  return { unitsLost, downtimeHours, revenue, open };
}

export function related(e: OpEvent): { sameBatch: OpEvent[]; sameLine48h: OpEvent[]; sameShiftLine: OpEvent[] } {
  const sameBatch = DATA.events.filter((x) => x.batch === e.batch && x.id !== e.id);
  const sameLine48h = DATA.events.filter(
    (x) => x.line === e.line && x.id !== e.id && Math.abs(x.ts - e.ts) <= 48 * 3600000,
  );
  const sameShiftLine = DATA.events.filter((x) => x.line === e.line && x.shift === e.shift && x.id !== e.id);
  return { sameBatch, sameLine48h, sameShiftLine };
}

export function lineAttainment(rows: ProdRow[]) {
  return LINES.map((l) => {
    const t = totals(rows.filter((r) => r.line === l.id));
    return { line: l, ...t };
  }).filter((x) => x.lineDays > 0);
}

export function categoryRollup(rows: ProdRow[], events: OpEvent[]) {
  const cats = [...new Set(LINES.map((l) => l.category))];
  return cats
    .map((category) => {
      const t = totals(rows.filter((r) => r.category === category));
      const ev = events.filter((e) => e.category === category);
      const series = DAY_LIST.map((d) => totals(rows.filter((r) => r.category === category && r.day === d)).attainment);
      return { category, ...t, events: ev.length, series };
    })
    .filter((x) => x.lineDays > 0)
    .sort((a, b) => a.attainment - b.attainment);
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");
export const fmtPct = (n: number, d = 1) => `${(n * 100).toFixed(d)}%`;
export const fmtMoney = (n: number) =>
  n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`;
export const fmtDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const fmtTs = (ts: number) => new Date(ts).toISOString().replace("T", " ").slice(0, 16) + "Z";

export function serializeQuery(f: Filters): string {
  const parts: string[] = [];
  for (const k of FIELDS) {
    const v = f.values[k];
    if (v?.length) parts.push(`${k}=${v.map((x) => (/\s/.test(x) ? `"${x}"` : x)).join(",")}`);
  }
  if (f.text) parts.push(/\s/.test(f.text) ? `"${f.text}"` : f.text);
  return parts.join(" ");
}

function canonical(field: Field, raw: string): string {
  const lower = raw.toLowerCase();
  const pool = new Set<string>();
  for (const e of DATA.events) pool.add(String(e[field]));
  if (field === "category") LINES.forEach((l) => pool.add(l.category));
  if (field === "day") DAY_LIST.forEach((d) => pool.add(d));
  for (const p of pool) if (p.toLowerCase() === lower) return p;
  for (const p of pool) if (p.toLowerCase().startsWith(lower)) return p;
  return raw;
}

export function parseQuery(q: string): Filters {
  const tokens = q.match(/(?:[^\s"]+="[^"]*"(?:,[^\s]*)?|"[^"]*"|\S+)/g) ?? [];
  const values: Filters["values"] = {};
  const text: string[] = [];
  for (const tok of tokens) {
    const m = tok.match(/^(\w+)=(.+)$/);
    if (m && (FIELDS as readonly string[]).includes(m[1].toLowerCase())) {
      const field = m[1].toLowerCase() as Field;
      const vals = m[2]
        .match(/"[^"]*"|[^,]+/g)!
        .map((v) => canonical(field, v.replace(/^"|"$/g, "").trim()))
        .filter(Boolean);
      values[field] = [...(values[field] ?? []), ...vals];
    } else {
      text.push(tok.replace(/^"|"$/g, ""));
    }
  }
  return { values, text: text.join(" ") };
}
