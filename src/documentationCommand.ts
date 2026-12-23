import * as vscode from "vscode";
import { DOC_INDEX, DocumentationServer, readDocumentation } from "./documentation";

export const server = new DocumentationServer();

function resolveActiveFmu(): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (input instanceof vscode.TabInputCustom) return input.uri;
  return vscode.window.activeTextEditor?.document.uri;
}

/**
 * Shows documentation/index.html of the FMU as a website: in VS Code's Simple Browser, and if that is not available
 * or fails, in the default browser of the operating system.
 */
export async function openDocumentation(arg?: unknown): Promise<void> {
  const uri = arg instanceof vscode.Uri ? arg : resolveActiveFmu();
  if (!uri || uri.scheme !== "file" || !uri.fsPath.toLowerCase().endsWith(".fmu")) {
    vscode.window.showErrorMessage("Open a local .fmu file first.");
    return;
  }
  let local: string;
  try {
    const files = await readDocumentation(uri.fsPath);
    if (!files.has(DOC_INDEX)) {
      vscode.window.showWarningMessage("This FMU has no documentation/index.html.");
      return;
    }
    local = await server.serve(files);
  } catch (err: unknown) {
    vscode.window.showErrorMessage(`Open Documentation: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }

  // asExternalUri forwards the port when VS Code runs remotely (SSH, containers, ...).
  const external = await vscode.env.asExternalUri(vscode.Uri.parse(local));
  try {
    await vscode.commands.executeCommand("simpleBrowser.show", external.toString());
  } catch {
    await vscode.env.openExternal(external);
  }
}
