/** The clocks of an FMI 3.0 FMU and the variables that are clocked by them. No vscode import, so tests can load it. */

export interface ClockAttributes {
  intervalVariability?: string;
  intervalDecimal?: string;
  shiftDecimal?: string;
  intervalCounter?: string;
  shiftCounter?: string;
  resolution?: string;
  supportsFraction?: string;
  priority?: string;
}

export const CLOCK_ATTRIBUTES = [
  "intervalVariability",
  "intervalDecimal",
  "shiftDecimal",
  "intervalCounter",
  "shiftCounter",
  "resolution",
  "supportsFraction",
  "priority",
] as const;

/** The clock attributes that are set (the `<Clock .../>` element of FMI 3.0). */
export function clockAttributes(attrs: Record<string, string>): ClockAttributes {
  const result: ClockAttributes = {};
  for (const key of CLOCK_ATTRIBUTES) {
    if (attrs[key] !== undefined && attrs[key] !== "") result[key] = attrs[key];
  }
  return result;
}

/** The valueReferences of the `clocks="1001 1002"` attribute. */
export function parseClockRefs(value: string | undefined): string[] | undefined {
  const refs = (value ?? "").split(/\s+/).filter(Boolean);
  return refs.length ? refs : undefined;
}

interface ClockVariable {
  name: string;
  valueReference: string;
  type: string;
  causality?: string;
  clock?: ClockAttributes;
  clocks?: string[];
}

export interface ClockInfo {
  name: string;
  valueReference: string;
  causality: string;
  attributes: ClockAttributes;
  /** Clocks listed in this clock's own `clocks` attribute (names; `vr<N>` if there is no such clock). */
  relatedClocks: string[];
  /** Variables whose `clocks` attribute contains this clock. */
  members: { name: string; causality: string }[];
}

/** The interval as shown: a decimal (`1.0`), or `counter/resolution` (`3/1000`), or empty for a triggered clock. */
export function formatInterval(a: ClockAttributes): string {
  if (a.intervalDecimal !== undefined) return a.intervalDecimal;
  if (a.intervalCounter !== undefined) return a.resolution ? `${a.intervalCounter}/${a.resolution}` : a.intervalCounter;
  return "";
}

export function formatShift(a: ClockAttributes): string {
  if (a.shiftDecimal !== undefined) return a.shiftDecimal;
  if (a.shiftCounter !== undefined) return a.resolution ? `${a.shiftCounter}/${a.resolution}` : a.shiftCounter;
  return "";
}

/** All clocks with the variables they clock, in the order of the modelDescription. */
export function buildClocks(variables: ClockVariable[]): ClockInfo[] {
  const clocks = variables.filter((v) => v.type === "Clock");
  const byVr = new Map(clocks.map((c) => [c.valueReference, c]));
  return clocks.map((c) => ({
    name: c.name,
    valueReference: c.valueReference,
    causality: c.causality ?? "",
    attributes: c.clock ?? {},
    relatedClocks: (c.clocks ?? []).map((vr) => byVr.get(vr)?.name ?? `vr${vr}`),
    members: variables
      .filter((v) => v.type !== "Clock" && v.clocks?.includes(c.valueReference))
      .map((v) => ({ name: v.name, causality: v.causality ?? "" })),
  }));
}
