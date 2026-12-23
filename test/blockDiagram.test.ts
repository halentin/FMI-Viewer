import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as path from "node:path";
import { buildDiagramModel, itemLabel, portLabel, renderBlockDiagramMermaid, renderBlockDiagramSvg, PORT_LIMIT } from "../src/blockDiagram";
import { parseFmu } from "../src/fmuParser";
import { generateWebviewHtml } from "../src/webview";

const FIXTURES = path.join(__dirname, "..", "test", "fixtures");
const info = { modelName: "M", fmiVersion: "3.0", interfaces: ["Co-Simulation"] };
const v = (name: string, causality?: string, extra: object = {}) => ({ name, valueReference: name, type: "Float64", causality, ...extra });

describe("block diagram model", () => {
  it("sorts variables into ports and compartments", () => {
    const m = buildDiagramModel([
      v("u", "input"), v("y", "output"), v("k", "parameter"), v("n", "structuralParameter"),
      v("c", "calculatedParameter"), v("pi", "local", { variability: "constant" }), v("x", "local"), v("time", "independent"),
      v("noCausality"),
    ]);
    assert.deepEqual(m.inputs.map((x) => x.name), ["u"]);
    assert.deepEqual(m.outputs.map((x) => x.name), ["y"]);
    const by = Object.fromEntries(m.compartments.map((c) => [c.id, c.items.map((x) => x.name)]));
    assert.deepEqual(by, { parameters: ["k", "n"], calculatedParameters: ["c"], constants: ["pi"], locals: ["x", "noCausality"], independent: ["time"] });
  });

  it("leaves out empty compartments", () => {
    assert.deepEqual(buildDiagramModel([v("u", "input")]).compartments, []);
  });

  it("labels with type, array shape, start and unit", () => {
    const a = v("A", "parameter", { dimensions: [{ start: "3" }, { start: "3" }], start: "1 0 0", unit: "m" });
    assert.equal(portLabel(a, [a]), "A : Float64[3×3] [m]");
    assert.equal(itemLabel(a, [a]), "A : Float64[3×3] = 1 0 0 [m]");
    assert.equal(itemLabel(v("x", "local"), []), "x : Float64");
  });
});

describe("block diagram output", () => {
  it("draws a port per input and output and escapes names", () => {
    const svg = renderBlockDiagramSvg(info, [v("a<b", "input"), v("y", "output"), v("k", "parameter", { start: "2" })]);
    assert.match(svg, /^<svg /);
    assert.equal((svg.match(/class="bd-port bd-in"/g) ?? []).length, 1);
    assert.equal((svg.match(/class="bd-port bd-out"/g) ?? []).length, 1);
    assert.ok(svg.includes("a&lt;b : Float64"));
    assert.ok(svg.includes("k : Float64 = 2"));
    assert.ok(!svg.includes("a<b"));
  });

  it("caps the number of ports and says how many are left out", () => {
    const many = Array.from({ length: PORT_LIMIT + 5 }, (_, i) => v(`i${i}`, "input"));
    const svg = renderBlockDiagramSvg(info, many);
    assert.equal((svg.match(/class="bd-port bd-in"/g) ?? []).length, PORT_LIMIT);
    assert.ok(svg.includes("… 5 more inputs"));
  });

  it("writes Mermaid with quoted labels", () => {
    const m = renderBlockDiagramMermaid(info, [v('a"b', "input"), v("y", "output"), v("k", "parameter")]);
    assert.match(m, /^flowchart LR\n/);
    assert.ok(m.includes('in0["a#quot;b : Float64"] --> fmu'));
    assert.ok(m.includes('fmu --> out0["y : Float64"]'));
    assert.ok(m.includes("«parameters»"));
  });

  it("is a collapsed section of the page for BouncingBall (FMI 3.0)", async () => {
    const data = await parseFmu(path.join(FIXTURES, "3.0", "BouncingBall.fmu"));
    const html = generateWebviewHtml(data, "nonce");
    assert.match(html, /<h2 class="section-header collapsed" data-section="blockdiagram">Block Diagram<\/h2>/);
    assert.match(html, /<div class="section-body hidden" id="blockdiagram">/);
    assert.ok(html.includes('class="bd-svg"'));
    assert.ok(html.includes("h : Float64"));
    assert.ok(html.includes("Mermaid source"));
  });
});
