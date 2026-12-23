/**
 * Block diagram of an FMU, generated from the modelDescription: the FMU is a box (SysML internal-block style), its
 * inputs are ports on the left, its outputs ports on the right, and parameters, constants, calculated parameters and
 * local variables are listed in compartments inside the box. Also produces the same structure as Mermaid text.
 * No vscode import, so tests can load it.
 */
import { resolveShape } from "./variableColumns";

export interface DiagramVariable {
  name: string;
  valueReference: string;
  type: string;
  causality?: string;
  variability?: string;
  start?: string;
  unit?: string;
  dimensions?: { start?: string; valueReference?: string }[];
}

export interface DiagramModel {
  inputs: DiagramVariable[];
  outputs: DiagramVariable[];
  /** Compartments inside the box, in this order; empty ones are left out. */
  compartments: { id: string; title: string; items: DiagramVariable[] }[];
}

export interface DiagramInfo {
  modelName: string;
  fmiVersion: string;
  /** e.g. `Co-Simulation`, `Model Exchange` */
  interfaces: string[];
}

export const PORT_LIMIT = 80;
export const ITEM_LIMIT = 40;

const COMPARTMENTS: { id: string; title: string }[] = [
  { id: "parameters", title: "parameters" },
  { id: "calculatedParameters", title: "calculated parameters" },
  { id: "constants", title: "constants" },
  { id: "locals", title: "local variables" },
  { id: "independent", title: "independent" },
];

/** Sorts the variables into the ports and the compartments. A `constant` that is no input/output is a constant. */
export function buildDiagramModel(variables: DiagramVariable[]): DiagramModel {
  const model: DiagramModel = { inputs: [], outputs: [], compartments: [] };
  const buckets = new Map<string, DiagramVariable[]>(COMPARTMENTS.map((c) => [c.id, []]));
  for (const v of variables) {
    const c = v.causality ?? "local";
    if (c === "input") model.inputs.push(v);
    else if (c === "output") model.outputs.push(v);
    else if (c === "parameter" || c === "structuralParameter") buckets.get("parameters")!.push(v);
    else if (c === "calculatedParameter") buckets.get("calculatedParameters")!.push(v);
    else if (c === "independent") buckets.get("independent")!.push(v);
    else if (v.variability === "constant") buckets.get("constants")!.push(v);
    else buckets.get("locals")!.push(v);
  }
  for (const c of COMPARTMENTS) {
    const items = buckets.get(c.id)!;
    if (items.length > 0) model.compartments.push({ ...c, items });
  }
  return model;
}

/** `Float64[3×3]` */
function typeText(v: DiagramVariable, all: DiagramVariable[]): string {
  const shape = resolveShape(v.dimensions, all).text;
  return shape ? `${v.type}[${shape}]` : v.type;
}

/** `name : Type[shape] [unit]` for a port. */
export function portLabel(v: DiagramVariable, all: DiagramVariable[]): string {
  return `${v.name} : ${typeText(v, all)}${v.unit ? ` [${v.unit}]` : ""}`;
}

