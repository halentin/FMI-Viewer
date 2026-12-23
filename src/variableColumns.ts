/** Helpers for the Initial, Range and array dimension of a variable. No vscode import, so tests can load them. */

export interface Dimension {
  /** Constant size (`<Dimension start="3"/>`). */
  start?: string;
  /** Size is the value of the structural parameter with this valueReference (`<Dimension valueReference="2"/>`). */
  valueReference?: string;
}

/** `0 … 5`, `≥ 0` or `≤ 5`; empty if neither bound is set. */
export function formatRange(min?: string, max?: string): string {
  if (min !== undefined && max !== undefined) return `${min} … ${max}`;
  if (min !== undefined) return `≥ ${min}`;
  if (max !== undefined) return `≤ ${max}`;
  return "";
}

/**
 * The array shape of a variable, e.g. `3×3`. A dimension with a valueReference is resolved to the start value of that
 * structural parameter; if that is not a number the name of the parameter is used, and `vr<N>` if there is none.
 * `title` names the parameters (`n × n`), or is empty if all sizes are constant.
 */
export function resolveShape(
  dimensions: Dimension[] | undefined,
  variables: { name: string; valueReference: string; start?: string }[],
): { text: string; title: string } {
  if (!dimensions || dimensions.length === 0) return { text: "", title: "" };
  const byVr = new Map(variables.map((v) => [v.valueReference, v]));
  const sizes: string[] = [];
  const names: string[] = [];
  for (const d of dimensions) {
    if (d.start !== undefined && d.start !== "") {
      sizes.push(d.start);
      names.push(d.start);
    } else if (d.valueReference !== undefined) {
      const p = byVr.get(d.valueReference);
      const start = p?.start?.trim();
      sizes.push(start && /^\d+$/.test(start) ? start : (p?.name ?? `vr${d.valueReference}`));
      names.push(p?.name ?? `vr${d.valueReference}`);
    } else {
      sizes.push("?");
      names.push("?");
    }
  }
  const text = sizes.join("×");
  return { text, title: names.join("×") === text ? "" : `Dimensions: ${names.join(" × ")}` };
}

/**
 * A variable without its own `min`/`max` takes the bound of its `declaredType`. Returns the number of variables
 * changed; those get `limitsFromType: true`.
 */
export function inheritLimits(
  variables: { min?: string; max?: string; declaredType?: string; limitsFromType?: boolean }[],
  types: { name: string; min?: string; max?: string }[],
): number {
  const byName = new Map(types.map((t) => [t.name, t]));
  let changed = 0;
  for (const v of variables) {
    const t = v.declaredType ? byName.get(v.declaredType) : undefined;
    if (!t) continue;
    let inherited = false;
    if (v.min === undefined && t.min !== undefined) {
      v.min = t.min;
      inherited = true;
    }
    if (v.max === undefined && t.max !== undefined) {
      v.max = t.max;
      inherited = true;
    }
    if (inherited) {
      v.limitsFromType = true;
      changed++;
    }
  }
  return changed;
}
