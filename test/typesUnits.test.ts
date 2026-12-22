import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as path from "node:path";
import { parseFmu } from "../src/fmuParser";
import { formatBaseUnit, formatDisplayUnit, inheritUnits, typeProps } from "../src/typesUnits";
import { generateWebviewHtml } from "../src/webview";

const FIXTURES = path.join(__dirname, "..", "test", "fixtures");
const fmu = (version: string, name: string) => path.join(FIXTURES, version, `${name}.fmu`);

describe("formatBaseUnit", () => {
  it("writes SI exponents as superscripts in SI order", () => {
    assert.equal(formatBaseUnit({ m: "1" }), "m");
    assert.equal(formatBaseUnit({ m: "1", s: "-1" }), "m·s⁻¹");
    assert.equal(formatBaseUnit({ s: "-2", kg: "1", m: "2" }), "kg·m²·s⁻²");
  });
  it("shows a dimensionless unit as 1 and keeps factor and offset", () => {
    assert.equal(formatBaseUnit({}), "1");
    assert.equal(formatBaseUnit({ rad: "1", factor: "0.017453292519943295" }), "rad (factor 0.017453292519943295)");
    assert.equal(formatBaseUnit({ K: "1", offset: "-273.15" }), "K (offset -273.15)");
    assert.equal(formatBaseUnit(undefined), "");
  });
});

describe("formatDisplayUnit", () => {
  it("shows the conversion from the base unit", () => {
    assert.equal(formatDisplayUnit({ name: "ft", factor: "3.280839895" }), "ft = 3.280839895 × x");
    assert.equal(formatDisplayUnit({ name: "degC", offset: "-273.15" }), "degC = x − 273.15");
    assert.equal(formatDisplayUnit({ name: "degF", factor: "1.8", offset: "-459.67" }), "degF = 1.8 × x − 459.67");
    assert.equal(formatDisplayUnit({ name: "h", factor: "2", offset: "1" }), "h = 2 × x + 1");
    assert.equal(formatDisplayUnit({ name: "1/s", inverse: "true" }), "1/s = 1 / (x)");
  });
});

describe("typeProps", () => {
  it("keeps only the shown attributes that are set", () => {
    assert.deepEqual(typeProps({ name: "T", quantity: "Length", unit: "m", min: "0", other: "x", max: "" }), {
      quantity: "Length",
      unit: "m",
      min: "0",
    });
  });
});

describe("inheritUnits", () => {
  it("takes the unit of the declared type, never overwrites an own unit", () => {
    const vars: { unit?: string; declaredType?: string; unitFromType?: boolean }[] = [
      { declaredType: "Position" },
      { declaredType: "Position", unit: "mm" },
      { declaredType: "Unknown" },
      {},
      { declaredType: "NoUnit" },
    ];
    const n = inheritUnits(vars, [{ name: "Position", unit: "m" }, { name: "NoUnit" }]);
    assert.equal(n, 1);
    assert.deepEqual(vars[0], { declaredType: "Position", unit: "m", unitFromType: true });
    assert.equal(vars[1].unit, "mm");
    assert.equal(vars[1].unitFromType, undefined);
    assert.equal(vars[2].unit, undefined);
  });
});

describe("types and units of the Reference FMUs", () => {
  for (const version of ["2.0", "3.0"]) {
    it(`BouncingBall ${version}: types with unit, variables inherit it`, async () => {
      const data = await parseFmu(fmu(version, "BouncingBall"));
      assert.deepEqual(
        data.typeDefinitions.map((t) => [t.name, t.type, t.unit]),
        [
          ["Position", version === "2.0" ? "Real" : "Float64", "m"],
          ["Velocity", version === "2.0" ? "Real" : "Float64", "m/s"],
          ["Acceleration", version === "2.0" ? "Real" : "Float64", "m/s2"],
        ],
      );
      assert.deepEqual(data.unitDefinitions.map((u) => u.name), ["m", "m/s", "m/s2"]);
      const h = data.variables.find((v) => v.name === "h")!;
      assert.equal(h.declaredType, "Position");
      assert.equal(h.unit, "m");
      assert.equal(h.unitFromType, true);
      assert.equal(data.variables.find((v) => v.name === "time")!.unit, undefined);
    });
  }

  it("BouncingBall 3.0 has the display unit ft for m", async () => {
    const data = await parseFmu(fmu("3.0", "BouncingBall"));
    assert.deepEqual(data.unitDefinitions[0].displayUnits!.map((d) => [d.name, d.factor]), [["ft", "3.280839895"]]);
  });

  it("Feedthrough 3.0: the enumeration type keeps its items", async () => {
    const data = await parseFmu(fmu("3.0", "Feedthrough"));
    const option = data.typeDefinitions.find((t) => t.name === "Option")!;
    assert.equal(option.type, "Enumeration");
    assert.deepEqual(option.items!.map((i) => [i.name, i.value]), [["Option 1", "1"], ["Option 2", "2"]]);
  });

  it("Dahlquist 3.0 has no types and units, so nothing is invented", async () => {
    const data = await parseFmu(fmu("3.0", "Dahlquist"));
    assert.equal(data.typeDefinitions.length, 0);
    assert.equal(data.unitDefinitions.length, 0);
    assert.ok(data.variables.every((v) => !v.unit));
  });
});

describe("page", () => {
  it("shows the Type Definitions and Units sections with formatted units", async () => {
    const html = generateWebviewHtml(await parseFmu(fmu("3.0", "BouncingBall")), "n");
    assert.match(html, /Type Definitions \(3\)/);
    assert.match(html, /Units \(3\)/);
    assert.ok(html.includes("m·s⁻¹"));
    assert.ok(html.includes("ft = 3.280839895 × x"));
    assert.match(html, /data-sort="dt">Declared Type/);
  });

  it("has no such sections for an FMU without definitions", async () => {
    const html = generateWebviewHtml(await parseFmu(fmu("3.0", "Dahlquist")), "n");
    assert.doesNotMatch(html, /Type Definitions \(/);
    assert.doesNotMatch(html, /Units \(/);
  });
});
