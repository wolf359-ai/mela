export type Severity = "Critical" | "High" | "Medium" | "Low";
export type EventType =
  | "Unplanned downtime"
  | "Quality hold"
  | "Material shortage"
  | "Sensor drift"
  | "Changeover overrun";
export type Shift = "Day" | "Evening" | "Night";

export interface Line {
  id: string;
  plant: string;
  category: string;
  capacity: number;
  perf: number;
  fpy: number;
  unitValue: number;
}

export interface ProdRow {
  day: string;
  line: string;
  plant: string;
  category: string;
  planned: number;
  output: number;
  good: number;
  downtimeMin: number;
  perf: number;
}

export interface OpEvent {
  id: string;
  ts: number;
  day: string;
  hour: number;
  line: string;
  plant: string;
  category: string;
  batch: string;
  type: EventType;
  severity: Severity;
  shift: Shift;
  durationMin: number;
  unitsLost: number;
  status: "Open" | "Resolved";
  note: string;
}

export interface Material {
  id: string;
  name: string;
  plant: string;
  onHand: number;
  dailyUse: number;
  unit: string;
  leadDays: number;
  categories: string[];
}

export const CATEGORIES = [
  "Cleaning and Laundry",
  "Home Fragrance",
  "Beauty",
  "Personal Care",
  "Supplements",
  "Healthy Foods and Drinks",
  "Essential Oils",
] as const;

export const LINES: Line[] = [
  { id: "A-03", plant: "Plant 01", category: "Cleaning and Laundry", capacity: 7200, perf: 0.95, fpy: 0.972, unitValue: 9.4 },
  { id: "A-04", plant: "Plant 01", category: "Cleaning and Laundry", capacity: 5400, perf: 0.96, fpy: 0.981, unitValue: 8.2 },
  { id: "B-01", plant: "Plant 02", category: "Home Fragrance", capacity: 4800, perf: 0.95, fpy: 0.975, unitValue: 12.6 },
  { id: "B-04", plant: "Plant 02", category: "Beauty", capacity: 4200, perf: 0.96, fpy: 0.983, unitValue: 21.5 },
  { id: "B-06", plant: "Plant 02", category: "Personal Care", capacity: 4600, perf: 0.96, fpy: 0.985, unitValue: 14.8 },
  { id: "C-02", plant: "Plant 03", category: "Supplements", capacity: 6100, perf: 0.97, fpy: 0.989, unitValue: 24.1 },
  { id: "C-05", plant: "Plant 03", category: "Healthy Foods and Drinks", capacity: 3900, perf: 0.97, fpy: 0.99, unitValue: 17.3 },
  { id: "C-07", plant: "Plant 03", category: "Essential Oils", capacity: 2800, perf: 0.97, fpy: 0.992, unitValue: 28.9 },
];

export const PLANTS = ["Plant 01", "Plant 02", "Plant 03"];
export const SEVERITIES: Severity[] = ["Critical", "High", "Medium", "Low"];
export const TYPES: EventType[] = [
  "Unplanned downtime",
  "Quality hold",
  "Material shortage",
  "Sensor drift",
  "Changeover overrun",
];
export const SHIFTS: Shift[] = ["Day", "Evening", "Night"];

export const RUN_MIN_PER_DAY = 1260;
export const DAYS = 14;
const END_DATE = Date.UTC(2026, 10, 1);

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function isoDay(index: number): string {
  return new Date(END_DATE - (DAYS - 1 - index) * 86400000).toISOString().slice(0, 10);
}

export const DAY_LIST: string[] = Array.from({ length: DAYS }, (_, i) => isoDay(i));

export function shiftOf(hour: number): Shift {
  if (hour >= 6 && hour < 14) return "Day";
  if (hour >= 14 && hour < 22) return "Evening";
  return "Night";
}

