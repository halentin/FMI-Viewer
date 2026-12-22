import * as vscode from "vscode";
import { FmuEditorProvider } from "./fmuEditorProvider";
import { openDocumentation, server as documentationServer } from "./documentationCommand";
import { simulateAndPlot } from "./simulationPanel";

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      FmuEditorProvider.viewType,
      new FmuEditorProvider(context),
      { supportsMultipleEditorsPerDocument: false },
    ),
    vscode.commands.registerCommand("fmiview.simulate", (arg?: unknown) => simulateAndPlot(context, arg)),
    vscode.commands.registerCommand("fmiview.openDocumentation", (arg?: unknown) => openDocumentation(arg)),
    { dispose: () => documentationServer.dispose() },
  );
}

export function deactivate() {}
