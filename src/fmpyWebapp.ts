import * as vscode from "vscode";
import * as cp from "node:child_process";
import * as net from "node:net";
import * as path from "node:path";
import { parseFmu, Variable } from "./fmuParser";

/**
 * Runs `python -m fmpy.webapp <fmu>` (a Dash app that ships with FMPy) and shows it in a VS Code tab.
 * One server per FMU file; it is reused while it runs and stopped when the extension is deactivated.
 */

interface Server {
  process: cp.ChildProcess;
  port: number;
}

const servers = new Map<string, Server>();
let output: vscode.OutputChannel | undefined;

function log(): vscode.OutputChannel {
  return (output ??= vscode.window.createOutputChannel("FMI Viewer: FMPy"));
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
  });
}

function canConnect(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

async function waitForPort(port: number, child: cp.ChildProcess, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let exited = false;
  child.once("exit", () => (exited = true));
  child.once("error", () => (exited = true)); // e.g. the Python executable does not exist
  while (Date.now() < deadline) {
    if (exited) throw new Error("the FMPy web app exited before it was ready (see the output channel)");
    if (await canConnect(port)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`the FMPy web app did not start within ${timeoutMs / 1000} s`);
}

function resolveFmuUri(arg: unknown): vscode.Uri | undefined {
  if (arg instanceof vscode.Uri) return arg;
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (input instanceof vscode.TabInputCustom) return input.uri;
  return vscode.window.activeTextEditor?.document.uri;
}

const NON_NUMERIC = new Set(["Binary", "Clock", "String"]);

/**
 * Variables to offer as start values. The FMPy web app lists only parameters whose start value is not calculated;
 * that leaves out inputs and local variables with initial="exact" (like v_des and delta_des of the Ackermann FMU),
 * so the list is passed explicitly: parameters, inputs, and variables with initial exact/approx.
 */
export function startValueVariables(variables: Variable[]): string[] {
  return variables
    .filter((v) => !NON_NUMERIC.has(v.type) && v.causality !== "independent")
    .filter(
      (v) =>
        v.causality === "parameter" ||
        v.causality === "input" ||
        v.initial === "exact" ||
        v.initial === "approx",
    )
    .map((v) => v.name);
}

export async function simulateWithFmpy(arg?: unknown): Promise<void> {
  const uri = resolveFmuUri(arg);
  if (!uri || uri.scheme !== "file" || !uri.fsPath.toLowerCase().endsWith(".fmu")) {
    vscode.window.showErrorMessage("Open a local .fmu file first.");
    return;
  }

  let server = servers.get(uri.fsPath);
  if (!server || server.process.exitCode !== null) {
    const python = vscode.workspace.getConfiguration("fmiviewer").get<string>("pythonPath") || "python3";
    const port = await freePort();
    const args = ["-m", "fmpy.webapp", uri.fsPath, "--host", "127.0.0.1", "--port", String(port)];
    try {
      const startValues = startValueVariables((await parseFmu(uri.fsPath)).variables);
      if (startValues.length > 0) args.push("--start-values", ...startValues);
    } catch (err: unknown) {
      log().appendLine(`could not read the variables of the FMU, using the FMPy defaults: ${err}`);
    }
    const child = cp.spawn(python, args, {
      cwd: path.dirname(uri.fsPath),
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.on("data", (d) => log().append(String(d)));
    child.stderr?.on("data", (d) => log().append(String(d)));
    child.once("error", (err) => {
      log().appendLine(`failed to start ${python}: ${err.message}`);
    });
    child.once("exit", () => {
      if (servers.get(uri.fsPath)?.process === child) servers.delete(uri.fsPath);
    });
    server = { process: child, port };
    servers.set(uri.fsPath, server);
    log().appendLine(`started ${python} -m fmpy.webapp ${uri.fsPath} on port ${port}`);

    try {
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: "Starting the FMPy web app..." },
        () => waitForPort(port, child, 30_000),
      );
    } catch (err: unknown) {
      child.kill();
      servers.delete(uri.fsPath);
      const msg = err instanceof Error ? err.message : String(err);
      const choice = await vscode.window.showErrorMessage(
        `FMPy web app: ${msg}. It needs 'pip install fmpy dash-bootstrap-components plotly scipy' in the ` +
          `Python set as fmiviewer.pythonPath (now: ${python}).`,
        "Show output",
      );
      if (choice) log().show();
      return;
    }
  }

  // asExternalUri forwards the port when VS Code runs remotely (SSH, containers, ...).
  const external = await vscode.env.asExternalUri(vscode.Uri.parse(`http://127.0.0.1:${server.port}/`));
  await vscode.commands.executeCommand("simpleBrowser.show", external.toString());
}

export function stopFmpyServers(): void {
  for (const server of servers.values()) server.process.kill();
  servers.clear();
}
