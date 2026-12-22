import * as vscode from "vscode";
import * as cp from "node:child_process";
import * as path from "node:path";
import { parseFmu, Variable } from "./fmuParser";

/**
 * "Simulate and plot": a webview panel with start values, a Simulate button and a Plotly chart whose signals are
 * chosen with checkboxes. The FMU is simulated once with FMPy (python/simulate.py) recording every numeric variable,
 * so ticking a checkbox only redraws the chart, it does not simulate again.
 */

const NON_NUMERIC = new Set(["Binary", "Clock", "String", "Enumeration"]);
const SIMULATION_TIMEOUT_MS = 5 * 60_000;

const START_VALUE_EXCLUDED = new Set(["Binary", "Clock", "String"]);

/** Variables to offer as start values: parameters, inputs, and variables with initial exact/approx. */
function startValueVariables(variables: Variable[]): string[] {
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

function plottable(variables: Variable[]): Variable[] {
  return variables.filter((v) => !NON_NUMERIC.has(v.type) && v.causality !== "independent");
}

function runPython(
  python: string,
  script: string,
  request: unknown,
): Promise<{ time: number[]; series: Record<string, unknown[]>; units: Record<string, string> }> {
  return new Promise((resolve, reject) => {
    const child = cp.spawn(python, [script], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`the simulation did not finish within ${SIMULATION_TIMEOUT_MS / 60_000} minutes`));
    }, SIMULATION_TIMEOUT_MS);
    child.stdout.on("data", (d) => (stdout += String(d)));
    child.stderr.on("data", (d) => (stderr += String(d)));
    child.once("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`could not start ${python}: ${err.message}. Set fmiviewer.pythonPath.`));
    });
    child.once("close", () => {
      clearTimeout(timer);
      const line = stdout.split("\n").reverse().find((l) => l.startsWith("RESULT:"));
      if (!line) {
        reject(new Error(`no result from ${python} (is FMPy installed there?)\n${stderr.trim().slice(-800)}`));
        return;
      }
      try {
        const parsed = JSON.parse(line.slice("RESULT:".length));
        if (parsed.error) reject(new Error(parsed.error));
        else resolve(parsed);
      } catch (err) {
        reject(new Error(`unreadable result from the simulation: ${err}`));
      }
    });
    child.stdin.end(JSON.stringify(request));
  });
}

export async function simulateAndPlot(context: vscode.ExtensionContext, arg?: unknown): Promise<void> {
  const uri = arg instanceof vscode.Uri ? arg : resolveActiveFmu();
  if (!uri || uri.scheme !== "file" || !uri.fsPath.toLowerCase().endsWith(".fmu")) {
    vscode.window.showErrorMessage("Open a local .fmu file first.");
    return;
  }
  const fmuPath = uri.fsPath;
  const data = await parseFmu(fmuPath);
  const signals = plottable(data.variables);
  const editable = new Set(startValueVariables(data.variables));
  const startValues = data.variables.filter((v) => editable.has(v.name));

  const media = vscode.Uri.joinPath(context.extensionUri, "media");
  const panel = vscode.window.createWebviewPanel(
    "fmiview.simulation",
    `Simulate: ${path.basename(fmuPath)}`,
    vscode.ViewColumn.Beside,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] },
  );
  const web = panel.webview;
  const asset = (name: string) => web.asWebviewUri(vscode.Uri.joinPath(media, name));
  web.html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${web.cspSource} data:; style-src ${web.cspSource} 'unsafe-inline'; script-src ${web.cspSource}; font-src ${web.cspSource};">
<link rel="stylesheet" href="${asset("simulation.css")}"></head>
<body><div class="layout">
<aside>
  <h3 id="title"></h3>
  <div class="row"><label for="stopTime">Stop time [s]</label><input type="text" id="stopTime"></div>
  <div class="row"><label for="interval">Output interval [s]</label><input type="text" id="interval" placeholder="auto"></div>
  <div class="row"><button id="simulate">Simulate</button><span id="status"></span></div>
  <details open><summary>Start values</summary><div id="startValues"></div></details>
  <details open><summary>Signals to plot</summary>
    <input type="text" id="filter" placeholder="Filter signals..." style="width:100%">
    <div id="signals"></div>
  </details>
  <div class="note">The FMU is simulated through the plain FMI interface: bus frames (CAN) are not injected.
  Checking a signal only redraws the plot.</div>
</aside>
<main><div id="plot"></div></main>
</div>
<script src="${asset("plotly.min.js")}"></script>
<script src="${asset("simulation.js")}"></script>
</body></html>`;

  const stopTime = data.defaultExperiment?.stopTime ?? "10";
  const known = new Set(signals.map((s) => s.name));
  panel.webview.onDidReceiveMessage(async (msg: { type: string; stopTime?: string; outputInterval?: string; startValues?: Record<string, string> }) => {
    if (msg.type === "ready") {
      web.postMessage({
        type: "init",
        title: data.modelName,
        stopTime,
        signals: signals.map((v) => ({
          name: v.name,
          type: v.type,
          causality: v.causality ?? "local",
          variability: v.variability ?? "",
          unit: v.unit ?? "",
          description: v.description ?? "",
        })),
        defaultSelected: signals.filter((v) => v.causality === "output").map((v) => v.name),
        startValues: startValues.map((v) => ({ name: v.name, start: v.start ?? "", unit: v.unit ?? "", description: v.description ?? "" })),
      });
    } else if (msg.type === "simulate") {
      const stop = Number(msg.stopTime);
      const interval = msg.outputInterval ? Number(msg.outputInterval) : null;
      if (!(stop > 0) || (interval !== null && !(interval > 0))) {
        web.postMessage({ type: "error", message: "Stop time and output interval must be positive numbers." });
        return;
      }
      const values: Record<string, string> = {};
      for (const [name, value] of Object.entries(msg.startValues ?? {})) {
        if (editable.has(name)) values[name] = String(value); // only variables that were offered
      }
      const python = vscode.workspace.getConfiguration("fmiviewer").get<string>("pythonPath") || "python3";
      try {
        const result = await runPython(python, path.join(context.extensionUri.fsPath, "python", "simulate.py"), {
          fmu: fmuPath,
          stopTime: stop,
          outputInterval: interval,
          startValues: values,
          variables: [...known],
        });
        web.postMessage({ type: "result", ...result });
      } catch (err: unknown) {
        web.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });
      }
    }
  });
}

function resolveActiveFmu(): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (input instanceof vscode.TabInputCustom) return input.uri;
  return vscode.window.activeTextEditor?.document.uri;
}
