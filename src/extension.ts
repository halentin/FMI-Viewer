import * as vscode from "vscode";
import { FmuEditorProvider } from "./fmuEditorProvider";
import { ARCHIVE_SCHEME, ArchiveContentProvider, openArchiveFile } from "./archiveFilesCommand";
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
    vscode.workspace.registerTextDocumentContentProvider(ARCHIVE_SCHEME, new ArchiveContentProvider()),
    vscode.commands.registerCommand("fmiview.openArchiveFile", (fmu?: unknown, entry?: unknown) => openArchiveFile(fmu, entry)),
    { dispose: () => documentationServer.dispose() },
  );
}

export function deactivate() {}
