import { Variable } from "./fmuParser";

// Pure helpers of the simulation panel. They do not import "vscode" so that the unit tests can run without VS Code.

const NON_NUMERIC = new Set(["Binary", "Clock", "String", "Enumeration"]);
const START_VALUE_EXCLUDED = new Set(["Binary", "Clock", "String"]);

/** Variables to offer as start values: parameters, inputs, and variables with initial exact/approx. */
export function startValueVariables(variables: Variable[]): string[] {
  return variables
    .filter((v) => !START_VALUE_EXCLUDED.has(v.type) && v.causality !== "independent")
    .filter(
      (v) =>
        v.causality === "parameter" ||
        v.causality === "input" ||
        v.initial === "exact" ||
        v.initial === "approx",
    )
    .map((v) => v.name);
}

/** Variables that can be plotted: numeric ones, without the independent variable (time). */
export function plottable(variables: Variable[]): Variable[] {
  return variables.filter((v) => !NON_NUMERIC.has(v.type) && v.causality !== "independent");
}