/** `name : Type[shape] = start [unit]` for a line inside the box. */
export function itemLabel(v: DiagramVariable, all: DiagramVariable[]): string {
  const start = v.start !== undefined && v.start !== "" ? ` = ${v.start.length > 24 ? v.start.slice(0, 23) + "…" : v.start}` : "";
  return `${v.name} : ${typeText(v, all)}${start}${v.unit ? ` [${v.unit}]` : ""}`;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Cuts a list to `limit` entries; the second result is the number left out. */
function cap<T>(list: T[], limit: number): [T[], number] {
  return list.length > limit ? [list.slice(0, limit), list.length - limit] : [list, 0];
}

const CHAR_W = 7.3;
const ROW = 20;
const ITEM_ROW = 17;
const HEAD = 54;
const PORT = 10;
const LABEL_GAP = 10;

/** The diagram as an inline SVG (CSS classes `bd-*` set the colours). Empty string if there is nothing to draw. */
export function renderBlockDiagramSvg(info: DiagramInfo, variables: DiagramVariable[]): string {
  const model = buildDiagramModel(variables);
  const [inputs, inputsMore] = cap(model.inputs, PORT_LIMIT);
  const [outputs, outputsMore] = cap(model.outputs, PORT_LIMIT);
  const inLabels = inputs.map((v) => portLabel(v, variables));
  const outLabels = outputs.map((v) => portLabel(v, variables));
  if (inputsMore) inLabels.push(`… ${inputsMore} more inputs`);
  if (outputsMore) outLabels.push(`… ${outputsMore} more outputs`);

  // lines inside the box
  type Line = { text: string; kind: "title" | "item" | "more" };
  const lines: Line[] = [];
  for (const c of model.compartments) {
    lines.push({ text: `«${c.title}»`, kind: "title" });
    const [items, more] = cap(c.items, ITEM_LIMIT);
    for (const v of items) lines.push({ text: itemLabel(v, variables), kind: "item" });
    if (more) lines.push({ text: `… ${more} more`, kind: "more" });
  }

  const title = info.modelName || "FMU";
  const subtitle = `FMI ${info.fmiVersion}${info.interfaces.length ? " · " + info.interfaces.join(", ") : ""}`;
  const widest = (xs: string[]) => xs.reduce((m, s) => Math.max(m, s.length), 0);
  const leftW = widest(inLabels) * CHAR_W + (inLabels.length ? LABEL_GAP : 0);
  const rightW = widest(outLabels) * CHAR_W + (outLabels.length ? LABEL_GAP : 0);
  const boxW = Math.max(220, (widest(lines.map((l) => l.text)) + 5) * CHAR_W, (title.length + 8) * CHAR_W * 1.1, (subtitle.length + 3) * CHAR_W);
  const innerH = lines.reduce((h, l) => h + (l.kind === "title" ? ITEM_ROW + 8 : ITEM_ROW), 0);
  const portsH = Math.max(inLabels.length, outLabels.length) * ROW;
  const boxH = HEAD + Math.max(innerH, portsH) + 16;
  const pad = 8;
  const boxX = pad + leftW + PORT;
  const width = Math.ceil(boxX + boxW + PORT + rightW + pad);
  const height = Math.ceil(boxH + 2 * pad);
  const top = pad;

  const out: string[] = [];
  out.push(`<svg class="bd-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Block diagram of ${esc(title)}">`);
  out.push(`<rect class="bd-box" x="${boxX}" y="${top}" width="${boxW}" height="${boxH}" rx="6"/>`);
  out.push(`<text class="bd-stereo" x="${boxX + boxW / 2}" y="${top + 18}" text-anchor="middle">«FMU»</text>`);
  out.push(`<text class="bd-title" x="${boxX + boxW / 2}" y="${top + 35}" text-anchor="middle">${esc(title)}</text>`);
  out.push(`<text class="bd-sub" x="${boxX + boxW / 2}" y="${top + 49}" text-anchor="middle">${esc(subtitle)}</text>`);
  out.push(`<line class="bd-sep" x1="${boxX}" y1="${top + HEAD}" x2="${boxX + boxW}" y2="${top + HEAD}"/>`);

  let y = top + HEAD + 6;
  for (const l of lines) {
    if (l.kind === "title") {
      y += 8;
      out.push(`<text class="bd-comp" x="${boxX + boxW / 2}" y="${y + 12}" text-anchor="middle">${esc(l.text)}</text>`);
    } else {
      out.push(`<text class="bd-item${l.kind === "more" ? " bd-muted" : ""}" x="${boxX + 12}" y="${y + 12}">${esc(l.text)}</text>`);
    }
    y += ITEM_ROW;
  }

  const portY = (i: number) => top + HEAD + 6 + i * ROW + ROW / 2;
  inLabels.forEach((label, i) => {
    const cy = portY(i);
    const more = i >= inputs.length;
    out.push(`<text class="bd-port-label${more ? " bd-muted" : ""}" x="${boxX - PORT - 4}" y="${cy + 4}" text-anchor="end">${esc(label)}</text>`);
    if (!more) out.push(`<rect class="bd-port bd-in" x="${boxX - PORT / 2}" y="${cy - PORT / 2}" width="${PORT}" height="${PORT}"><title>input</title></rect>`);
  });
  outLabels.forEach((label, i) => {
    const cy = portY(i);
    const more = i >= outputs.length;
    out.push(`<text class="bd-port-label${more ? " bd-muted" : ""}" x="${boxX + boxW + PORT + 4}" y="${cy + 4}">${esc(label)}</text>`);
    if (!more) out.push(`<rect class="bd-port bd-out" x="${boxX + boxW - PORT / 2}" y="${cy - PORT / 2}" width="${PORT}" height="${PORT}"><title>output</title></rect>`);
  });
  out.push("</svg>");
  return out.join("");
}

/** Mermaid text for the same structure (a flowchart: inputs → FMU → outputs, the other variables in the FMU node). */
export function renderBlockDiagramMermaid(info: DiagramInfo, variables: DiagramVariable[]): string {
  const model = buildDiagramModel(variables);
  const q = (s: string) => s.replace(/"/g, "#quot;").replace(/</g, "#lt;").replace(/>/g, "#gt;");
  const node = ["«FMU» " + q(info.modelName || "FMU"), `FMI ${q(info.fmiVersion)}`];
  for (const c of model.compartments) {
    node.push(`<b>«${c.title}»</b>`);
    const [items, more] = cap(c.items, ITEM_LIMIT);
    for (const v of items) node.push(q(itemLabel(v, variables)));
    if (more) node.push(`… ${more} more`);
  }
  const lines = ["flowchart LR", `  fmu["${node.join("<br/>")}"]`];
  const [inputs] = cap(model.inputs, PORT_LIMIT);
  const [outputs] = cap(model.outputs, PORT_LIMIT);
  inputs.forEach((v, i) => lines.push(`  in${i}["${q(portLabel(v, variables))}"] --> fmu`));
  outputs.forEach((v, i) => lines.push(`  fmu --> out${i}["${q(portLabel(v, variables))}"]`));
  return lines.join("\n");
}