const NOTES: Record<EventType, string[]> = {
  "Unplanned downtime": [
    "Filler head 3 stopped on pressure fault",
    "Conveyor jam at capper infeed",
    "Pump seal leak, line halted for repair",
    "Labeler servo fault cleared after reset",
  ],
  "Quality hold": [
    "Viscosity outside spec at in-process check",
    "Fill weight drift flagged by checkweigher",
    "Cap torque below tolerance on sampled units",
    "Fragrance concentration high on retain sample",
  ],
  "Material shortage": [
    "Primary bottle shipment delayed",
    "Surfactant concentrate below safety stock",
    "Label stock short for scheduled batch",
    "Carton blanks held at receiving inspection",
  ],
  "Sensor drift": [
    "Inline flow meter drifting against reference",
    "Temperature probe offset on mixing tank",
    "Level sensor intermittent readings",
    "Checkweigher calibration out of window",
  ],
  "Changeover overrun": [
    "Changeover exceeded standard by 35 minutes",
    "Sanitation verification repeated",
    "Format parts staged late",
    "Allergen clean-down extended",
  ],
};

interface Dataset {
  production: ProdRow[];
  events: OpEvent[];
  materials: Material[];
}

function build(): Dataset {
  const rnd = mulberry32(20261101);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)];
  const events: OpEvent[] = [];
  let eventSeq = 1000;
  let batchSeq = 2000;

  const rates: Record<string, number> = {
    "A-03": 2.0, "A-04": 1.2, "B-01": 1.4, "B-04": 1.0, "B-06": 0.9, "C-02": 0.9, "C-05": 0.7, "C-07": 0.6,
  };

  const addEvent = (
    dayIdx: number,
    line: Line,
    hour: number,
    type: EventType,
    severity: Severity,
    status: "Open" | "Resolved",
    batch: string,
    durationMin: number,
    note: string,
  ) => {
    const ts = END_DATE - (DAYS - 1 - dayIdx) * 86400000 + hour * 3600000 + Math.floor(rnd() * 3000000);
    const share = severity === "Critical" ? 0.9 : severity === "High" ? 0.6 : severity === "Medium" ? 0.3 : 0.1;
    const rate = (line.capacity * line.perf) / RUN_MIN_PER_DAY;
    const lost = Math.round(
      type === "Quality hold" || type === "Sensor drift"
        ? durationMin * rate * share * 0.6 + line.capacity * 0.01 * share
        : durationMin * rate * (type === "Material shortage" ? 0.7 : 1),
    );
    events.push({
      id: `EVT-${eventSeq++}`,
      ts,
      day: isoDay(dayIdx),
      hour,
      line: line.id,
      plant: line.plant,
      category: line.category,
      batch,
      type,
      severity,
      shift: shiftOf(hour),
      durationMin,
      unitsLost: lost,
      status,
      note,
    });
  };

  for (let d = 0; d < DAYS; d++) {
    for (const line of LINES) {
      const base = rates[line.id];
      let n = 0;
      for (let p = 1, lim = Math.exp(-base); (p *= rnd()) > lim; ) n++;
      for (let k = 0; k < n; k++) {
        const type = pick(TYPES);
        const r = rnd();
        const severity: Severity = r < 0.06 ? "Critical" : r < 0.26 ? "High" : r < 0.62 ? "Medium" : "Low";
        const hour = Math.floor(rnd() * 24);
        const dur = Math.round(
          type === "Unplanned downtime" ? 15 + rnd() * 70 : type === "Material shortage" ? 20 + rnd() * 90 : 10 + rnd() * 45,
        );
        const status = d >= DAYS - 2 && rnd() < 0.25 ? "Open" : "Resolved";
        addEvent(d, line, hour, type, severity, status, `DEMO-${batchSeq + d * 3 + Math.floor(rnd() * 3)}`, dur, pick(NOTES[type]));
      }
    }
  }

  const a03 = LINES[0];
  const cluster: [number, number, EventType, Severity, string][] = [
    [11, 16, "Sensor drift", "Medium", "Inline flow meter drifting against reference"],
    [11, 18, "Quality hold", "High", "Viscosity outside spec at in-process check"],
    [12, 15, "Sensor drift", "High", "Inline flow meter drifting against reference"],
    [12, 17, "Unplanned downtime", "High", "Filler head 3 stopped on pressure fault"],
    [12, 20, "Quality hold", "Critical", "Fill weight drift flagged by checkweigher"],
    [13, 14, "Sensor drift", "High", "Inline flow meter drifting against reference"],
    [13, 16, "Unplanned downtime", "Critical", "Filler head 3 stopped on pressure fault"],
    [13, 17, "Quality hold", "High", "Viscosity outside spec at in-process check"],
    [13, 19, "Changeover overrun", "Medium", "Sanitation verification repeated"],
    [13, 21, "Quality hold", "Critical", "Fill weight drift flagged by checkweigher"],
  ];
  for (const [d, h, t, s, note] of cluster) {
    addEvent(d, a03, h, t, s, d === 13 ? "Open" : "Resolved", "DEMO-2048", 35 + Math.floor(rnd() * 55), note);
  }
  const b01 = LINES[2];
  for (const [d, h, t, s, note] of [
    [12, 9, "Material shortage", "High", "Primary bottle shipment delayed"],
    [13, 10, "Material shortage", "High", "Primary bottle shipment delayed"],
    [13, 12, "Changeover overrun", "Medium", "Format parts staged late"],
  ] as [number, number, EventType, Severity, string][]) {
    addEvent(d, b01, h, t, s, "Open", "DEMO-2051", 60 + Math.floor(rnd() * 40), note);
  }

  events.sort((a, b) => b.ts - a.ts);

  const production: ProdRow[] = [];
  for (let d = 0; d < DAYS; d++) {
    const day = isoDay(d);
    const dow = new Date(day).getUTCDay();
    const dayFactor = dow === 0 ? 0.88 : dow === 6 ? 0.93 : 1;
    for (const line of LINES) {
      const planned = Math.round(line.capacity * dayFactor * (0.96 + rnd() * 0.04));
      const dayEvents = events.filter((e) => e.day === day && e.line === line.id);
      const lost = dayEvents.reduce((s, e) => s + e.unitsLost, 0);
      const downtimeMin = dayEvents
        .filter((e) => e.type === "Unplanned downtime" || e.type === "Material shortage" || e.type === "Changeover overrun")
        .reduce((s, e) => s + e.durationMin, 0);
      const output = Math.max(0, Math.round(planned * (0.985 + rnd() * 0.02) - lost));
      const defectRate = Math.max(
        0,
        1 - line.fpy + dayEvents.filter((e) => e.type === "Quality hold").reduce((s, e) => s + (e.severity === "Critical" ? 0.012 : 0.006), 0) + (rnd() - 0.5) * 0.004,
      );
      production.push({
        day,
        line: line.id,
        plant: line.plant,
        category: line.category,
        planned,
        output,
        good: Math.round(output * (1 - defectRate)),
        downtimeMin,
        perf: Math.min(0.995, line.perf - 0.02 + rnd() * 0.04),
      });
    }
  }

  const materials: Material[] = [
    { id: "MAT-101", name: "HDPE bottles 32 oz", plant: "Plant 02", onHand: 14200, dailyUse: 4700, unit: "units", leadDays: 6, categories: ["Home Fragrance"] },
    { id: "MAT-114", name: "Surfactant concentrate", plant: "Plant 01", onHand: 38000, dailyUse: 7600, unit: "L", leadDays: 5, categories: ["Cleaning and Laundry"] },
    { id: "MAT-120", name: "Pressure-sensitive labels", plant: "Plant 01", onHand: 61000, dailyUse: 12400, unit: "labels", leadDays: 4, categories: ["Cleaning and Laundry"] },
    { id: "MAT-132", name: "Fragrance oil blend", plant: "Plant 02", onHand: 920, dailyUse: 95, unit: "L", leadDays: 10, categories: ["Home Fragrance", "Personal Care"] },
    { id: "MAT-140", name: "Pump dispensers", plant: "Plant 02", onHand: 75000, dailyUse: 8900, unit: "units", leadDays: 7, categories: ["Beauty", "Personal Care"] },
    { id: "MAT-155", name: "Vitamin premix", plant: "Plant 03", onHand: 5200, dailyUse: 410, unit: "kg", leadDays: 12, categories: ["Supplements"] },
    { id: "MAT-163", name: "Amber glass vials", plant: "Plant 03", onHand: 38000, dailyUse: 2700, unit: "units", leadDays: 9, categories: ["Essential Oils"] },
    { id: "MAT-171", name: "Cartons, shipper", plant: "Plant 03", onHand: 30000, dailyUse: 3600, unit: "units", leadDays: 5, categories: ["Healthy Foods and Drinks", "Supplements"] },
  ];

  return { production, events, materials };
}

export const DATA: Dataset = build();
