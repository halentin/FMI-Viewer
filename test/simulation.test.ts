import { describe, it, before } from "node:test";
import * as assert from "node:assert/strict";
import * as path from "node:path";
import { parseFmu, Variable } from "../src/fmuParser";
import { plottable, startValueVariables } from "../src/simulationVariables";
import { declaredInterfaces, effectiveInterface, parseSimulationOptions } from "../src/simulationOptions";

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

describe("simulation options (interface type, solver, step size)", () => {
  const both = ["CoSimulation", "ModelExchange"];

  it("lists the declared interfaces", () => {
    assert.deepEqual(declaredInterfaces({ coSimulation: {}, modelExchange: {} }), both);
    assert.deepEqual(declaredInterfaces({ modelExchange: {} }), ["ModelExchange"]);
    assert.deepEqual(declaredInterfaces({}), []);
  });

  it("Auto means Co-Simulation if declared, else Model Exchange (as FMPy)", () => {
    assert.equal(effectiveInterface("auto", both), "CoSimulation");
    assert.equal(effectiveInterface("auto", ["ModelExchange"]), "ModelExchange");
    assert.equal(effectiveInterface("auto", []), undefined);
    assert.equal(effectiveInterface("ModelExchange", both), "ModelExchange");
  });

  it("passes nothing on for Auto with a Co-Simulation FMU, even if solver and step size are filled in", () => {
    assert.deepEqual(parseSimulationOptions({ interfaceType: "auto", solver: "Euler", stepSize: "0.01" }, both), { options: {} });
  });

  it("passes solver and step size for Model Exchange with Euler", () => {
    assert.deepEqual(parseSimulationOptions({ interfaceType: "ModelExchange", solver: "Euler", stepSize: "0.001" }, both), {
      options: { fmiType: "ModelExchange", solver: "Euler", stepSize: 0.001 },
    });
  });

  it("drops the step size for CVode and for an empty field", () => {
    assert.deepEqual(parseSimulationOptions({ interfaceType: "ModelExchange", solver: "CVode", stepSize: "0.5" }, both), {
      options: { fmiType: "ModelExchange", solver: "CVode" },
    });
    assert.deepEqual(parseSimulationOptions({ interfaceType: "auto", solver: "Euler", stepSize: " " }, ["ModelExchange"]), {
      options: { solver: "Euler" },
    });
  });

  it("rejects what the FMU or FMPy cannot do", () => {
    assert.match((parseSimulationOptions({ interfaceType: "CoSimulation" }, ["ModelExchange"]) as { error: string }).error, /does not declare Co-Simulation/);
    assert.match((parseSimulationOptions({ interfaceType: "Foo" }, both) as { error: string }).error, /Unknown interface/);
    assert.match((parseSimulationOptions({ interfaceType: "ModelExchange", solver: "RK4" }, both) as { error: string }).error, /Unknown solver/);
    assert.match((parseSimulationOptions({ interfaceType: "ModelExchange", solver: "Euler", stepSize: "-1" }, both) as { error: string }).error, /positive/);
    assert.match((parseSimulationOptions({ interfaceType: "ModelExchange", solver: "Euler", stepSize: "abc" }, both) as { error: string }).error, /positive/);
    assert.match((parseSimulationOptions({}, []) as { error: string }).error, /neither/);
  });
});
