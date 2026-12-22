/** Helpers for the type and unit definitions of a modelDescription.xml. No vscode import, so tests can load them. */

export interface TypeProps {
  description?: string;
  quantity?: string;
  unit?: string;
  displayUnit?: string;
  min?: string;
  max?: string;
  nominal?: string;
}

/** The attributes of a type definition that are shown (FMI 2.0 `<Real .../>` child, FMI 3.0 `<Float64Type .../>`). */
export function typeProps(attrs: Record<string, string>): TypeProps {
  const props: TypeProps = {};
  for (const key of ["description", "quantity", "unit", "displayUnit", "min", "max", "nominal"] as const) {
    if (attrs[key] !== undefined && attrs[key] !== "") props[key] = attrs[key];
  }
  return props;
}

const SUPERSCRIPT: Record<string, string> = {
  "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
};

const SI_ORDER = ["kg", "m", "s", "A", "K", "mol", "cd", "rad"];

/** `<BaseUnit m="1" s="-2" factor="2"/>` as `m·s⁻² (factor 2)`. An empty base unit (dimensionless) is `1`. */
export function formatBaseUnit(base: Record<string, string> | undefined): string {
  if (!base) return "";
  const names = Object.keys(base).filter((k) => k !== "factor" && k !== "offset");
  names.sort((a, b) => {
    const ia = SI_ORDER.indexOf(a);
    const ib = SI_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  const parts = names.map((n) => {
    const exp = base[n].trim();
    return exp === "1" ? n : n + [...exp].map((c) => SUPERSCRIPT[c] ?? c).join("");
  });
  let text = parts.join("·") || "1";
  const extra: string[] = [];
  if (base.factor !== undefined) extra.push(`factor ${base.factor}`);
  if (base.offset !== undefined) extra.push(`offset ${base.offset}`);
  if (extra.length) text += ` (${extra.join(", ")})`;
  return text;
}

/** `<DisplayUnit name="ft" factor="3.28"/>` as `ft = 3.28 × base unit`; `offset` and `inverse` are added if present. */
export function formatDisplayUnit(d: { name: string; factor?: string; offset?: string; inverse?: string }): string {
  let value = d.factor !== undefined && d.factor !== "1" ? `${d.factor} × x` : "x";
  if (d.offset !== undefined && Number(d.offset) !== 0) {
    value += Number(d.offset) < 0 ? ` − ${String(d.offset).replace(/^-/, "")}` : ` + ${d.offset}`;
  }
  if (d.inverse === "true") value = `1 / (${value})`;
  return `${d.name} = ${value}`;
}

/**
 * A variable without its own `unit` takes the unit of its `declaredType`. Returns the number of variables changed;
 * those get `unitFromType: true` so the view can show where the unit comes from.
 */
export function inheritUnits(
  variables: { unit?: string; declaredType?: string; unitFromType?: boolean }[],
  types: { name: string; unit?: string }[],
): number {
  const unitOfType = new Map(types.filter((t) => t.unit).map((t) => [t.name, t.unit!]));
  let changed = 0;
  for (const v of variables) {
    if (v.unit || !v.declaredType) continue;
    const unit = unitOfType.get(v.declaredType);
    if (unit) {
      v.unit = unit;
      v.unitFromType = true;
      changed++;
    }
  }
  return changed;
}
