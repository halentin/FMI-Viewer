import * as vscode from "vscode";
import { FmuEditorProvider } from "./fmuEditorProvider";
import { simulateWithFmpy, stopFmpyServers } from "./fmpyWebapp";
import { simulateAndPlot } from "./simulationPanel";

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      FmuEditorProvider.viewType,
      new FmuEditorProvider(context),
      { supportsMultipleEditorsPerDocument: false },
    ),
    vscode.commands.registerCommand("fmiview.simulateWithFmpy", simulateWithFmpy),
    vscode.commands.registerCommand("fmiview.simulate", (arg?: unknown) => simulateAndPlot(context, arg)),
  );
}

export function deactivate() {
  stopFmpyServers();
}
