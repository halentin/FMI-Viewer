import { describe, it, before } from "node:test";
import * as assert from "node:assert/strict";
import * as path from "node:path";
import { parseFmu, Variable } from "../src/fmuParser";
import { plottable, startValueVariables } from "../src/simulationVariables";

function v(name: string, type: string, causality?: string, initial?: string): Variable {
  return { name, valueReference: "0", type, causality, initial };
}

describe("startValueVariables", () => {
  it("offers parameters, inputs and exact/approx variables", () => {
    const vars = [
      v("p", "Float64", "parameter"),
      v("u", "Float64", "input"),
      v("x", "Float64", "local", "exact"),
      v("y", "Float64", "local", "approx"),
      v("z", "Float64", "local", "calculated"),
      v("out", "Float64", "output", "calculated"),
    ];
    assert.deepEqual(startValueVariables(vars), ["p", "u", "x", "y"]);
  });

  it("leaves out Binary, Clock and String and the independent variable", () => {
    const vars = [
      v("s", "String", "parameter"),
      v("b", "Binary", "input"),
      v("c", "Clock", "input"),
      v("time", "Float64", "independent"),
      v("n", "Int32", "parameter"),
    ];
    assert.deepEqual(startValueVariables(vars), ["n"]);
  });
});

describe("plottable", () => {
  it("keeps numeric and boolean variables only", () => {
    const vars = [
      v("a", "Float64", "output"),
      v("b", "Boolean", "output"),
      v("e", "Enumeration", "output"),
      v("s", "String", "output"),
      v("t", "Float64", "independent"),
    ];
    assert.deepEqual(plottable(vars).map((x) => x.name), ["a", "b"]);
  });
});

describe("on a Reference FMU", () => {
  let variables: Variable[];

  before(async () => {
    variables = (await parseFmu(path.join(__dirname, "..", "test", "fixtures", "2.0", "BouncingBall.fmu"))).variables;
  });

  it("does not offer time for plotting", () => {
    assert.ok(!plottable(variables).some((x) => x.causality === "independent"));
    assert.ok(plottable(variables).length > 0);
  });

  it("offers every start-value variable only once and only if it exists", () => {
    const names = new Set(variables.map((x) => x.name));
    const offered = startValueVariables(variables);
    assert.equal(new Set(offered).size, offered.length);
    assert.ok(offered.every((n) => names.has(n)));
  });
});
