import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as path from "node:path";
import { parseFmu } from "../src/fmuParser";
import { formatRange, inheritLimits, resolveShape } from "../src/variableColumns";
import { generateWebviewHtml } from "../src/webview";

const FIXTURES = path.join(__dirname, "..", "test", "fixtures");
const fmu = (version: string, name: string) => path.join(FIXTURES, version, `${name}.fmu`);

describe("formatRange", () => {
  it("shows both bounds, one bound, or nothing", () => {
    assert.equal(formatRange("0.5", "1"), "0.5 … 1");
    assert.equal(formatRange("0", undefined), "≥ 0");
    assert.equal(formatRange(undefined, "5"), "≤ 5");
    assert.equal(formatRange(undefined, undefined), "");
  });
});

describe("resolveShape", () => {
  const params = [
    { name: "n", valueReference: "2", start: "3" },
    { name: "m", valueReference: "1", start: " 4 " },
    { name: "k", valueReference: "9", start: "1e3" },
  ];
  it("uses a constant size as it is and says nothing about names then", () => {
    assert.deepEqual(resolveShape([{ start: "3" }, { start: "2" }], params), { text: "3×2", title: "" });
  });
  it("resolves a valueReference to the start value of the structural parameter", () => {
    assert.deepEqual(resolveShape([{ valueReference: "2" }, { valueReference: "1" }], params), {
      text: "3×4",
      title: "Dimensions: n × m",
    });
  });
  it("falls back to the parameter name, then to vr<N>", () => {
    assert.equal(resolveShape([{ valueReference: "9" }], params).text, "k");
    assert.deepEqual(resolveShape([{ valueReference: "77" }], params), { text: "vr77", title: "" });
  });
  it("is empty for a scalar", () => {
    assert.deepEqual(resolveShape(undefined, params), { text: "", title: "" });
    assert.deepEqual(resolveShape([], params), { text: "", title: "" });
  });
});

describe("inheritLimits", () => {
  it("takes a missing bound from the declared type and keeps the own bound", () => {
    const vars: { min?: string; max?: string; declaredType?: string; limitsFromType?: boolean }[] = [
      { declaredType: "T" },
      { declaredType: "T", min: "-1" },
      { declaredType: "T", min: "-1", max: "9" },
      { declaredType: "Other" },
      {},
    ];
    const n = inheritLimits(vars, [{ name: "T", min: "0", max: "10" }]);
    assert.equal(n, 2);
    assert.deepEqual(vars[0], { declaredType: "T", min: "0", max: "10", limitsFromType: true });
    assert.deepEqual(vars[1], { declaredType: "T", min: "-1", max: "10", limitsFromType: true });
    assert.equal(vars[2].limitsFromType, undefined);
    assert.equal(vars[3].min, undefined);
  });
});

describe("variables of the Reference FMUs", () => {
  it("StateSpace 3.0: array dimensions keep start and valueReference apart", async () => {
    const data = await parseFmu(fmu("3.0", "StateSpace"));
    const a = data.variables.find((v) => v.name === "A")!;
    assert.deepEqual(a.dimensions!.map((d) => [d.start, d.valueReference]), [[undefined, "2"], [undefined, "2"]]);
    assert.deepEqual(resolveShape(a.dimensions, data.variables), { text: "3×3", title: "Dimensions: n × n" });
    const m = data.variables.find((v) => v.name === "m")!;
    assert.deepEqual([m.min, m.max, m.initial], ["0", "5", undefined]);
  });

  for (const version of ["2.0", "3.0"]) {
    it(`BouncingBall ${version}: initial and the range of e`, async () => {
      const data = await parseFmu(fmu(version, "BouncingBall"));
      const byName = (n: string) => data.variables.find((v) => v.name === n)!;
      assert.equal(byName("h").initial, "exact");
      assert.equal(byName("der(h)").initial, "calculated");
      assert.deepEqual([byName("e").min, byName("e").max], ["0.5", "1"]);
      assert.equal(byName("e").limitsFromType, undefined);
    });
  }

  it("reads the log categories of FMI 2.0 and 3.0 FMUs", async () => {
    for (const version of ["2.0", "3.0"]) {
      const data = await parseFmu(fmu(version, "Dahlquist"));
      assert.deepEqual(data.logCategories.map((c) => c.name), ["logEvents", "logStatusError"]);
      assert.equal(data.logCategories[0].description, "Log events");
    }
  });
});

describe("page", () => {
  it("has the Initial and Range columns and a Log Categories section", async () => {
    const html = generateWebviewHtml(await parseFmu(fmu("3.0", "Dahlquist")), "n");
    assert.match(html, /data-sort="ini"[^>]*>Initial/);
    assert.match(html, /data-sort="rg"[^>]*>Range/);
    assert.match(html, /Log Categories \(2\)/);
    assert.ok(html.includes("logStatusError"));
  });
});
