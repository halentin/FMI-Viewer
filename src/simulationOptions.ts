/**
 * Interface type, solver and step size of the simulation panel. Pure (no vscode import), so tests can load it.
 *
 * FMPy semantics (fmpy/simulation.py, 0.3.32): `fmi_type=None` picks Co-Simulation if the FMU declares it, else Model
 * Exchange. `solver` ('CVode' default, or 'Euler') and `step_size` only matter for Model Exchange; `step_size` is the
 * fixed step of Euler and the output interval must be a multiple of it. For Co-Simulation the output interval is the
 * communication step.
 */

export type InterfaceType = "auto" | "CoSimulation" | "ModelExchange";
export type Solver = "CVode" | "Euler";

export interface SimulationOptions {
  fmiType?: "CoSimulation" | "ModelExchange";
  solver?: Solver;
  stepSize?: number;
}

/** Which interface types the FMU declares (a ScheduledExecution FMU is not simulated by FMPy here). */
export function declaredInterfaces(data: { coSimulation?: unknown; modelExchange?: unknown }): ("CoSimulation" | "ModelExchange")[] {
  const list: ("CoSimulation" | "ModelExchange")[] = [];
  if (data.coSimulation) list.push("CoSimulation");
  if (data.modelExchange) list.push("ModelExchange");
  return list;
}

/** The type FMPy will use for the choice, or undefined if the FMU declares neither. */
export function effectiveInterface(choice: InterfaceType, declared: string[]): "CoSimulation" | "ModelExchange" | undefined {
  if (choice === "CoSimulation" || choice === "ModelExchange") return choice;
  return declared.includes("CoSimulation") ? "CoSimulation" : declared.includes("ModelExchange") ? "ModelExchange" : undefined;
}

/**
 * Checks the choice of the page. Solver and step size are only accepted (and passed on) for Model Exchange; the step
 * size only for Euler. Returns an error text for anything the FMU or FMPy cannot do.
 */
export function parseSimulationOptions(
  msg: { interfaceType?: string; solver?: string; stepSize?: string },
  declared: string[],
): { options: SimulationOptions } | { error: string } {
  const choice = (msg.interfaceType || "auto") as InterfaceType;
  if (!["auto", "CoSimulation", "ModelExchange"].includes(choice)) return { error: `Unknown interface type '${msg.interfaceType}'.` };
  if (choice !== "auto" && !declared.includes(choice)) {
    return { error: `The FMU does not declare ${choice === "CoSimulation" ? "Co-Simulation" : "Model Exchange"}.` };
  }
  const type = effectiveInterface(choice, declared);
  if (!type) return { error: "The FMU declares neither Co-Simulation nor Model Exchange." };
  const options: SimulationOptions = {};
  if (choice !== "auto") options.fmiType = choice;
  if (type === "ModelExchange") {
    const solver = (msg.solver || "CVode") as Solver;
    if (solver !== "CVode" && solver !== "Euler") return { error: `Unknown solver '${msg.solver}'.` };
    options.solver = solver;
    const text = (msg.stepSize ?? "").trim();
    if (solver === "Euler" && text !== "") {
      const step = Number(text);
      if (!(step > 0) || !Number.isFinite(step)) return { error: "Step size must be a positive number." };
      options.stepSize = step;
    }
  }
  return { options };
}
